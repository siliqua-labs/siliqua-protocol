"""Fast value: the same sources, filter and median as the hourly index, signed every few minutes.

The hourly report stays the reference and the only thing that goes on chain. A fast value is
posted to the api board and read over HTTPS (docs/brief/perps, Phase D design notes).
"""

import logging
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime

import httpx
from siliqua_index import gri

from oracle_node.config import Settings
from oracle_node.signing import (
    FastReport,
    SignedFastReport,
    encode_methodology,
    index_id_for,
    sign_fast_report,
)
from oracle_node.worker import IndexNotReady, parse_hour

log = logging.getLogger(__name__)

# A value this far from the last one is held for one more observation before it is signed.
MOVE_LIMIT_BPS = 200
MAX_QUOTE_AGE_SECONDS = 15 * 60
# Vast.ai is collected only every 30 minutes to stay under its quota. The api applies the same ages.
SLOW_QUOTE_MAX_AGE_SECONDS = {"vastai": 45 * 60}


def _within(value: int, reference: int, limit_bps: int) -> bool:
    return abs(value - reference) * 10_000 <= reference * limit_bps


@dataclass
class MoveLimit:
    """Holds a jump for one observation, then accepts it if the next observation agrees."""

    limit_bps: int = MOVE_LIMIT_BPS
    last: int | None = None
    held: int | None = None

    def admit(self, value: int) -> bool:
        if self.last is None or _within(value, self.last, self.limit_bps):
            self.last, self.held = value, None
            return True
        if self.held is not None and _within(value, self.held, self.limit_bps):
            self.last, self.held = value, None
            return True
        self.held = value
        return False


def build_fast_report(slug: str, body: Mapping, now: datetime, limit: MoveLimit) -> FastReport:
    """Price the freshest quotes. Raises IndexNotReady when the value is withheld, never a stale one."""
    entries = [
        q
        for q in body["quotes"]
        if (now - parse_hour(q["observedAt"])).total_seconds()
        <= SLOW_QUOTE_MAX_AGE_SECONDS.get(q["name"], MAX_QUOTE_AGE_SECONDS)
    ]
    if not entries:
        raise IndexNotReady(f"{slug}: no quote newer than {MAX_QUOTE_AGE_SECONDS // 60} minutes")
    result = gri({q["name"]: int(q["priceMicroUsd"]) for q in entries}, body["methodologyVersion"])
    if result.value is None:
        raise IndexNotReady(f"{slug}: {result.valid_sources} valid sources, fast value withheld")
    # The value is as fresh as the oldest quote that went into it. Slow sources are left out:
    # their age would make the board refuse the value as stale.
    observed = min(
        parse_hour(q["observedAt"])
        for q in entries
        if q["name"] in result.kept and q["name"] not in SLOW_QUOTE_MAX_AGE_SECONDS
    )
    if not limit.admit(result.value):
        raise IndexNotReady(f"{slug}: move to {result.value} held for one more observation")
    return FastReport(
        index_id=index_id_for(f"GRI-{slug.upper()}"),
        observed_at=int(observed.timestamp()),
        value=result.value,
        sources=result.valid_sources,
        methodology_version=encode_methodology(body["methodologyVersion"]),
    )


def fast_payload(signed: SignedFastReport) -> dict:
    r = signed.report
    return {
        "report": {
            "indexId": r.index_id,
            "observedAt": str(r.observed_at),
            "value": str(r.value),
            "sources": r.sources,
            "methodologyVersion": r.methodology_version,
        },
        "signature": signed.signature,
    }


def run_fast_once(
    client: httpx.Client, settings: Settings, now: datetime, limits: dict[str, MoveLimit]
) -> int:
    """Sign and post one fast value per configured index; return how many the board took."""
    taken = 0
    for slug in settings.slugs:
        try:
            response = client.get(f"{settings.input_url}/v1/indexes/{slug}/quotes")
            response.raise_for_status()
            report = build_fast_report(
                slug, response.json(), now, limits.setdefault(slug, MoveLimit())
            )
            signed = sign_fast_report(
                settings.signing_key, settings.chain_id, settings.oracle_address, report
            )
            reply = client.post(
                f"{settings.board_url}/v1/fast-reports", json={"reports": [fast_payload(signed)]}
            )
            reply.raise_for_status()
        except IndexNotReady as reason:
            log.info("%s", reason)
            continue
        except httpx.HTTPError:
            log.exception("%s: fast value api call failed", slug)
            continue
        outcome = reply.json()["results"][0]
        if outcome["outcome"] in ("accepted", "duplicate"):
            taken += 1
        else:
            log.error("%s: fast value not taken by the board: %s", slug, outcome)
    return taken
