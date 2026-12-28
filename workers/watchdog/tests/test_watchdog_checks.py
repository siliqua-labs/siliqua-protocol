import json
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from siliqua_watchdog.alert import AlertError, send_alert
from siliqua_watchdog.checks import Finding, coverage_findings, stale_sources
from siliqua_watchdog.config import ConfigError, load_settings
from siliqua_watchdog.worker import due_findings

T0 = datetime(2027, 5, 10, 0, 0, tzinfo=UTC)


def test_a_gap_is_described_and_keyed_by_where_it_started():
    (finding,) = coverage_findings([("h100", T0, T0 + timedelta(hours=7))])
    assert finding.key == f"coverage:h100:{T0.isoformat()}"
    assert finding.message == (
        "h100: no observation from 2027-05-10 00:00 to 2027-05-10 07:00 UTC (7:00:00)"
    )


def test_stale_and_missing_sources():
    now = T0 + timedelta(hours=1)
    latest = {"runpod": now - timedelta(minutes=10), "vastai": now - timedelta(hours=1)}
    findings = stale_sources(latest, {"runpod", "vastai", "akash"}, now, timedelta(minutes=30))
    assert [f.key for f in findings] == ["freshness:akash", "freshness:vastai"]


def test_source_not_expected_is_ignored():
    now = T0 + timedelta(days=3)
    assert stale_sources({"old": T0}, set(), now, timedelta(minutes=30)) == []


def test_open_findings_repeat_and_resolved_ones_alert_again():
    a, b = Finding("a", "a"), Finding("b", "b")
    sent: dict[str, datetime] = {}
    start = datetime(2027, 1, 1, tzinfo=UTC)
    hour = timedelta(hours=1)
    repeat = 6 * hour

    assert due_findings([a], sent, start, repeat) == [a]
    assert due_findings([a, b], sent, start + hour, repeat) == [b]
    assert due_findings([a, b], sent, start + 5 * hour, repeat) == []
    assert due_findings([a, b], sent, start + 6 * hour, repeat) == [a]
    assert due_findings([b], sent, start + 7 * hour, repeat) == [b]
    assert due_findings([a, b], sent, start + 8 * hour, repeat) == [a]


def test_relayer_addresses_are_split_on_commas():
    settings = load_settings({"DATABASE_URL": "x", "RELAYER_ADDRESS": "0x1, 0x2"})
    assert settings.relayer_addresses == ("0x1", "0x2")


def test_alert_posts_text_and_fails_on_error_status():
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(json.loads(request.content))
        return httpx.Response(500 if len(seen) > 1 else 204)

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        send_alert(client, "https://example.test/hook", [Finding("k", "runpod stale")])
        assert "runpod stale" in seen[0]["text"]
        with pytest.raises(AlertError, match="status 500"):
            send_alert(client, "https://example.test/hook", [Finding("k", "x")])


def test_settings_defaults_and_validation():
    settings = load_settings({"DATABASE_URL": "postgresql://x"})
    assert settings.interval_seconds == 600
    assert settings.window == timedelta(hours=720)
    assert settings.alert_webhook_url is None
    with pytest.raises(ConfigError):
        load_settings({})
    with pytest.raises(ConfigError):
        load_settings({"DATABASE_URL": "x", "WATCHDOG_INTERVAL_SECONDS": "10"})
    with pytest.raises(ConfigError):
        load_settings({"DATABASE_URL": "x", "WATCHDOG_WINDOW_HOURS": "abc"})


def test_a_failed_balance_read_alerts_only_after_three_rounds_in_a_row():
    from siliqua_watchdog.worker import confirmed_rpc_failures

    rpc = Finding("relayer:rpc:0xabc", "relayer balance could not be read")
    low = Finding("relayer:balance:0xabc", "low")
    streak: dict[str, int] = {}
    assert confirmed_rpc_failures([rpc, low], streak) == [low]
    assert confirmed_rpc_failures([rpc], streak) == []
    assert confirmed_rpc_failures([], streak) == []
    assert confirmed_rpc_failures([rpc], streak) == []
    assert confirmed_rpc_failures([rpc], streak) == []
    assert confirmed_rpc_failures([rpc], streak) == [rpc]
