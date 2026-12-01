import assert from "node:assert/strict";
import { test } from "node:test";
import { latestReadout, leading } from "./narrativeReadout.ts";

test("the readout is the newest published day, whatever the order", () => {
  const readout = latestReadout([
    { date: "2026-11-30", stale: false, bps: { OTHER: 4000, A: 6000 } },
    { date: "2026-12-01", stale: true, bps: null },
    { date: "2026-11-29", stale: false, bps: { A: 10000 } },
  ]);
  assert.deepEqual(readout, {
    date: "2026-11-30",
    shares: [
      { name: "A", bps: 6000 },
      { name: "OTHER", bps: 4000 },
    ],
  });
});

test("no published day gives no readout", () => {
  assert.equal(latestReadout([]), null);
  assert.equal(
    latestReadout([{ date: "2026-12-01", stale: true, bps: null }]),
    null,
  );
});

test("the leading narratives are the largest and never OTHER", () => {
  const shares = [
    { name: "A", bps: 1000 },
    { name: "B", bps: 3000 },
    { name: "C", bps: 2000 },
    { name: "OTHER", bps: 4000 },
  ];
  assert.deepEqual(
    leading({ date: "2026-12-01", shares }, 2).map((s) => s.name),
    ["B", "C"],
  );
});
