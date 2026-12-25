import assert from "node:assert/strict";
import { test } from "node:test";
import type { Pool } from "pg";
import { type Address, type Hex, keccak256, toHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { buildApp } from "./app.ts";
import { type OracleDomain, type Report, typedDataFor } from "./report.ts";

const ORACLE = "0x5fbdb2315678afecb367f032d93f642f64180aa3" as Address;
const DOMAIN: OracleDomain = { chainId: 31337, oracle: ORACLE };
const PARTNER = privateKeyToAccount(`0x${"0c".repeat(32)}`);
const STRANGER = privateKeyToAccount(`0x${"0d".repeat(32)}`);
const INDEX_ID = keccak256(toHex("GRI-H100"));

const REPORT: Report = {
  indexId: INDEX_ID,
  timestamp: 1795420800n,
  value: 3523000n,
  sources: 6,
  methodologyVersion: 10000,
  nonce: 1n,
};

async function signed(account: typeof PARTNER, report: Report) {
  const signature: Hex = await account.signTypedData(
    typedDataFor(DOMAIN, report),
  );
  return {
    report: {
      indexId: report.indexId,
      timestamp: report.timestamp.toString(),
      value: report.value.toString(),
      sources: report.sources,
      methodologyVersion: report.methodologyVersion,
      nonce: report.nonce.toString(),
    },
    signature,
  };
}

// Behaves like the table, and records every statement so a test can see which tables were touched.
function fakeShadowPool() {
  const rows: Array<Record<string, string>> = [];
  const statements: string[] = [];
  const query = async (sql: string, params: unknown[] = []) => {
    statements.push(sql);
    if (sql.includes("insert into shadow_reports")) {
      const [indexId, slot, operator, , , , nonce, signature] = params as [
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
      ];
      const clash = rows.some(
        (r) =>
          r.operator === operator &&
          ((r.indexId === indexId && r.slot === slot) || r.nonce === nonce),
      );
      if (clash) return { rows: [] };
      rows.push({ indexId, slot, operator, nonce, signature });
      return { rows: [{ id: "1" }] };
    }
    if (sql.includes("insert into oracle_reports")) {
      return { rows: [{ id: "1" }] };
    }
    if (sql.includes("select signature from shadow_reports")) {
      const [operator, indexId, slot] = params as [string, string, string];
      return {
        rows: rows.filter(
          (r) =>
            r.operator === operator && r.indexId === indexId && r.slot === slot,
        ),
      };
    }
    if (sql.includes("from shadow_reports where index_id")) {
      return { rows: [] };
    }
    throw new Error(`unexpected query: ${sql}`);
  };
  return { pool: { query } as unknown as Pool, rows, statements };
}

async function shadow() {
  const fake = fakeShadowPool();
  const app = await buildApp(fake.pool, {
    shadowBoard: {
      domain: DOMAIN,
      operators: new Set([PARTNER.address.toLowerCase() as Address]),
    },
  });
  return { app, ...fake };
}

async function post(
  app: Awaited<ReturnType<typeof buildApp>>,
  reports: unknown[],
) {
  const response = await app.inject({
    method: "POST",
    url: "/v1/shadow/reports",
    payload: { reports },
  });
  return { status: response.statusCode, body: response.json() };
}

test("a report from a shadow operator is stored under the recovered address", async () => {
  const { app, rows } = await shadow();
  const { status, body } = await post(app, [await signed(PARTNER, REPORT)]);
  assert.equal(status, 200);
  assert.deepEqual(body.results, [
    { operator: PARTNER.address.toLowerCase(), outcome: "accepted" },
  ]);
  assert.equal(rows.length, 1);
});

test("a signer outside the shadow allowlist is rejected and nothing is stored", async () => {
  const { app, rows } = await shadow();
  const { body } = await post(app, [await signed(STRANGER, REPORT)]);
  assert.equal(body.results[0].outcome, "rejected");
  assert.equal(body.results[0].code, "unknown_signer");
  assert.equal(rows.length, 0);
});

test("resending the same report is a duplicate and a different value for the slot a conflict", async () => {
  const { app } = await shadow();
  await post(app, [await signed(PARTNER, REPORT)]);
  const again = await post(app, [await signed(PARTNER, REPORT)]);
  assert.equal(again.body.results[0].outcome, "duplicate");
  const other = await post(app, [
    await signed(PARTNER, { ...REPORT, value: 3600000n }),
  ]);
  assert.equal(other.body.results[0].outcome, "slot_conflict");
});

test("a shadow report never touches the live report table", async () => {
  const { app, statements } = await shadow();
  await post(app, [await signed(PARTNER, REPORT)]);
  await app.inject({
    method: "GET",
    url: `/v1/shadow/reports?indexId=${INDEX_ID}&timestamp=1795420800`,
  });
  assert.ok(statements.length > 0);
  assert.ok(statements.every((sql) => !sql.includes("oracle_reports")));
});

test("a shadow report from a live operator also reaches the live board, others do not", async () => {
  const fake = fakeShadowPool();
  const partner = PARTNER.address.toLowerCase() as Address;
  const stranger = STRANGER.address.toLowerCase() as Address;
  const app = await buildApp(fake.pool, {
    reportBoard: { domain: DOMAIN, operators: new Set([partner]) },
    shadowBoard: { domain: DOMAIN, operators: new Set([partner, stranger]) },
  });
  const live = () =>
    fake.statements.filter((sql) => sql.includes("insert into oracle_reports"))
      .length;
  await post(app, [await signed(STRANGER, REPORT)]);
  assert.equal(live(), 0);
  await post(app, [await signed(PARTNER, REPORT)]);
  assert.equal(live(), 1);
  // A slot the shadow board already held when the partner went live still gets through.
  await post(app, [await signed(PARTNER, REPORT)]);
  assert.equal(live(), 2);
  // A second value for the same slot is a conflict and goes nowhere.
  await post(app, [await signed(PARTNER, { ...REPORT, value: 3600000n })]);
  assert.equal(live(), 2);
});

test("without a shadow allowlist the board says so", async () => {
  const app = await buildApp(fakeShadowPool().pool);
  const { status, body } = await post(app, [{}]);
  assert.equal(status, 503);
  assert.equal(body.error.code, "shadow_board_disabled");
});

test("a malformed batch is a 400", async () => {
  const { app } = await shadow();
  assert.equal((await post(app, [])).status, 400);
  const many = await signed(PARTNER, REPORT);
  assert.equal((await post(app, new Array(17).fill(many))).status, 400);
});

test("reading a slot needs a bytes32 index id and a timestamp", async () => {
  const { app } = await shadow();
  const bad = await app.inject({
    method: "GET",
    url: "/v1/shadow/reports?indexId=0x12&timestamp=1",
  });
  assert.equal(bad.statusCode, 400);
});
