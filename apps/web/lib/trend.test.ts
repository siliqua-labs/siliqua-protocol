import assert from "node:assert/strict";
import { test } from "node:test";
import { stackDays } from "./trend.ts";

const published = (date: string, a: number) => ({
  date,
  stale: false,
  bps: { A: a, OTHER: 10000 - a },
});
const stale = (date: string) => ({ date, stale: true, bps: null });

test("layers stack in the given order and end at the total", () => {
  assert.deepEqual(stackDays([published("2026-01-01", 2500)], ["A", "OTHER"]), [
    { shares: [2500, 7500], tops: [2500, 10000] },
  ]);
});

test("a stale day repeats the day before, or the first published one", () => {
  const days = [
    stale("2026-01-01"),
    published("2026-01-02", 1000),
    stale("2026-01-03"),
    published("2026-01-04", 4000),
  ];
  assert.deepEqual(
    stackDays(days, ["A", "OTHER"]).map((d) => d.shares[0]),
    [1000, 1000, 1000, 4000],
  );
});

test("nothing published draws nothing", () => {
  assert.deepEqual(stackDays([stale("2026-01-01")], ["A"]), []);
});
