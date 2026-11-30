import assert from "node:assert/strict";
import { test } from "node:test";
import {
  collectable,
  type Holding,
  hasStake,
  idleCollectText,
  stage,
  takesBets,
  totals,
} from "./holding.ts";
import { STATUS_OPEN, STATUS_SETTLED, STATUS_VOID } from "./marketAbi.ts";

const base: Holding = {
  state: STATUS_OPEN,
  expired: false,
  yes: 10n,
  no: 0n,
  claimable: 0n,
};

test("an open market has nothing to collect", () => {
  assert.deepEqual(collectable(base), { claim: false, refund: false });
});

test("a settled market pays only a wallet with a payout", () => {
  const settled = { ...base, state: STATUS_SETTLED };
  assert.deepEqual(collectable({ ...settled, claimable: 25n }), {
    claim: true,
    refund: false,
  });
  assert.deepEqual(collectable(settled), { claim: false, refund: false });
});

test("a void or expired market refunds a wallet that staked", () => {
  assert.deepEqual(collectable({ ...base, state: STATUS_VOID }), {
    claim: false,
    refund: true,
  });
  assert.deepEqual(collectable({ ...base, expired: true }), {
    claim: false,
    refund: true,
  });
});

test("a void market refunds nothing to a wallet without stakes", () => {
  const empty = { ...base, state: STATUS_VOID, yes: 0n, no: 0n };
  assert.equal(hasStake(empty), false);
  assert.deepEqual(collectable(empty), { claim: false, refund: false });
});

test("betting ends at the close time while the status is still open", () => {
  assert.equal(takesBets(STATUS_OPEN, 100n, 99n), true);
  assert.equal(takesBets(STATUS_OPEN, 100n, 100n), false);
  assert.equal(takesBets(STATUS_VOID, 100n, 99n), false);
});

test("only an unsettled market is awaiting settlement", () => {
  assert.equal(idleCollectText(base), "Awaiting settlement");
  assert.equal(
    idleCollectText({ ...base, state: STATUS_SETTLED }),
    "Nothing to collect",
  );
});

test("a stake on either side counts", () => {
  assert.equal(hasStake({ ...base, yes: 0n, no: 3n }), true);
});

test("a position is grouped by what the wallet can do with it", () => {
  assert.equal(stage(base), "inPlay");
  assert.equal(stage({ ...base, expired: true }), "collect");
  assert.equal(stage({ ...base, state: STATUS_VOID }), "collect");
  const settled = { ...base, state: STATUS_SETTLED };
  assert.equal(stage({ ...settled, claimable: 5n }), "collect");
  assert.equal(stage(settled), "finished");
});

test("totals count only live stakes as in play", () => {
  assert.deepEqual(
    totals([
      { ...base, yes: 10n, no: 4n },
      { ...base, state: STATUS_SETTLED, claimable: 25n },
      { ...base, state: STATUS_SETTLED, yes: 0n, no: 7n },
      { ...base, state: STATUS_VOID, yes: 2n, no: 3n },
    ]),
    { yesInPlay: 10n, noInPlay: 4n, claim: 25n, refund: 5n },
  );
});
