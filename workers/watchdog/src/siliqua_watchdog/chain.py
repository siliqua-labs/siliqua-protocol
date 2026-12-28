"""Is the oracle still receiving values, and can the relayer still pay for gas."""

import time
from collections.abc import Mapping
from datetime import UTC, datetime, timedelta

import httpx
import psycopg

from siliqua_watchdog.checks import Finding

# keccak256 of the label, written out so this image needs no keccak library; a test checks them.
INDEX_IDS = {
    "GRI-4090": "0x173b6d5967a69a5b7be8c6aa8e64aef7b7f6ecf688c91df2f33e47f3e52ee73d",
    "GRI-A100": "0xdfc966097656906c409e2dfe49263a6662a1a84304a2f79a23b6fac383afa101",
    "GRI-B200": "0xab1c763cf1b5d9bde7eaf91fccb7770a853d1d070dfe382b8f67c4b4444ca981",
    "GRI-B300": "0x1e07b3ece61a1c559ebb8d9834df60851922117c7b658d6638223bc53bb52bb1",
    "GRI-H100": "0x5f4173d72ba8e6e76182a9fe2ee366220e3e89a9ebfe36b16c1a6638dbcde573",
    "GRI-H200": "0x7c9eb24affcbf47dfe1a48e43e3676ab8d28fed993207836628bad3de7f6b021",
}

# A slot is named by the start of its hour and lands about an hour later, so a healthy newest
# value is already one to two hours old.
MAX_VALUE_AGE = timedelta(hours=3)


def latest_slots(conn: psycopg.Connection) -> dict[str, int]:
    """Newest finalized slot per index id, as the indexer recorded it from the chain."""
    return dict(conn.execute("select index_id, max(slot_ts) from oracle_slots group by index_id"))


def stale_values(latest: Mapping[str, int], now: datetime) -> list[Finding]:
    # No row at all means no oracle is indexed into this database, as on a local setup.
    if not latest:
        return []
    findings = []
    for name, index_id in INDEX_IDS.items():
        slot = latest.get(index_id)
        if slot is None:
            findings.append(Finding(f"oracle:{name}", f"{name}: no value on chain yet"))
            continue
        started = datetime.fromtimestamp(slot, UTC)
        if now - started > MAX_VALUE_AGE:
            findings.append(
                Finding(
                    f"oracle:{name}",
                    f"{name}: newest on-chain value is for {started:%Y-%m-%d %H:%M} UTC",
                )
            )
    return findings


RPC_ATTEMPTS = 3


def low_balance(
    client: httpx.Client, rpc_url: str, address: str, minimum_wei: int, pause: float = 2.0
) -> list[Finding]:
    """A failed read is a finding too: raising here would stop every worker in the container.

    The public RPC drops requests now and then, so a read is retried before it counts as failed.
    """
    request = {"jsonrpc": "2.0", "id": 1, "method": "eth_getBalance", "params": [address, "latest"]}
    for attempt in range(RPC_ATTEMPTS):
        try:
            response = client.post(rpc_url, json=request, timeout=15)
            response.raise_for_status()
            balance = int(response.json()["result"], 16)
            break
        except (httpx.HTTPError, httpx.InvalidURL, KeyError, TypeError, ValueError) as error:
            if attempt < RPC_ATTEMPTS - 1:
                time.sleep(pause)
                continue
            # The type and status only: an RPC URL can carry a key.
            reason = type(error).__name__
            if isinstance(error, httpx.HTTPStatusError):
                reason += f" {error.response.status_code}"
            return [
                Finding(f"relayer:rpc:{address}", f"relayer balance could not be read ({reason})")
            ]
    if balance >= minimum_wei:
        return []
    return [
        Finding(
            f"relayer:balance:{address}",
            f"relayer {address} holds {balance / 10**18:.4f} ETH, below"
            f" {minimum_wei / 10**18:.4f}. Top it up.",
        )
    ]
