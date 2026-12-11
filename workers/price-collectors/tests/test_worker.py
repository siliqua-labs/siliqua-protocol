"""End to end: mocked provider HTTP, real local Postgres, rolled back."""

import os
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import psycopg
import pytest
from price_collectors.registry import PROVIDERS
from price_collectors.worker import run_once

DATABASE_URL = os.environ.get("DATABASE_URL")
pytestmark = pytest.mark.skipif(DATABASE_URL is None, reason="DATABASE_URL is not set")

RUNPOD = (Path(__file__).parent / "fixtures" / "runpod_catalog_recorded.json").read_bytes()
NOW = datetime(2027, 3, 10, 12, 0, tzinfo=UTC)
ENABLED = {
    "COLLECTOR_RUNPOD_ENABLED": "true",
    "RUNPOD_API_KEY": "test-key",
    "COLLECTOR_VASTAI_ENABLED": "true",
    "VASTAI_API_KEY": "test-key",
}


@pytest.fixture
def conn():
    with psycopg.connect(DATABASE_URL) as connection:
        yield connection
        connection.rollback()


def client_for(vast_status):
    def handler(request: httpx.Request) -> httpx.Response:
        if "runpod" in request.url.host:
            return httpx.Response(200, content=RUNPOD)
        return httpx.Response(vast_status, content=b"nope")

    return httpx.Client(transport=httpx.MockTransport(handler))


def stored(conn):
    return conn.execute(
        "select source_id, gpu_class from price_observations where observed_at = %s order by 1, 2",
        (NOW,),
    ).fetchall()


def test_a_failing_provider_does_not_block_the_others(conn):
    results = run_once(conn, PROVIDERS, ENABLED, client_for(500), NOW, "0.0.1")
    assert {r.provider: r.error is None for r in results} == {"runpod": True, "vastai": False}
    assert stored(conn) == [
        ("runpod", "4090"),
        ("runpod", "a100"),
        ("runpod", "b200"),
        ("runpod", "b300"),
        ("runpod", "h100"),
        ("runpod", "h200"),
    ]


def test_nothing_enabled_stores_nothing(conn):
    assert run_once(conn, PROVIDERS, {}, client_for(200), NOW, "0.0.1") == []
    assert stored(conn) == []


def vast_calls_client(calls):
    def handler(request: httpx.Request) -> httpx.Response:
        if "runpod" in request.url.host:
            return httpx.Response(200, content=RUNPOD)
        calls.append(request.url.host)
        return httpx.Response(500, content=b"nope")

    return httpx.Client(transport=httpx.MockTransport(handler))


def test_quota_limited_provider_is_skipped_until_its_interval_has_passed(conn):
    providers = [p for p in PROVIDERS if p.name == "vastai"]
    assert providers[0].min_interval == timedelta(minutes=30)
    store_vast_observation(conn, NOW)
    calls = []
    client = vast_calls_client(calls)

    run_once(conn, providers, ENABLED, client, NOW + timedelta(minutes=29), "0.0.1")
    assert calls == []
    run_once(conn, providers, ENABLED, client, NOW + timedelta(minutes=30), "0.0.1")
    assert len(calls) == 1


def test_quota_limited_provider_is_called_when_it_has_never_been_stored(conn):
    providers = [p for p in PROVIDERS if p.name == "vastai"]
    calls = []
    run_once(conn, providers, ENABLED, vast_calls_client(calls), NOW, "0.0.1")
    assert len(calls) == 1


def store_vast_observation(conn, at):
    conn.execute("select ensure_price_observation_partition(%s)", (at.date().replace(day=1),))
    conn.execute("insert into sources (id) values ('vastai') on conflict do nothing")
    conn.execute(
        "insert into price_observations"
        " (source_id, gpu_class, observed_at, price, payload_sha256, collector_version)"
        " values ('vastai', '4090', %s, 0.5, 'x', '0.0.1')",
        (at,),
    )
