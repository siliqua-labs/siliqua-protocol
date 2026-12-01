import assert from "node:assert/strict";
import { test } from "node:test";
import type { Holding } from "./holding.ts";
import { STATUS_SETTLED } from "./marketAbi.ts";
import { type Payout, toPositions } from "./payouts.ts";

const empty: Holding = {
  state: STATUS_SETTLED,
  expired: false,
  yes: 0n,
  no: 0n,
  claimable: 0n,
};

test("a market stays listed while it has a stake or a payout", () => {
  const claimed: Payout = { market: "0xbb", kind: "claimed", amount: "149" };
  const positions = toPositions(
    [{ id: "0xaa" }, { id: "0xBB" }, { id: "0xcc" }],
    [{ ...empty, no: 10n }, empty, empty],
    [claimed],
  );
  assert.deepEqual(
    positions.map((p) => [p.market.id, p.payout]),
    [
      ["0xaa", undefined],
      ["0xBB", claimed],
    ],
  );
});
