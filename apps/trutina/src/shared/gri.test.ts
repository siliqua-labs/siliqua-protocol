import assert from "node:assert/strict";
import { test } from "node:test";
import {
  bandOf,
  diffBps,
  formatPercent,
  formatUsd,
  type IndexValue,
  isStale,
  parseUsdToMicro,
  perGpuHour,
  STALE_AFTER_MS,
} from "./gri.ts";

const NOW = Date.parse("2026-12-23T12:00:00Z");
const live: IndexValue = {
  slug: "h100",
  valueMicroUsd: "4190000",
  updatedAt: "2026-12-23T11:00:00Z",
  status: "LIVE",
  validSources: 8,
  change24hBps: 0,
  trend7d: [],
};

test("parseUsdToMicro reads plain, comma and cent prices", () => {
  assert.equal(parseUsdToMicro("$2.99"), 2_990_000n);
  assert.equal(parseUsdToMicro("$1,234.5"), 1_234_500_000n);
  assert.equal(parseUsdToMicro("4"), 4_000_000n);
  assert.equal(parseUsdToMicro("$0.452"), 452_000n);
});

test("parseUsdToMicro rejects other currencies and noise", () => {
  assert.equal(parseUsdToMicro("EUR 2.99"), null);
  assert.equal(parseUsdToMicro("2,99"), null);
  assert.equal(parseUsdToMicro("$2.99/hr"), null);
  assert.equal(parseUsdToMicro(""), null);
});

test("perGpuHour divides an 8-GPU node and rounds half up", () => {
  assert.equal(perGpuHour(23_920_000n, 8), 2_990_000n);
  assert.equal(perGpuHour(10n, 4), 3n);
  assert.throws(() => perGpuHour(1n, 0));
});

test("diffBps is exact and rounds half away from zero", () => {
  assert.equal(diffBps(4_940_000n, 4_190_000n), 1790n);
  assert.equal(diffBps(3_810_000n, 4_190_000n), -907n);
  assert.equal(diffBps(1_000_000n, 1_000_000n), 0n);
  assert.throws(() => diffBps(1n, 0n));
});

test("bandOf keeps exactly 2% neutral", () => {
  assert.equal(bandOf(200n), "neutral");
  assert.equal(bandOf(-200n), "neutral");
  assert.equal(bandOf(201n), "above");
  assert.equal(bandOf(-201n), "below");
});

test("formatPercent shows whole percent with a real minus sign", () => {
  assert.equal(formatPercent(1790n), "+18%");
  assert.equal(formatPercent(-907n), "\u22129%");
  assert.equal(formatPercent(49n), "0%");
  assert.equal(formatPercent(50n), "+1%");
  assert.equal(formatPercent(-50n), "\u22121%");
});

test("formatUsd rounds to cents half up", () => {
  assert.equal(formatUsd(2_990_000n), "$2.99");
  assert.equal(formatUsd(4_195_000n), "$4.20");
  assert.equal(formatUsd(457_334n), "$0.46");
});

test("isStale flips only after 3 hours", () => {
  const edge = new Date(NOW - STALE_AFTER_MS).toISOString();
  assert.equal(isStale({ ...live, updatedAt: edge }, NOW), false);
  const past = new Date(NOW - STALE_AFTER_MS - 1000).toISOString();
  assert.equal(isStale({ ...live, updatedAt: past }, NOW), true);
});

test("isStale treats a non-LIVE status or a bad timestamp as stale", () => {
  assert.equal(isStale({ ...live, status: "STALE" }, NOW), true);
  assert.equal(isStale({ ...live, updatedAt: "not a date" }, NOW), true);
  assert.equal(isStale(live, NOW), false);
});
