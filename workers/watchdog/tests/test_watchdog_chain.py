from datetime import UTC, datetime, timedelta

import httpx
import pytest
from eth_utils import keccak
from siliqua_watchdog.chain import INDEX_IDS, low_balance, stale_values

NOW = datetime(2026, 12, 11, 12, 0, tzinfo=UTC)


def test_index_ids_are_the_hash_of_their_label():
    assert INDEX_IDS == {name: "0x" + keccak(text=name).hex() for name in INDEX_IDS}


def test_a_value_is_stale_only_after_three_hours():
    def at(age):
        return {index_id: int((NOW - age).timestamp()) for index_id in INDEX_IDS.values()}

    assert stale_values(at(timedelta(hours=3)), NOW) == []
    assert len(stale_values(at(timedelta(hours=3, seconds=1)), NOW)) == len(INDEX_IDS)
    assert stale_values({}, NOW) == []
    only_one = {INDEX_IDS["GRI-H100"]: int(NOW.timestamp())}
    assert "oracle:GRI-H200" in {finding.key for finding in stale_values(only_one, NOW)}


@pytest.mark.parametrize(
    ("response", "key"),
    [
        (httpx.Response(200, json={"result": hex(10)}), None),
        (httpx.Response(200, json={"result": hex(9)}), "relayer:balance:0xabc"),
        (httpx.Response(200, json={"error": {}}), "relayer:rpc:0xabc"),
        (httpx.Response(500), "relayer:rpc:0xabc"),
    ],
)
def test_the_balance_check_reports_and_never_raises(response, key):
    client = httpx.Client(transport=httpx.MockTransport(lambda request: response))
    findings = low_balance(client, "https://rpc.test/SECRET", "0xabc", 10, pause=0)
    assert [finding.key for finding in findings] == ([key] if key else [])
    assert all("SECRET" not in finding.message for finding in findings)


def test_a_dropped_request_is_retried_and_the_status_is_reported():
    replies = iter([httpx.Response(429), httpx.Response(200, json={"result": hex(10)})])
    client = httpx.Client(transport=httpx.MockTransport(lambda request: next(replies)))
    assert low_balance(client, "https://rpc.test", "0xabc", 10, pause=0) == []

    client = httpx.Client(transport=httpx.MockTransport(lambda request: httpx.Response(429)))
    [finding] = low_balance(client, "https://rpc.test", "0xabc", 10, pause=0)
    assert "HTTPStatusError 429" in finding.message
