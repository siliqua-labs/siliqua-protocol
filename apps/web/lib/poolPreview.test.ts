import assert from "node:assert/strict";
import { test } from "node:test";
import { outcomeText, tankShares } from "./poolPreview.ts";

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

test("tankShares moves the losing pool to the winner, less the fee", () => {
  assert.deepEqual(tankShares(2_500n, 7_500n, "YES", 200), {
    YES: { rest: 0.25, settled: 0.985 },
    NO: { rest: 0.75, settled: 0 },
  });
});

test("tankShares stays still when a side is empty", () => {
  assert.deepEqual(tankShares(0n, 30n, "YES", 200), {
    YES: { rest: 0, settled: 0 },
    NO: { rest: 1, settled: 1 },
  });
  assert.deepEqual(tankShares(0n, 0n, "NO", 200), {
    YES: { rest: 0, settled: 0 },
    NO: { rest: 0, settled: 0 },
  });
});
