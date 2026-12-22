"""Applies the repository's SQL migrations to a partner database.

Same bookkeeping table and lock as packages/db, so a database moved between the two runners keeps
its history. Carat migrations are skipped: they need a database role that only exists on our own
deployment, and a GRI node does not run Carat.
"""

import logging
import os
from pathlib import Path

import psycopg

LOCK_KEY = 7_424_001
SKIPPED = "carat"
DEFAULT_DIR = Path(__file__).parents[4] / "db" / "migrations"

log = logging.getLogger(__name__)


def pending_files(directory: Path, done: set[str]) -> list[Path]:
    files = sorted(p for p in directory.glob("*.sql") if SKIPPED not in p.name)
    return [p for p in files if p.name not in done]


def migrate(conn: psycopg.Connection, directory: Path) -> list[str]:
    """Each file carries its own begin/commit, so `conn` must be in autocommit mode."""
    applied = []
    conn.execute("select pg_advisory_lock(%s)", (LOCK_KEY,))
    try:
        conn.execute(
            "create table if not exists schema_migrations ("
            " name text primary key, applied_at timestamptz not null default now())"
        )
        conn.execute("alter table schema_migrations enable row level security")
        done = {row[0] for row in conn.execute("select name from schema_migrations")}
        for path in pending_files(directory, done):
            try:
                conn.execute(path.read_text(encoding="utf-8"))
            except psycopg.Error as error:
                # The file's own transaction stays aborted on the session; clear it before
                # the lock is released.
                conn.execute("rollback")
                raise RuntimeError(f"migration {path.name} failed: {error}") from error
            conn.execute("insert into schema_migrations (name) values (%s)", (path.name,))
            applied.append(path.name)
            log.info("applied %s", path.name)
    finally:
        conn.execute("select pg_advisory_unlock(%s)", (LOCK_KEY,))
    return applied


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    database_url = os.environ.get("DATABASE_URL")
    if not database_url:
        raise RuntimeError("DATABASE_URL is not set")
    with psycopg.connect(database_url, autocommit=True) as conn:
        applied = migrate(conn, DEFAULT_DIR)
    log.info("%d migrations applied", len(applied))


if __name__ == "__main__":
    main()
