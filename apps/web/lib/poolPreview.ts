import { estimatePayout } from "./tradeMath.ts";

export type Side = "YES" | "NO";

/** What the stakes already in the winning pool get back if the pools stayed as they are. */
export function outcomeText(
  winning: bigint,
  losing: bigint,
  feeBps: number,
  symbol: string,
): string {
  if (winning === 0n) return "Void: every stake is refunded";
  if (losing === 0n) return "Stake back, no fee";
  const perHundred =
    (estimatePayout(winning, 0n, losing, feeBps) * 100n) / winning;
  const cents = (perHundred % 100n).toString().padStart(2, "0");
  return `1 ${symbol} staked returns ${perHundred / 100n}.${cents} ${symbol}`;
}

/** What the settlement drawing shows: whole coins per side, and who wins in each half of its loop. */
export type CoinPlan = {
  yes: number;
  no: number;
  // Null where nothing moves: a void market, or a side that is empty (refund or stakes back).
  winners: [Side, Side] | null;
};

export function coinPlan(
  yes: bigint,
  no: bigint,
  coins: number,
  voided: boolean,
  winner?: Side,
): CoinPlan {
  const total = yes + no;
  if (total === 0n) return { yes: 0, no: 0, winners: null };
  const both = yes > 0n && no > 0n;
  const rounded = Math.round(
    (Number((yes * 10_000n) / total) / 10_000) * coins,
  );
  // A side with any stake keeps at least one coin.
  const own = both ? Math.min(coins - 1, Math.max(1, rounded)) : rounded;
  return {
    yes: own,
    no: coins - own,
    // A settled market replays its result; any other shows both ways it can end.
    winners: voided || !both ? null : winner ? [winner, winner] : ["YES", "NO"],
  };
}

/** The loop at `at` (1 is one full loop): each half rests, moves the coins, holds, then returns. */
export function settleMoment(at: number) {
  const half: 0 | 1 = at % 1 < 0.5 ? 0 : 1;
  const v = (at * 2) % 1;
  const forward = v >= 0.16 && v < 0.64;
  const progress =
    v < 0.16 ? 0 : forward ? (v - 0.16) / 0.48 : Math.min(1, (1 - v) / 0.12);
  return { half, progress, forward, lit: v >= 0.16 && v < 0.92 };
}
