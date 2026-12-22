from datetime import UTC, datetime, timedelta

import httpx
import pytest
from eth_account import Account
from eth_account.messages import encode_typed_data
from oracle_node.config import Settings, load_settings
from oracle_node.fast import MoveLimit, build_fast_report, fast_payload, run_fast_once
from oracle_node.signing import (
    DOMAIN_FIELDS,
    REPORT_FIELDS,
    FastReport,
    Report,
    encode_methodology,
    index_id_for,
    sign_fast_report,
    sign_report,
)
from oracle_node.worker import IndexNotReady

KEY = "0x" + "0a" * 32
ORACLE = "0x5fbdb2315678afecb367f032d93f642f64180aa3"
NOW = datetime(2026, 12, 12, 10, 7, 30, tzinfo=UTC)
PRICES = {"a": 3_520_000, "b": 3_523_000, "c": 3_530_000, "d": 3_521_000, "e": 3_525_000}


def body(prices=None, age_seconds=120):
    prices = PRICES if prices is None else prices
    seen = (NOW - timedelta(seconds=age_seconds)).strftime("%Y-%m-%dT%H:%M:%SZ")
    return {
        "methodologyVersion": "1.0",
        "quotes": [
            {"name": n, "priceMicroUsd": str(p), "observedAt": seen} for n, p in prices.items()
        ],
    }


def settings(fast=True):
    return Settings("http://api", "http://api", KEY, 31337, ORACLE, ("h100",), 300, fast)


def test_fast_value_is_the_hourly_computation_over_fresh_quotes():
    report = build_fast_report("h100", body(), NOW, MoveLimit())
    assert report.value == 3_523_000
    assert report.sources == 5
    assert report.index_id == index_id_for("GRI-H100")
    assert report.methodology_version == encode_methodology("1.0")
    assert report.observed_at == int((NOW - timedelta(seconds=120)).timestamp())


def test_quotes_older_than_fifteen_minutes_are_ignored():
    with pytest.raises(IndexNotReady, match="no quote newer"):
        build_fast_report("h100", body(age_seconds=16 * 60), NOW, MoveLimit())


def test_fewer_than_five_sources_is_withheld_not_carried_forward():
    with pytest.raises(IndexNotReady, match="withheld"):
        build_fast_report("h100", body({"a": 1_000_000, "b": 1_000_000}), NOW, MoveLimit())


def test_value_is_as_fresh_as_its_oldest_kept_quote():
    data = body()
    data["quotes"][0]["observedAt"] = (NOW - timedelta(minutes=10)).strftime("%Y-%m-%dT%H:%M:%SZ")
    report = build_fast_report("h100", data, NOW, MoveLimit())
    assert report.observed_at == int((NOW - timedelta(minutes=10)).timestamp())


def with_vast(age_minutes):
    data = body()
    seen = (NOW - timedelta(minutes=age_minutes)).strftime("%Y-%m-%dT%H:%M:%SZ")
    data["quotes"].append({"name": "vastai", "priceMicroUsd": "3522000", "observedAt": seen})
    return data


def test_vast_quote_counts_past_fifteen_minutes_without_aging_the_value():
    report = build_fast_report("h100", with_vast(40), NOW, MoveLimit())
    assert report.sources == 6
    assert report.observed_at == int((NOW - timedelta(seconds=120)).timestamp())


def test_vast_quote_older_than_its_own_limit_is_ignored():
    assert build_fast_report("h100", with_vast(46), NOW, MoveLimit()).sources == 5


def test_move_limit_holds_a_jump_then_accepts_it_when_the_next_observation_agrees():
    limit = MoveLimit()
    assert limit.admit(4_000_000)
    assert limit.admit(4_070_000)  # 1.75 percent, inside the limit
    assert not limit.admit(4_400_000)  # 8 percent: held
    assert limit.last == 4_070_000
    assert limit.admit(4_410_000)  # next observation agrees with the held one
    assert limit.last == 4_410_000


def test_move_limit_does_not_accept_a_second_jump_that_disagrees():
    limit = MoveLimit()
    limit.admit(4_000_000)
    assert not limit.admit(4_400_000)
    assert not limit.admit(5_000_000)
    assert limit.last == 4_000_000
    assert limit.held == 5_000_000


def test_move_limit_edge_is_inclusive():
    limit = MoveLimit()
    limit.admit(5_000_000)
    assert limit.admit(5_100_000)  # exactly 2 percent


def test_held_value_raises_not_ready():
    limit = MoveLimit()
    build_fast_report("h100", body(), NOW, limit)
    jumped = {n: p * 2 for n, p in PRICES.items()}
    with pytest.raises(IndexNotReady, match="held for one more observation"):
        build_fast_report("h100", body(jumped), NOW, limit)


def test_fast_signature_is_not_a_valid_hourly_signature():
    fast = FastReport(index_id_for("GRI-H100"), 1_795_420_800, 3_523_000, 5, 10_000)
    signed = sign_fast_report(KEY, 31337, ORACLE, fast)
    as_report = Report(
        fast.index_id, fast.observed_at, fast.value, fast.sources, fast.methodology_version, 1
    )
    hourly = sign_report(KEY, 31337, ORACLE, as_report)
    assert signed.signature != hourly.signature
    message = encode_typed_data(
        full_message={
            "types": {"EIP712Domain": DOMAIN_FIELDS, "Report": REPORT_FIELDS},
            "primaryType": "Report",
            "domain": {
                "name": "SiliquaOracle",
                "version": "1",
                "chainId": 31337,
                "verifyingContract": ORACLE,
            },
            "message": {
                "indexId": as_report.index_id,
                "timestamp": as_report.timestamp,
                "value": as_report.value,
                "sources": as_report.sources,
                "methodologyVersion": as_report.methodology_version,
                "nonce": 1,
            },
        }
    )
    recovered = Account.recover_message(message, signature=signed.signature)
    assert recovered.lower() != Account.from_key(KEY).address.lower()


def test_payload_matches_what_the_api_parses():
    fast = FastReport(index_id_for("GRI-H100"), 1_795_420_800, 3_523_000, 5, 10_000)
    payload = fast_payload(sign_fast_report(KEY, 31337, ORACLE, fast))
    assert payload["report"] == {
        "indexId": fast.index_id,
        "observedAt": "1795420800",
        "value": "3523000",
        "sources": 5,
        "methodologyVersion": 10_000,
    }
    assert len(payload["signature"]) == 132


def test_run_fast_once_posts_a_signed_value():
    posted = []

    def handler(request: httpx.Request) -> httpx.Response:
        if request.method == "GET":
            assert request.url.path == "/v1/indexes/h100/quotes"
            return httpx.Response(200, json=body())
        posted.append(request.read())
        return httpx.Response(200, json={"results": [{"outcome": "accepted"}]})

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        assert run_fast_once(client, settings(), NOW, {}) == 1
    assert b"observedAt" in posted[0]


def test_run_fast_once_keeps_going_when_an_index_is_not_ready():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=body({"a": 1_000_000}))

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        assert run_fast_once(client, settings(), NOW, {}) == 0


def test_fast_is_off_unless_asked_for():
    env = {
        "SIGNING_KEY": KEY,
        "ORACLE_ADDRESS": ORACLE,
        "ORACLE_INDEX_SLUGS": "h100",
        "API_URL": "http://api",
        "CHAIN_ID": "31337",
    }
    assert load_settings(env).fast_enabled is False
    assert load_settings({**env, "ORACLE_FAST": "1"}).fast_enabled is True
