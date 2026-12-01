import assert from "node:assert/strict";
import { test } from "node:test";
import { coinPlan, outcomeText, settleMoment } from "./poolPreview.ts";

test("outcomeText shows the return per staked token after the fee", () => {
  assert.equal(
    outcomeText(100n, 100n, 200, "USDG"),
    "1 USDG staked returns 1.98 USDG",
  );
  // 25 against 75: 1 + 73.5 / 25 = 3.94.
  assert.equal(
    outcomeText(2_500n, 7_500n, 200, "USDG"),
    "1 USDG staked returns 3.94 USDG",
  );
  assert.equal(
    outcomeText(0n, 5n, 200, "USDG"),
    "Void: every stake is refunded",
  );
  assert.equal(outcomeText(5n, 0n, 200, "USDG"), "Stake back, no fee");
});

test("coinPlan splits the coins by pool share and plays both results", () => {
  assert.deepEqual(coinPlan(2_500n, 7_500n, 20, false), {
    yes: 5,
    no: 15,
    winners: ["YES", "NO"],
  });
  assert.deepEqual(coinPlan(2_500n, 7_500n, 20, false, "NO").winners, [
    "NO",
    "NO",
  ]);
});

test("coinPlan keeps a coin on a very small side", () => {
  assert.equal(coinPlan(1n, 999n, 20, false).yes, 1);
  assert.equal(coinPlan(999n, 1n, 20, false).no, 1);
});

test("coinPlan stays still when void or a side is empty", () => {
  assert.deepEqual(coinPlan(0n, 30n, 20, false), {
    yes: 0,
    no: 20,
    winners: null,
  });
  assert.deepEqual(coinPlan(0n, 0n, 20, false), {
    yes: 0,
    no: 0,
    winners: null,
  });
  assert.equal(coinPlan(1n, 1n, 20, true).winners, null);
});

test("settleMoment rests, moves, holds and returns in each half", () => {
  assert.equal(settleMoment(0).progress, 0);
  assert.equal(settleMoment(0).lit, false);
  assert.ok(Math.abs(settleMoment(0.2).progress - 0.5) < 1e-9);
  assert.equal(settleMoment(0.4).progress, 1);
  assert.ok(settleMoment(0.47).progress < 1);
  assert.equal(settleMoment(0.9).half, 1);
});
