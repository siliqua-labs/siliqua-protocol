import assert from "node:assert/strict";
import { test } from "node:test";
import { openHealth } from "./health.ts";
import { testStore } from "./testing.ts";

const t0 = Date.parse("2026-12-18T10:00:00Z");
const MIN = 60_000;

test("three failures inside an hour pause the vendor until an hour after the last one", async () => {
  const health = openHealth(await testStore());
  await health.record("texel", "not_ready", t0);
  await health.record("texel", "not_started", t0 + 10 * MIN);
  assert.equal(await health.pausedUntil("texel", t0 + 11 * MIN), null);
  await health.record("texel", "not_ready", t0 + 20 * MIN);
  assert.equal(await health.pausedUntil("texel", t0 + 21 * MIN), t0 + 80 * MIN);
  assert.equal(await health.pausedUntil("texel", t0 + 79 * MIN), t0 + 80 * MIN);
  assert.equal(await health.pausedUntil("texel", t0 + 80 * MIN), null);
});

test("failures more than an hour apart never pause", async () => {
  const health = openHealth(await testStore());
  await health.record("texel", "not_ready", t0);
  await health.record("texel", "not_ready", t0 + 40 * MIN);
  await health.record("texel", "not_ready", t0 + 80 * MIN);
  assert.equal(await health.pausedUntil("texel", t0 + 81 * MIN), null);
});

test("one vendor's pause does not touch the other", async () => {
  const health = openHealth(await testStore());
  for (let i = 0; i < 3; i++) await health.record("texel", "not_ready", t0 + i);
  assert.notEqual(await health.pausedUntil("texel", t0 + MIN), null);
  assert.equal(await health.pausedUntil("tensorgrid", t0 + MIN), null);
});

test("the summary counts a day of failures and reports the pause", async () => {
  const health = openHealth(await testStore());
  for (let i = 0; i < 3; i++) await health.record("texel", "not_ready", t0 + i);
  await health.record("texel", "not_ready", t0 - 30 * 60 * MIN);
  const [texel, tensorgrid] = await health.summary(
    ["texel", "tensorgrid"],
    t0 + MIN,
  );
  assert.deepEqual(texel, {
    vendor: "texel",
    fills: 0,
    failures: 3,
    pausedUntil: t0 + 2 + 60 * MIN,
  });
  assert.equal(tensorgrid?.pausedUntil, null);
});
