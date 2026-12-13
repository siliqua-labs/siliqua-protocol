// What one user's rules say about one quote. Nothing is spent in M1, so the budget is checked per job.
import { type quote, toMicro } from "./quote.ts";
import type { Policy } from "./store.ts";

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
        offer.totalMicroUsd > toMicro(policy.perJobUsdg) &&
          "above your per-job cap",
        offer.totalMicroUsd > toMicro(policy.budgetUsdg) && "above your budget",
      ].filter((reason) => reason !== false);
      return { ...offer, allowed: refused.length === 0, refused };
    }),
  };
}
