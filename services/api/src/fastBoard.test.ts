import assert from "node:assert/strict";
import { test } from "node:test";
import type { Pool } from "pg";
import type { Address, Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { buildApp } from "./app.ts";
import { combineFast, indexIdOfSlug } from "./fastBoard.ts";
import { type FastReport, fastReportTypes } from "./fastReport.ts";
import type { OracleDomain } from "./report.ts";

const ORACLE = "0x5fbdb2315678afecb367f032d93f642f64180aa3" as Address;
const DOMAIN: OracleDomain = { chainId: 31337, oracle: ORACLE };
const A = privateKeyToAccount(`0x${"0a".repeat(32)}`);
const B = privateKeyToAccount(`0x${"0b".repeat(32)}`);
const C = privateKeyToAccount(`0x${"0c".repeat(32)}`);
const STRANGER = privateKeyToAccount(`0x${"0d".repeat(32)}`);
const NOW_MS = Date.UTC(2027, 0, 1, 10, 0, 0);
const NOW_S = BigInt(NOW_MS / 1000);

const pool = {
  query: async (sql: string) => {
    if (sql.includes("from gpu_classes")) {
      return { rows: [{ id: "h100", sku: "H100 80GB SXM" }] };
    }
    throw new Error(`unexpected query: ${sql}`);
  },
} as unknown as Pool;

function fast(value: bigint, observedAt = NOW_S): FastReport {
  return {
    indexId: indexIdOfSlug("h100"),
    observedAt,
    value,
    sources: 6,
    methodologyVersion: 10000,
  };
}

async function signedBy(account: typeof A, report: FastReport) {
  const signature = await account.signTypedData({
    domain: {
      name: "SiliquaOracle",
      version: "1",
      chainId: DOMAIN.chainId,
      verifyingContract: DOMAIN.oracle,
    },
    types: fastReportTypes,
    primaryType: "FastReport",
    message: report,
  });
  return {
    report: {
      indexId: report.indexId,
      observedAt: report.observedAt.toString(),
      value: report.value.toString(),
      sources: report.sources,
      methodologyVersion: report.methodologyVersion,
    },
    signature,
  };
}

async function app(clock: { ms: number } = { ms: NOW_MS }) {
  return buildApp(pool, {
    reportBoard: {
      domain: DOMAIN,
      operators: new Set(
        [A.address, B.address, C.address].map(
          (x) => x.toLowerCase() as Address,
        ),
      ),
    },
    oracleToleranceBps: 100,
    now: () => clock.ms,
  });
}

async function post(
  server: Awaited<ReturnType<typeof app>>,
  entries: unknown[],
) {
  const response = await server.inject({
    method: "POST",
    url: "/v1/fast-reports",
    payload: { reports: entries },
  });
  return response.json().results as Array<Record<string, string>>;
}

test("combineFast follows the contract rule", () => {
  assert.deepEqual(combineFast([4_000_000n], 100), {
    value: null,
    kept: [false],
  });
  assert.equal(combineFast([4_000_000n, 4_000_001n], 100).value, 4_000_001n);
  const three = combineFast([4_000_000n, 4_010_000n, 5_000_000n], 100);
  assert.deepEqual(three.kept, [true, true, false]);
  assert.equal(three.value, 4_005_000n);
  const split = combineFast([1_000_000n, 3_000_000n, 9_000_000n], 100);
  assert.equal(split.value, null);
});

test("two operators sign and the fast value is their half-up mean", async () => {
  const server = await app();
  const results = await post(server, [
    await signedBy(A, fast(4_390_000n)),
    await signedBy(B, fast(4_390_001n)),
  ]);
  assert.deepEqual(
    results.map((r) => r.outcome),
    ["accepted", "accepted"],
  );
  const body = (
    await server.inject({ method: "GET", url: "/v1/indexes/h100/fast" })
  ).json();
  assert.equal(body.status, "live");
  assert.equal(body.valueMicroUsd, "4390001");
  assert.equal(body.reports.length, 2);
  assert.equal(body.verify.typeName, "FastReport");
  await server.close();
});

test("an outlier operator is shown but not included", async () => {
  const server = await app();
  await post(server, [
    await signedBy(A, fast(4_390_000n)),
    await signedBy(B, fast(4_400_000n)),
    await signedBy(C, fast(5_500_000n)),
  ]);
  const body = (
    await server.inject({ method: "GET", url: "/v1/indexes/h100/fast" })
  ).json();
  assert.equal(body.valueMicroUsd, "4395000");
  assert.equal(
    body.reports.filter((r: { included: boolean }) => r.included).length,
    2,
  );
  await server.close();
});

test("one operator is not enough to be live", async () => {
  const server = await app();
  await post(server, [await signedBy(A, fast(4_390_000n))]);
  const body = (
    await server.inject({ method: "GET", url: "/v1/indexes/h100/fast" })
  ).json();
  assert.equal(body.status, "stale");
  assert.equal(body.valueMicroUsd, null);
  await server.close();
});

test("values older than 15 minutes are no longer served as live", async () => {
  const clock = { ms: NOW_MS };
  const server = await app(clock);
  await post(server, [
    await signedBy(A, fast(4_390_000n)),
    await signedBy(B, fast(4_390_000n)),
  ]);
  clock.ms = NOW_MS + 16 * 60 * 1000;
  const body = (
    await server.inject({ method: "GET", url: "/v1/indexes/h100/fast" })
  ).json();
  assert.equal(body.status, "stale");
  assert.equal(body.valueMicroUsd, null);
  await server.close();
});

test("a stranger, a stale post and a future post are rejected", async () => {
  const server = await app();
  const results = await post(server, [
    await signedBy(STRANGER, fast(4_390_000n)),
    await signedBy(A, fast(4_390_000n, NOW_S - 20n * 60n)),
    await signedBy(A, fast(4_390_000n, NOW_S + 5n * 60n)),
  ]);
  assert.deepEqual(
    results.map((r) => r.code),
    ["unknown_signer", "stale", "bad_field"],
  );
  await server.close();
});

test("a newer value replaces, an older one is refused, a repeat is a duplicate", async () => {
  const server = await app();
  const first = await signedBy(A, fast(4_390_000n, NOW_S - 60n));
  const newer = await signedBy(A, fast(4_400_000n, NOW_S));
  assert.equal((await post(server, [first]))[0]?.outcome, "accepted");
  assert.equal((await post(server, [newer]))[0]?.outcome, "accepted");
  assert.equal((await post(server, [newer]))[0]?.outcome, "duplicate");
  assert.equal((await post(server, [first]))[0]?.code, "older");
  await server.close();
});

test("a fast signature does not verify as an hourly report", async () => {
  const server = await app();
  const entry = await signedBy(A, fast(4_390_000n));
  const asReport = {
    report: { ...entry.report, timestamp: entry.report.observedAt, nonce: "1" },
    signature: entry.signature as Hex,
  };
  const response = await server.inject({
    method: "POST",
    url: "/v1/reports",
    payload: { reports: [asReport] },
  });
  assert.equal(response.json().results[0].outcome, "rejected");
  await server.close();
});

test("an unknown index answers 404", async () => {
  const server = await app();
  const response = await server.inject({
    method: "GET",
    url: "/v1/indexes/nope/fast",
  });
  assert.equal(response.statusCode, 404);
  await server.close();
});
