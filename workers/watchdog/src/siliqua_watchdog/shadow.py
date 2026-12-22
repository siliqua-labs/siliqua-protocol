"""Reviews a partner node's shadow week against the live oracle (docs/brief/node, gate N1).

Run by hand: `python -m siliqua_watchdog.shadow --days 7`. It reads our own database: the shadow
board's reports and the slots the oracle finalized.
"""

import argparse
import os
from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import psycopg

HOUR = 3600
# A slot takes reports from its end until 3 hours later (docs/spec/oracle-v1.md section 3).
LATE_WINDOW = 3 * HOUR
TOLERANCE_BPS = 100
MIN_UPTIME_BPS = 9500
MIN_AGREEMENT_BPS = 9500


@dataclass(frozen=True)
class ShadowReport:
    operator: str
    index_id: str
    slot_ts: int
    value: int
    received_at: datetime


@dataclass(frozen=True)
class OperatorReview:
    operator: str
    expected_slots: int
    reported_in_time: int
    compared: int
    within_tolerance: int

    @property
    def uptime_bps(self) -> int:
        return _share_bps(self.reported_in_time, self.expected_slots)

    @property
    def agreement_bps(self) -> int:
        return _share_bps(self.within_tolerance, self.compared)

    @property
    def passes(self) -> bool:
        return self.uptime_bps >= MIN_UPTIME_BPS and self.agreement_bps >= MIN_AGREEMENT_BPS


def _share_bps(part: int, whole: int) -> int:
    # Integer basis points, rounded down, so a node at 94.99% never reads as 95%.
    return 0 if whole == 0 else part * 10_000 // whole


def kept_by_the_contract(value: int, median: int, tolerance_bps: int = TOLERANCE_BPS) -> bool:
    """The oracle's rule: strictly more than the tolerance from the median is dropped."""
    return abs(value - median) * 10_000 <= median * tolerance_bps


def review(
    reports: Sequence[ShadowReport],
    live: dict[tuple[str, int], int],
    operators: Sequence[str],
) -> list[OperatorReview]:
    """`live` maps (index_id, slot_ts) to the finalized median; those slots are what each operator
    was expected to report. A report counts as in time when it arrived inside the late window."""
    by_operator: dict[str, dict[tuple[str, int], ShadowReport]] = defaultdict(dict)
    for report in reports:
        by_operator[report.operator][(report.index_id, report.slot_ts)] = report

    reviews = []
    for operator in operators:
        own = by_operator.get(operator, {})
        in_time = compared = within = 0
        for key, median in live.items():
            report = own.get(key)
            if report is None:
                continue
            closes = datetime.fromtimestamp(key[1] + HOUR + LATE_WINDOW, UTC)
            if report.received_at <= closes:
                in_time += 1
            compared += 1
            if kept_by_the_contract(report.value, median):
                within += 1
        reviews.append(OperatorReview(operator, len(live), in_time, compared, within))
    return reviews


def load(
    conn: psycopg.Connection, start: int, end: int
) -> tuple[list[ShadowReport], dict[tuple[str, int], int]]:
    reports = [
        ShadowReport(operator, index_id, int(slot_ts), int(value), received_at)
        for operator, index_id, slot_ts, value, received_at in conn.execute(
            "select operator, index_id, slot_ts, value::text, received_at from shadow_reports"
            " where slot_ts >= %s and slot_ts < %s",
            (start, end),
        )
    ]
    live = {
        (index_id, int(slot_ts)): int(value)
        for index_id, slot_ts, value in conn.execute(
            "select index_id, slot_ts, value::text from oracle_slots"
            " where slot_ts >= %s and slot_ts < %s",
            (start, end),
        )
    }
    return reports, live


def format_review(reviews: Sequence[OperatorReview]) -> str:
    lines = ["operator                                    uptime  agreement  result"]
    for r in reviews:
        lines.append(
            f"{r.operator}  {r.uptime_bps / 100:6.2f}%  {r.agreement_bps / 100:8.2f}%  "
            f"{'pass' if r.passes else 'fail'}"
            f"  ({r.reported_in_time}/{r.expected_slots} in time, {r.within_tolerance}/{r.compared} within 1%)"
        )
    return "\n".join(lines)


def review_window(now: datetime, days: int, since: datetime | None) -> tuple[int, int]:
    """Slot range [start, end) to review. Slots whose late window is still open are left out:
    nobody is late yet. `since` cuts the start for a node that began mid-window, so slots from
    before it started are not counted as missed."""
    end_dt = now.replace(minute=0, second=0, microsecond=0) - timedelta(seconds=HOUR + LATE_WINDOW)
    start_dt = end_dt - timedelta(days=days)
    if since is not None:
        # The slot at the node's start hour is partial but still expected.
        start_dt = max(start_dt, since.replace(minute=0, second=0, microsecond=0))
    return int(start_dt.timestamp()), int(end_dt.timestamp())


def main(argv: Sequence[str]) -> None:
    parser = argparse.ArgumentParser(description="Review shadow operators against the live median.")
    parser.add_argument("--days", type=int, default=7)
    parser.add_argument(
        "--since",
        type=lambda text: datetime.fromisoformat(text).astimezone(UTC),
        help="ISO time when the node started, e.g. 2026-12-22T05:40+00:00",
    )
    parser.add_argument("--operator", action="append", required=True, help="repeat per operator")
    args = parser.parse_args(argv)
    database_url = os.environ.get("DATABASE_URL")
    if not database_url:
        raise SystemExit("DATABASE_URL is not set")
    start, end = review_window(datetime.now(UTC), args.days, args.since)
    with psycopg.connect(database_url) as conn:
        reports, live = load(conn, start, end)
    operators = [address.lower() for address in args.operator]
    print(format_review(review(reports, live, operators)))


if __name__ == "__main__":
    import sys

    main(sys.argv[1:])
