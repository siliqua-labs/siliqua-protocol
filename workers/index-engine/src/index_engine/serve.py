"""Serves the latest hour of each index in the shape the oracle node reads.

A node on the same host reads its own inputs from here instead of from the Siliqua api, which is
what makes a partner node independent in data and not only in signing. The shape is the part of
`GET /v1/indexes/{slug}` that the node uses; the api stays the public reader.
"""

import json
import logging
import os
from collections.abc import Mapping
from datetime import UTC, datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

import psycopg

from index_engine.compute import index_id_for

MICRO = 1_000_000
ISO_SECONDS = "%Y-%m-%dT%H:%M:%SZ"
SLUG_PATH = "/v1/indexes/"

log = logging.getLogger(__name__)


def index_detail(
    slug: str,
    gpu_class: str,
    hour: datetime,
    value_micro: int | None,
    methodology_version: str,
    inputs: list[tuple[str, int, bool]],
) -> dict[str, Any]:
    """`inputs` are (source, price in micro-USD, kept). Every source is listed, kept or not: the
    node decides the outliers itself."""
    stamp = hour.astimezone(UTC).strftime(ISO_SECONDS)
    return {
        "methodologyVersion": methodology_version,
        "index": {
            # Must equal the api's label: the node hashes it into the on-chain index id.
            "indexId": f"GRI-{slug.upper()}",
            "gpuClass": gpu_class,
            "slug": slug,
            "valueMicroUsd": None if value_micro is None else str(value_micro),
        },
        "sources": [
            {"name": source, "priceMicroUsd": str(price), "included": kept, "fetchedAt": stamp}
            for source, price, kept in inputs
        ],
    }


def empty_detail(slug: str, gpu_class: str) -> dict[str, Any]:
    return {
        "methodologyVersion": None,
        "index": {
            "indexId": f"GRI-{slug.upper()}",
            "gpuClass": gpu_class,
            "slug": slug,
            "valueMicroUsd": None,
        },
        "sources": [],
    }


def load_detail(conn: psycopg.Connection, slug: str) -> dict[str, Any] | None:
    """The latest published row of the class, or None when the class is unknown.

    A known class with no hours answers with no sources, like the api: the node reads that as
    "not ready yet", which is normal on a database that has not collected anything.
    """
    gpu_class = conn.execute("select sku from gpu_classes where id = %s", (slug,)).fetchone()
    if gpu_class is None:
        return None
    index_id = index_id_for(slug)
    latest = conn.execute(
        "select hour, value::text, methodology_version from gri_hourly"
        " where index_id = %s order by hour desc limit 1",
        (index_id,),
    ).fetchone()
    if latest is None:
        return empty_detail(slug, gpu_class[0])
    hour, value, methodology_version = latest
    rows = conn.execute(
        "select source_id, price::text, kept from gri_inputs"
        " where index_id = %s and hour = %s order by source_id",
        (index_id, hour),
    ).fetchall()
    inputs = [(source, _micro(price), kept) for source, price, kept in rows]
    value_micro = None if value is None else _micro(value)
    return index_detail(slug, gpu_class[0], hour, value_micro, methodology_version, inputs)


def _micro(numeric: str) -> int:
    """Prices are stored as numeric(.., 6); an exact decimal-string split avoids any float."""
    whole, _, fraction = numeric.partition(".")
    return int(whole) * MICRO + int(fraction.ljust(6, "0")[:6])


def make_handler(database_url: str) -> type[BaseHTTPRequestHandler]:
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            path = self.path.split("?", 1)[0].rstrip("/")
            slug = path[len(SLUG_PATH) :] if path.startswith(SLUG_PATH) else ""
            if not slug or "/" in slug:
                self._reply(404, {"error": {"code": "not_found", "message": "Unknown path"}})
                return
            try:
                with psycopg.connect(database_url) as conn:
                    detail = load_detail(conn, slug)
            except psycopg.Error:
                log.exception("%s: database read failed", slug)
                self._reply(
                    503, {"error": {"code": "unavailable", "message": "Database not reachable"}}
                )
                return
            if detail is None:
                self._reply(404, {"error": {"code": "not_found", "message": "Unknown index"}})
                return
            self._reply(200, detail)

        def _reply(self, status: int, body: Mapping[str, Any]) -> None:
            payload = json.dumps(body).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

        def log_message(self, format: str, *args: Any) -> None:
            log.info("%s %s", self.address_string(), format % args)

    return Handler


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    database_url = os.environ.get("DATABASE_URL")
    if not database_url:
        raise RuntimeError("DATABASE_URL is not set")
    # Loopback by default: only a node on the same host reads these inputs.
    host = os.environ.get("INPUT_BIND", "127.0.0.1")
    port = int(os.environ.get("INPUT_PORT", "8081"))
    log.info("serving inputs on %s:%d", host, port)
    ThreadingHTTPServer((host, port), make_handler(database_url)).serve_forever()


if __name__ == "__main__":
    main()
