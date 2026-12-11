import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import pg, { type Pool } from "pg";
import { buildApp } from "./app.ts";
import { historyStore, indexIdOf, parseTime } from "./historyView.ts";

const T = 1795420800; // 2026-11-23 08:00 UTC
const H = 3600;

function slotRow(ts: number, value = "2000000") {
  return {
    slot_ts: String(ts),
    value,
    kept_count: 3,
    submitted_count: 3,
    methodology_version: "10000",
  };
}

function fakePool(rows: ReturnType<typeof slotRow>[]) {
  const since: number[] = [];
  const pool = {
    query: async (sql: string, params: unknown[] = []) => {
      if (sql.includes("from gpu_classes"))
        return { rows: [{ id: "h100", sku: "H100 80GB SXM" }] };
      since.push(params[1] as number);
      return {
        rows: rows.filter((r) => Number(r.slot_ts) >= (params[1] as number)),
      };
    },
  } as unknown as Pool;
  return { pool, since };
}

test("pages hold at most `limit` points and say where the next one starts", async () => {
  const { pool } = fakePool([0, 1, 2].map((i) => slotRow(T + i * H)));
  const history = historyStore(pool, () => 0);
  const first = await history("GRI-H100", 0, T + 10 * H, 2);

  assert.deepEqual(
    first.points.map((p) => p.hour),
    ["2026-11-23T08:00:00Z", "2026-11-23T09:00:00Z"],
  );
  assert.equal(first.next, "2026-11-23T10:00:00Z");
  const rest = await history("GRI-H100", T + 2 * H, T + 10 * H, 2);
  assert.equal(rest.points.length, 1);
  assert.equal(rest.next, null);
});

test("`to` is exclusive", async () => {
  const { pool } = fakePool([slotRow(T), slotRow(T + H)]);
  const view = await historyStore(pool, () => 0)("GRI-H100", T, T + H, 10);
  assert.equal(view.points.length, 1);
});

test("the database is read once a minute, and only the recent tail again", async () => {
  const rows = [slotRow(T), slotRow(T + 10 * H)];
  const { pool, since } = fakePool(rows);
  let clock = 0;
  const history = historyStore(pool, () => clock);
  await Promise.all([
    history("GRI-H100", 0, T + 99 * H, 10),
    history("GRI-H100", 0, T + 99 * H, 10),
  ]);
  clock = 59_999;
  await history("GRI-H100", 0, T + 99 * H, 10);
  assert.deepEqual(since, [0]);

  // An hour that finalized late, behind the newest one.
  rows.splice(1, 0, slotRow(T + 8 * H));
  clock = 60_000;
  const view = await history("GRI-H100", 0, T + 99 * H, 10);
  assert.deepEqual(since, [0, T + 4 * H]);
  assert.equal(view.points.length, 3);
});

test("times are ISO with a zone, or unix seconds", () => {
  assert.equal(parseTime("2026-11-23T08:00:00Z"), T);
  assert.equal(parseTime(String(T)), T);
  assert.equal(parseTime("2026-11-23"), null);
  assert.equal(parseTime("2026-11-23T08:00:00"), null);
  assert.equal(parseTime("yesterday"), null);
});

test("the route validates its input and answers for a known index", async () => {
  const app = await buildApp(fakePool([slotRow(T)]).pool);
  const ok = await app.inject("/v1/indexes/h100/history?limit=1");
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.json().points[0].valueMicroUsd, "2000000");
  assert.equal(ok.headers["cache-control"], "public, max-age=60");

  for (const bad of ["limit=0", "limit=1001", "limit=x", "from=nope", "to=1"]) {
    const res = await app.inject(`/v1/indexes/h100/history?from=2&${bad}`);
    assert.equal(res.statusCode, 400, bad);
    assert.equal(res.json().error.code, "bad_request", bad);
  }
  const unknown = await app.inject("/v1/indexes/zzz/history");
  assert.equal(unknown.statusCode, 404);
});

test("each address has its own request allowance behind the proxy", async () => {
  const app = await buildApp(fakePool([slotRow(T)]).pool, {
    rateLimitPerMinute: 1,
  });
  const ask = (address: string) =>
    app.inject({
      url: "/v1/indexes/h100/history",
      headers: { "x-real-ip": address },
    });
  assert.equal((await ask("203.0.113.1")).statusCode, 200);
  assert.equal((await ask("203.0.113.1")).statusCode, 429);
  assert.equal((await ask("203.0.113.2")).statusCode, 200);
});

const DATABASE_URL = process.env.DATABASE_URL;

test("reads finalized slots from Postgres", {
  skip: DATABASE_URL ? false : "DATABASE_URL is not set",
}, async () => {
  const schema = `history_view_test_${process.pid}`;
  const db = new pg.Pool({
    connectionString: DATABASE_URL,
    options: `-c search_path=${schema}`,
    max: 1,
  });
  try {
    await db.query(`create schema ${schema}`);
    for (const name of ["0001_baseline.sql", "0003_oracle_events.sql"]) {
      await db.query(
        readFileSync(
          new URL(`../../../db/migrations/${name}`, import.meta.url),
          "utf8",
        ),
      );
    }
    await db.query(
      `insert into oracle_slots (block_number, log_index, block_hash, block_time, index_id,
           slot_ts, value, kept_count, submitted_count, methodology_version)
         values (1, 0, $1, now(), $2, $3, 4390000, 2, 3, 10000)`,
      [`0x${"01".repeat(32)}`, indexIdOf("GRI-H100"), T],
    );
    const view = await historyStore(db)("GRI-H100", 0, T + H, 10);
    assert.deepEqual(view.points, [
      {
        hour: "2026-11-23T08:00:00Z",
        valueMicroUsd: "4390000",
        keptCount: 2,
        submittedCount: 3,
        methodologyVersion: 10000,
      },
    ]);
  } finally {
    await db.query(`drop schema if exists ${schema} cascade`);
    await db.end();
  }
});
