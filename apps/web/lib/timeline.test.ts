import assert from "node:assert/strict";
import { test } from "node:test";
import { elapsedShare, timeLeft } from "./timeline.ts";

test("elapsedShare stays between the two ends", () => {
  assert.equal(elapsedShare(100, 200, 50), 0);
  assert.equal(elapsedShare(100, 200, 150), 0.5);
  assert.equal(elapsedShare(100, 200, 200), 1);
  assert.equal(elapsedShare(100, 200, 300), 1);
});

test("timeLeft keeps the two largest units", () => {
  const minute = 60_000;
  assert.equal(timeLeft((5 * 1440 + 3 * 60 + 59) * minute), "5d 3h");
  assert.equal(timeLeft((3 * 60 + 12) * minute), "3h 12m");
  assert.equal(timeLeft(12 * minute + 59_000), "12m");
  assert.equal(timeLeft(59_000), "under 1m");
});
