import { type Holding, hasStake } from "./holding.ts";

// Shape of GET /v1/accounts/{address}/payouts in services/api/src/marketView.ts.
export type Payout = {
  market: string;
  kind: "claimed" | "refunded";
  amount: string;
};

// A slow history must not hold back the positions, which come from the chain.
const TIMEOUT_MS = 8_000;

export async function fetchPayouts(
  apiUrl: string,
  account: string,
): Promise<Payout[]> {
  const url = new URL(`/v1/accounts/${account}/payouts`, apiUrl);
  const response = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(
      `GET ${url.pathname} failed with status ${response.status}`,
    );
  }
  return ((await response.json()) as { payouts: Payout[] }).payouts;
}

/**
 * Markets this wallet has a position in: a stake still on chain, or a payout already taken. A
 * fully claimed market has no stake left, so only its payout keeps it listed.
 */
export function toPositions<M extends { id: string }>(
  markets: M[],
  holdings: Holding[],
  payouts: Payout[],
): { market: M; holding: Holding; payout: Payout | undefined }[] {
  return markets.flatMap((market, i) => {
    const holding = holdings[i];
    if (!holding) throw new Error(`no holding read for market ${market.id}`);
    const payout = payouts.find((p) => p.market === market.id.toLowerCase());
    return hasStake(holding) || payout ? [{ market, holding, payout }] : [];
  });
}
