import logging
import os
import time
from collections.abc import Mapping, Sequence
from datetime import UTC, datetime, timedelta

import httpx
import psycopg
from price_collectors.registry import PROVIDERS
from price_collectors.runner import is_enabled

from siliqua_watchdog.alert import AlertError, send_alert
from siliqua_watchdog.chain import latest_slots, low_balance, stale_values
from siliqua_watchdog.checks import MAX_COVERAGE_GAP, Finding, coverage_findings, stale_sources
from siliqua_watchdog.config import Settings, load_settings
from siliqua_watchdog.store import (
    first_observation,
    latest_by_source,
    observation_gaps,
)

log = logging.getLogger(__name__)


def run_checks(
    conn: psycopg.Connection, settings: Settings, environ: Mapping[str, str], now: datetime
) -> list[Finding]:
    first = first_observation(conn)
    if first is None:
        return [Finding("empty", "no observations in the database yet")]
    # A new deployment has no history to be missing, so the window starts at the first row.
    window_start = max(first, now - settings.window)
    gaps = observation_gaps(conn, window_start, now, MAX_COVERAGE_GAP)
    expected = [provider.name for provider in PROVIDERS if is_enabled(provider, environ)]
    return coverage_findings(gaps) + stale_sources(
        latest_by_source(conn), expected, now, settings.source_max_age
    )


def due_findings(
    findings: Sequence[Finding], sent_at: dict[str, datetime], now: datetime, repeat: timedelta
) -> list[Finding]:
    """Findings never alerted, or last alerted at least `repeat` ago and still open.

    `sent_at` is updated, and drops keys that resolved.
    """
    keys = {finding.key for finding in findings}
    for resolved in sent_at.keys() - keys:
        del sent_at[resolved]
    due = [f for f in findings if f.key not in sent_at or now - sent_at[f.key] >= repeat]
    sent_at.update((finding.key, now) for finding in due)
    return due


RPC_FAILURES_BEFORE_ALERT = 3


def confirmed_rpc_failures(findings: list[Finding], streak: dict[str, int]) -> list[Finding]:
    """Hide a failed balance read until it has failed in several rounds in a row.

    A single dropped request says nothing about the relayer; a real outage lasts.
    """
    failing = {f.key for f in findings if f.key.startswith("relayer:rpc:")}
    for recovered in streak.keys() - failing:
        del streak[recovered]
    for key in failing:
        streak[key] = streak.get(key, 0) + 1
    return [
        f for f in findings if f.key not in failing or streak[f.key] >= RPC_FAILURES_BEFORE_ALERT
    ]


def main(argv: Sequence[str]) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    settings = load_settings(os.environ)
    once = "--once" in argv
    sent_at: dict[str, datetime] = {}
    rpc_streak: dict[str, int] = {}
    with psycopg.connect(settings.database_url) as conn, httpx.Client() as client:
        while True:
            started = time.monotonic()
            findings = run_checks(conn, settings, os.environ, datetime.now(UTC))
            findings += stale_values(latest_slots(conn), datetime.now(UTC))
            conn.rollback()
            if settings.rpc_url and settings.relayer_addresses:
                for address in settings.relayer_addresses:
                    findings += low_balance(
                        client, settings.rpc_url, address, settings.min_relayer_wei
                    )
            else:
                log.warning("RPC_URL or RELAYER_ADDRESS is not set; relayer balance not checked")
            findings = confirmed_rpc_failures(findings, rpc_streak)
            for finding in findings:
                log.error("%s", finding.message)
            if not findings:
                log.info("all checks passed")
            fresh = due_findings(findings, sent_at, datetime.now(UTC), settings.alert_repeat)
            if fresh and settings.alert_webhook_url:
                try:
                    send_alert(client, settings.alert_webhook_url, fresh)
                except AlertError as error:
                    # Forget the attempt so the next round tries again.
                    for finding in fresh:
                        sent_at.pop(finding.key, None)
                    log.error("alert delivery failed: %s", error)
            elif fresh:
                log.warning("ALERT_WEBHOOK_URL is not set; findings are logged only")
            if once:
                return 1 if findings else 0
            time.sleep(max(0.0, settings.interval_seconds - (time.monotonic() - started)))
