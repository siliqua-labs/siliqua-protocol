import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { CHAIN_TABLES, cutover } from "./cutover.ts";
import { migrate } from "./migrate.ts";

// Needs a local Postgres; runs in a private schema that is dropped afterwards.
const DATABASE_URL = process.env.DATABASE_URL;
const SCHEMA = `cutover_test_${process.pid}`;
const skip = DATABASE_URL ? false : "DATABASE_URL is not set";
const HASH = `0x${"a".repeat(64)}`;
const ADDRESS = `0x${"b".repeat(40)}`;
// Larger than any float can hold exactly.
const NONCE =
  "115792089237316195423570985008687907853269984665640564039457584007913129639935";

let pool: pg.Pool;
let root: string;

before(async () => {
  if (!DATABASE_URL) return;
  const admin = new pg.Client({ connectionString: DATABASE_URL });
  await admin.connect();
  await admin.query(`create schema ${SCHEMA}`);
  await admin.end();
  pool = new pg.Pool({
    connectionString: DATABASE_URL,
    options: `-c search_path=${SCHEMA}`,
    max: 2,
  });
  await migrate(
    pool,
    fileURLToPath(new URL("../../../db/migrations", import.meta.url)),
    { info() {} },
  );
  root = mkdtempSync(join(tmpdir(), "cutover-"));
});

after(async () => {
  if (!DATABASE_URL) return;
  await pool.end();
  rmSync(root, { recursive: true, force: true });
  const admin = new pg.Client({ connectionString: DATABASE_URL });
  await admin.connect();
  await admin.query(`drop schema ${SCHEMA} cascade`);
  await admin.end();
});

beforeEach(async () => {
  if (!DATABASE_URL) return;
  await pool.query(`truncate table ${CHAIN_TABLES.join(", ")}`);
  await pool.query(
    "insert into sources (id) values ('kept') on conflict do nothing",
  );
});

async function seed(chainId: number): Promise<void> {
  await pool.query(
    "insert into indexer_state (name, block_number, block_hash) values ($1, 1, $2)",
    [`oracle:${chainId}:${ADDRESS}`, HASH],
  );
  await pool.query(
    `insert into oracle_reports
       (index_id, slot_ts, operator, value, sources, methodology_version, nonce, signature)
     values ($1, 3600, $2, 1, 5, 10000, $3, $4)`,
    [HASH, ADDRESS, NONCE, `0x${"c".repeat(130)}`],
  );
}

async function count(table: string): Promise<number> {
  const result = await pool.query(`select count(*)::int as n from ${table}`);
  return result.rows[0].n;
}

test("lists every table the chain migrations create", { skip }, async () => {
  const created = [
    "0002_oracle_reports.sql",
    "0003_oracle_events.sql",
    "0004_market_events.sql",
  ].flatMap((file) => {
    const sql = readFileSync(
      new URL(`../../../db/migrations/${file}`, import.meta.url),
      "utf8",
    );
    return [...sql.matchAll(/^create table (\w+)/gm)].map((match) => match[1]);
  });
  assert.deepEqual([...CHAIN_TABLES].sort(), created.sort());
});

test("a dry run counts and changes nothing", { skip }, async () => {
  await seed(46630);
  const result = await cutover(pool, null);
  assert.equal(result.cleared, false);
  assert.equal(result.rows.oracle_reports, 1);
  assert.equal(await count("oracle_reports"), 1);
});

test("exports exact values, clears chain tables and keeps the rest", {
  skip,
}, async () => {
  await seed(46630);
  const dir = join(root, "applied");
  const result = await cutover(pool, dir);
  assert.equal(result.cleared, true);
  for (const table of CHAIN_TABLES) assert.equal(await count(table), 0);
  assert.equal(await count("sources"), 1);
  const exported = readFileSync(join(dir, "oracle_reports.jsonl"), "utf8");
  assert.ok(exported.includes(`"nonce":${NONCE}`));
  assert.ok(existsSync(join(dir, "markets.jsonl")));
});

test("refuses once the cursor belongs to another chain", {
  skip,
}, async () => {
  await seed(4663);
  await assert.rejects(cutover(pool, join(root, "mainnet")), /not for testnet/);
  assert.equal(await count("oracle_reports"), 1);
});

test("refuses rows whose chain is unknown", { skip }, async () => {
  await seed(46630);
  await pool.query("delete from indexer_state");
  await assert.rejects(
    cutover(pool, join(root, "unknown")),
    /no indexer cursor/,
  );
  assert.equal(await count("oracle_reports"), 1);
});

test("an existing export is not overwritten and nothing is cleared", {
  skip,
}, async () => {
  await seed(46630);
  const dir = join(root, "twice");
  await cutover(pool, dir);
  await seed(46630);
  await assert.rejects(cutover(pool, dir), /EEXIST/);
  assert.equal(await count("oracle_reports"), 1);
});
