from datetime import UTC, datetime

from siliqua_watchdog.shadow import (
    HOUR,
    LATE_WINDOW,
    ShadowReport,
    format_review,
    kept_by_the_contract,
    review,
    review_window,
)

PARTNER = "0x" + "aa" * 20
INDEX = "0x" + "11" * 32
MEDIAN = 4_000_000


def slot(n):
    return 1_795_420_800 + n * HOUR


def report(n, value=MEDIAN, late_by=0, operator=PARTNER):
    arrived = datetime.fromtimestamp(slot(n) + HOUR + LATE_WINDOW + late_by, UTC)
    return ShadowReport(operator, INDEX, slot(n), value, arrived)


def live(count):
    return {(INDEX, slot(n)): MEDIAN for n in range(count)}


def test_the_bound_is_strict_like_the_contract():
    assert kept_by_the_contract(4_040_000, MEDIAN)
    assert not kept_by_the_contract(4_040_001, MEDIAN)
    assert kept_by_the_contract(3_960_000, MEDIAN)
    assert not kept_by_the_contract(3_959_999, MEDIAN)


def test_a_full_week_inside_the_bound_passes():
    [r] = review([report(n) for n in range(100)], live(100), [PARTNER])
    assert (r.uptime_bps, r.agreement_bps, r.passes) == (10_000, 10_000, True)


def test_a_missing_slot_lowers_uptime_not_agreement():
    reports = [report(n) for n in range(100) if n % 10 != 0]
    [r] = review(reports, live(100), [PARTNER])
    assert r.uptime_bps == 9_000
    assert r.agreement_bps == 10_000
    assert not r.passes


def test_a_report_after_the_late_window_is_not_in_time():
    reports = [report(n, late_by=1 if n < 10 else 0) for n in range(100)]
    [r] = review(reports, live(100), [PARTNER])
    assert r.reported_in_time == 90
    assert r.compared == 100


def test_values_outside_the_tolerance_lower_agreement():
    reports = [report(n, value=MEDIAN * 2 if n < 6 else MEDIAN) for n in range(100)]
    [r] = review(reports, live(100), [PARTNER])
    assert r.uptime_bps == 10_000
    assert r.agreement_bps == 9_400
    assert not r.passes


def test_exactly_95_percent_passes_and_just_under_does_not():
    just_on = [report(n) for n in range(95)]
    [on] = review(just_on, live(100), [PARTNER])
    assert on.uptime_bps == 9_500
    assert on.passes
    just_under = [report(n) for n in range(94)]
    [under] = review(just_under, live(100), [PARTNER])
    assert not under.passes


def test_slots_the_live_oracle_never_finalized_are_not_expected():
    reports = [report(n) for n in range(10)]
    [r] = review(reports, live(10), [PARTNER])
    assert r.expected_slots == 10


def test_an_operator_with_no_reports_fails_cleanly():
    [r] = review([], live(10), [PARTNER])
    assert (r.uptime_bps, r.agreement_bps, r.passes) == (0, 0, False)


def test_each_operator_is_judged_on_its_own_reports():
    other = "0x" + "bb" * 20
    reports = [report(n) for n in range(10)] + [
        report(n, operator=other, value=1) for n in range(10)
    ]
    first, second = review(reports, live(10), [PARTNER, other])
    assert first.passes
    assert not second.passes
    assert "fail" in format_review([first, second])


NOW = datetime(2026, 12, 22, 10, 30, tzinfo=UTC)


def test_the_window_stops_where_the_late_window_is_still_open():
    start, end = review_window(NOW, 1, None)
    assert end == int(datetime(2026, 12, 22, 6, 0, tzinfo=UTC).timestamp())
    assert end - start == 24 * HOUR


def test_since_cuts_the_start_to_the_hour_the_node_began():
    start, _ = review_window(NOW, 1, datetime(2026, 12, 22, 5, 40, tzinfo=UTC))
    assert start == int(datetime(2026, 12, 22, 5, 0, tzinfo=UTC).timestamp())


def test_since_never_widens_the_days_window():
    start, _ = review_window(NOW, 1, datetime(2026, 12, 1, tzinfo=UTC))
    assert start == review_window(NOW, 1, None)[0]
