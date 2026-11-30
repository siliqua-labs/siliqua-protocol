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

/** Fill of each tank, 0 to 1 of the whole pool, before settlement and after `winner` takes it. */
export function tankShares(
  yes: bigint,
  no: bigint,
  winner: Side,
  feeBps: number,
): Record<Side, { rest: number; settled: number }> {
  const total = yes + no;
  const share = (amount: bigint) =>
    total === 0n ? 0 : Number((amount * 10_000n) / total) / 10_000;
  const winning = winner === "YES" ? yes : no;
  const losing = total - winning;
  // Nothing moves when a side is empty: the market refunds or returns stakes.
  const moves = winning > 0n && losing > 0n;
  const side = (own: bigint, name: Side) => ({
    rest: share(own),
    settled: !moves
      ? share(own)
      : name === winner
        ? share(estimatePayout(winning, 0n, losing, feeBps))
        : 0,
  });
  return { YES: side(yes, "YES"), NO: side(no, "NO") };
}
