import json
import threading
import urllib.error
import urllib.request
from datetime import UTC, datetime
from http.server import ThreadingHTTPServer

import psycopg
import pytest
from index_engine import serve

HOUR = datetime(2026, 11, 23, 7, 0, tzinfo=UTC)


def test_detail_has_what_the_node_reads():
    body = serve.index_detail(
        "h100",
        "H100 80GB SXM",
        HOUR,
        4_390_000,
        "1.0",
        [("runpod", 4_390_000, True), ("vast", 9_000_000, False)],
    )
    assert body["methodologyVersion"] == "1.0"
    assert body["index"]["indexId"] == "GRI-H100"
    assert body["index"]["valueMicroUsd"] == "4390000"
    assert body["sources"] == [
        {
            "name": "runpod",
            "priceMicroUsd": "4390000",
            "included": True,
            "fetchedAt": "2026-11-23T07:00:00Z",
        },
        {
            "name": "vast",
            "priceMicroUsd": "9000000",
            "included": False,
            "fetchedAt": "2026-11-23T07:00:00Z",
        },
    ]


def test_a_stale_hour_has_no_value_and_no_sources():
    body = serve.index_detail("h100", "H100 80GB SXM", HOUR, None, "1.0", [])
    assert body["index"]["valueMicroUsd"] is None
    assert body["sources"] == []


@pytest.mark.parametrize(
    ("numeric", "micro"),
    [("4.390000", 4_390_000), ("12", 12_000_000), ("0.000001", 1), ("3.5", 3_500_000)],
)
def test_numeric_text_becomes_micro_without_floats(numeric, micro):
    assert serve._micro(numeric) == micro


class FakeConn:
    def __init__(self, answers):
        self.answers = answers

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def execute(self, sql, params=()):
        for fragment, rows in self.answers.items():
            if fragment in sql:
                return Rows(rows)
        raise AssertionError(f"unexpected sql: {sql}")


class Rows:
    def __init__(self, rows):
        self.rows = rows

    def fetchone(self):
        return self.rows[0] if self.rows else None

    def fetchall(self):
        return self.rows


ANSWERS = {
    "from gpu_classes": [("H100 80GB SXM",)],
    "from gri_hourly": [(HOUR, "4.390000", "1.0")],
    "from gri_inputs": [("runpod", "4.390000", True), ("vast", "9.000000", False)],
}


def fetch(monkeypatch, path, answers=ANSWERS, fail=False):
    def connect(url):
        if fail:
            raise psycopg.OperationalError("down")
        return FakeConn(answers)

    monkeypatch.setattr(serve.psycopg, "connect", connect)
    server = ThreadingHTTPServer(("127.0.0.1", 0), serve.make_handler("postgres://unused"))
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        url = f"http://127.0.0.1:{server.server_address[1]}{path}"
        try:
            with urllib.request.urlopen(url) as response:
                return response.status, json.load(response)
        except urllib.error.HTTPError as error:
            return error.code, json.load(error)
    finally:
        server.shutdown()
        server.server_close()


def test_serves_the_latest_hour(monkeypatch):
    status, body = fetch(monkeypatch, "/v1/indexes/h100")
    assert status == 200
    assert body["index"]["indexId"] == "GRI-H100"
    assert [s["name"] for s in body["sources"]] == ["runpod", "vast"]


def test_trailing_slash_and_query_are_the_same_address(monkeypatch):
    assert fetch(monkeypatch, "/v1/indexes/h100/?x=1")[0] == 200


def test_unknown_class_is_not_found(monkeypatch):
    status, body = fetch(monkeypatch, "/v1/indexes/nope", {"from gpu_classes": []})
    assert status == 404
    assert body["error"]["code"] == "not_found"


def test_a_class_with_no_hours_answers_with_no_sources(monkeypatch):
    answers = {"from gpu_classes": [("H100 80GB SXM",)], "from gri_hourly": []}
    status, body = fetch(monkeypatch, "/v1/indexes/h100", answers)
    assert status == 200
    assert body["index"]["indexId"] == "GRI-H100"
    assert body["sources"] == []


@pytest.mark.parametrize("path", ["/", "/v1/indexes", "/v1/indexes/h100/quotes", "/other"])
def test_other_paths_are_not_found(monkeypatch, path):
    assert fetch(monkeypatch, path)[0] == 404


def test_database_down_is_a_clear_503(monkeypatch):
    status, body = fetch(monkeypatch, "/v1/indexes/h100", fail=True)
    assert status == 503
    assert body["error"]["code"] == "unavailable"
