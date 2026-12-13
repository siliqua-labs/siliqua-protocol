// What one user's rules say about one quote. Nothing is spent in M1, so the budget is checked per job.
import { type quote, toMicro } from "./quote.ts";
import type { Policy } from "./store.ts";

// Beta limit from the brief: no job above this, whatever the saved rules say.
export const BETA_PER_JOB_USDG = 20n;

export const perJobCap = (policy: Policy) => {
  const own = toMicro(policy.perJobUsdg);
  const beta = BETA_PER_JOB_USDG * 1_000_000n;
  return own < beta ? own : beta;
};

export function applyPolicy(
  gpu: string,
  result: ReturnType<typeof quote>,
  policy: Policy,
) {
  return {
    ...result,
    offers: result.offers.map((offer) => {
      const refused = [
        !result.mayBuy && "GRI is stale",
        !policy.gpus.includes(gpu) && "GPU not allowed",
        !policy.vendors.includes(offer.vendor) && "vendor not allowed",
        !offer.withinCeiling && "above your ceiling",
        offer.totalMicroUsd > perJobCap(policy) &&
          "above your per-job cap",
        offer.totalMicroUsd > toMicro(policy.budgetUsdg) && "above your budget",
      ].filter((reason) => reason !== false);
      return { ...offer, allowed: refused.length === 0, refused };
    }),
  };
}
