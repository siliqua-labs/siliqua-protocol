import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import pg from "pg";
import type { Hex } from "viem";
import { buildStatus, loadStatus } from "./statusView.ts";

const A = `0x${"aa".repeat(32)}` as Hex;
const B = `0x${"bb".repeat(32)}` as Hex;
const labels = new Map([
  [A, "GRI-A100"],
  [B, "GRI-H100"],
]);
const T = 1795420800; // 2026-11-23 08:00 UTC
const H = 3600;

test("the unbroken run starts at the first value after the last gap", () => {
  const rows = [{ indexId: A, first: T, latest: T + 10 * H }];
  const gaps = [{ indexId: A, before: T + 2 * H, after: T + 6 * H }];
  const view = buildStatus(rows, gaps, labels, T + 11 * H);

  assert.equal(view.indexes[0]?.unbrokenSince, "2026-11-23T14:00:00Z");
  assert.equal(view.indexes[0]?.unbrokenHours, 5);
  assert.deepEqual(view.incidents, [
    {
      firstMissing: "2026-11-23T11:00:00Z",
      lastMissing: "2026-11-23T13:00:00Z",
      missingHours: 3,
      indexLabels: ["GRI-A100"],
    },
  ]);
});

test("indexes that missed the same hours share one incident", () => {
  const rows = [
    { indexId: A, first: T, latest: T + 3 * H },
    { indexId: B, first: T, latest: T + 3 * H },
  ];
  const gaps = [B, A].map((indexId) => ({
    indexId,
    before: T,
    after: T + 2 * H,
  }));
  const view = buildStatus(rows, gaps, labels, T + 4 * H);

  assert.equal(view.incidents.length, 1);
  assert.deepEqual(view.incidents[0]?.indexLabels, ["GRI-A100", "GRI-H100"]);
});

test("a value older than 3 hours is an open incident and ends the run", () => {
  const rows = [{ indexId: A, first: T, latest: T }];

  assert.equal(
    buildStatus(rows, [], labels, T + 3 * H).indexes[0]?.fresh,
    true,
  );
  const view = buildStatus(rows, [], labels, T + 5 * H);
  assert.equal(view.indexes[0]?.unbrokenHours, 0);
  assert.deepEqual(view.incidents[0], {
    firstMissing: "2026-11-23T09:00:00Z",
    lastMissing: null,
    missingHours: 4,
    indexLabels: ["GRI-A100"],
  });
});

// Needs a local Postgres; runs in a private schema that is dropped afterwards.
const DATABASE_URL = process.env.DATABASE_URL;
const skip = DATABASE_URL ? false : "DATABASE_URL is not set";

test("the gaps are found by the database", { skip }, async () => {
  const schema = `status_view_test_${process.pid}`;
  const pool = new pg.Pool({
    connectionString: DATABASE_URL,
    options: `-c search_path=${schema}`,
    max: 1,
  });
  try {
    await pool.query(`create schema ${schema}`);
    await pool.query(
      readFileSync(
        new URL(
          "../../../db/migrations/0003_oracle_events.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    for (const [i, slot] of [T, T + H, T + 4 * H].entries()) {
      await pool.query(
        `insert into oracle_slots (block_number, log_index, block_hash, block_time,
           index_id, slot_ts, value, kept_count, submitted_count, methodology_version)
         values ($1, 0, $2, now(), $3, $4, 1, 3, 3, 10000)`,
        [i + 1, `0x${"01".repeat(32)}`, A, slot],
      );
    }
    const view = await loadStatus(pool, labels, T + 5 * H);

    assert.equal(view.indexes[0]?.unbrokenSince, "2026-11-23T12:00:00Z");
    assert.equal(view.incidents[0]?.missingHours, 2);
  } finally {
    await pool.query(`drop schema if exists ${schema} cascade`);
    await pool.end();
  }
});
