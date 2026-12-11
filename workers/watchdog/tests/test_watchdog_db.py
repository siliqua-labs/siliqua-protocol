"""Runs against the local Postgres; test data sits in 2027-06 and each test is rolled back."""

import os
from datetime import UTC, datetime, timedelta

import psycopg
import pytest
from siliqua_watchdog.store import observation_gaps

DATABASE_URL = os.environ.get("DATABASE_URL")
pytestmark = pytest.mark.skipif(DATABASE_URL is None, reason="DATABASE_URL is not set")

T0 = datetime(2027, 6, 10, tzinfo=UTC)


@pytest.fixture
def conn():
    with psycopg.connect(DATABASE_URL) as connection:
        connection.execute("select ensure_price_observation_partition('2027-06-01')")
        connection.execute("insert into sources (id) values ('a'), ('b') on conflict do nothing")
        yield connection
        connection.rollback()


def observe(conn, source, gpu_class, at):
    conn.execute(
        "insert into price_observations"
        " (source_id, gpu_class, observed_at, price, payload_sha256, collector_version)"
        " values (%s, %s, %s, 1, 'h', '0')",
        (source, gpu_class, at),
    )


def gaps_for(conn, gpu_class, end):
    found = observation_gaps(conn, T0, end, timedelta(hours=6))
    return [(before, after) for name, before, after in found if name == gpu_class]


def test_a_gap_of_exactly_six_hours_is_allowed(conn):
    for offset in (0, 6, 12):
        observe(conn, "a", "h100", T0 + timedelta(hours=offset))
    assert gaps_for(conn, "h100", T0 + timedelta(hours=12)) == []


def test_gaps_in_the_middle_and_at_the_end_are_reported(conn):
    observe(conn, "a", "h100", T0)
    observe(conn, "b", "h100", T0)
    observe(conn, "a", "h100", T0 + timedelta(hours=8))
    assert gaps_for(conn, "h100", T0 + timedelta(hours=15)) == [
        (T0, T0 + timedelta(hours=8)),
        (T0 + timedelta(hours=8), T0 + timedelta(hours=15)),
    ]


def test_a_class_without_observations_is_one_gap(conn):
    end = T0 + timedelta(hours=7)
    assert gaps_for(conn, "b200", end) == [(T0, end)]


def test_a_new_class_is_not_missing_before_its_first_observation(conn):
    observe(conn, "a", "h200", T0 + timedelta(hours=20))
    assert gaps_for(conn, "h200", T0 + timedelta(hours=21)) == []


def test_a_class_quiet_since_before_the_window_is_reported(conn):
    conn.execute("select ensure_price_observation_partition('2027-05-01')")
    observe(conn, "a", "a100", T0 - timedelta(hours=1))
    observe(conn, "a", "a100", T0 + timedelta(hours=8))
    assert gaps_for(conn, "a100", T0 + timedelta(hours=8)) == [(T0, T0 + timedelta(hours=8))]
