import type { Address } from "viem";
import {
  marketAbi,
  STATUS_OPEN,
  STATUS_SETTLED,
  STATUS_VOID,
} from "./marketAbi.ts";
import type { walletClients } from "./wallet";

type PublicClient = Awaited<ReturnType<typeof walletClients>>["publicClient"];

export type Holding = {
  state: number;
  // An open market past its expiry turns void on the first refund call.
  expired: boolean;
  yes: bigint;
  no: bigint;
  claimable: bigint;
};

/** One wallet's stakes and payout in one market, read from the chain. */
export async function readHolding(
  client: PublicClient,
  market: Address,
  account: Address,
  blockTime: bigint,
): Promise<Holding> {
  const stake = (functionName: "yesStake" | "noStake" | "claimable") =>
    client.readContract({
      address: market,
      abi: marketAbi,
      functionName,
      args: [account],
    });
  const [state, expiresAt, yes, no, claimable] = await Promise.all([
    client.readContract({
      address: market,
      abi: marketAbi,
      functionName: "status",
    }),
    client.readContract({
      address: market,
      abi: marketAbi,
      functionName: "expiresAt",
    }),
    stake("yesStake"),
    stake("noStake"),
    stake("claimable"),
  ]);
  return {
    state,
    expired: state === STATUS_OPEN && blockTime >= expiresAt,
    yes,
    no,
    claimable,
  };
}

export function hasStake(h: Holding): boolean {
  return h.yes > 0n || h.no > 0n;
}

/** The on-chain status stays Open until settle, so only the close time ends betting. */
export function takesBets(
  state: number,
  closeTime: bigint,
  blockTime: bigint,
): boolean {
  return state === STATUS_OPEN && blockTime < closeTime;
}

export type Stage = "collect" | "inPlay" | "finished";

export function stage(h: Holding): Stage {
  const can = collectable(h);
  if (can.claim || can.refund) return "collect";
  return h.state === STATUS_OPEN ? "inPlay" : "finished";
}

/**
 * Wallet-wide sums in token base units. Stakes count as in play only while they can still win or
 * lose: a settled market keeps the losing stake on chain, so it must not be added.
 */
export function totals(holdings: Holding[]) {
  const sum = { yesInPlay: 0n, noInPlay: 0n, claim: 0n, refund: 0n };
  for (const h of holdings) {
    const can = collectable(h);
    if (can.claim) sum.claim += h.claimable;
    if (can.refund) sum.refund += h.yes + h.no;
    if (stage(h) === "inPlay") {
      sum.yesInPlay += h.yes;
      sum.noInPlay += h.no;
    }
  }
  return sum;
}

/** Shown where there is nothing to claim or refund. */
export function idleCollectText(h: Holding): string {
  return h.state === STATUS_OPEN ? "Awaiting settlement" : "Nothing to collect";
}

/** What the wallet can collect now: a payout from a settled market, or stakes back from a void one. */
export function collectable(h: Holding): { claim: boolean; refund: boolean } {
  return {
    claim: h.state === STATUS_SETTLED && h.claimable > 0n,
    refund: (h.state === STATUS_VOID || h.expired) && hasStake(h),
  };
}
