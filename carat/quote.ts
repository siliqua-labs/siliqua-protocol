// M1 prototype: quote only, public data, no keys and no payment.
// Money is bigint micro-USD per GPU-hour.

export type GpuClass = "h100" | "h200" | "b200" | "b300" | "a100" | "4090";
export type Vendor = "texel" | "tensorgrid";
export type Offer = { vendor: Vendor; microUsdPerHour: bigint };
export type Gri = { valueMicroUsd: bigint; status: string; updatedAt: Date };

const MAX_GRI_AGE_MS = 3 * 60 * 60 * 1000;

// Launch price of one Texel credit (1 USD at listed rates), from texel.run/docs on 13 Dec 2026.
// The API does not return it; recheck when the launch discount ends.
const TEXEL_CREDIT_MICRO_USDG = 700_000n;

const TEXEL_ID: Record<GpuClass, string> = {
  h100: "h100-sxm",
  h200: "h200-sxm",
  b200: "b200",
  b300: "b300",
  a100: "a100-sxm",
  "4090": "rtx-4090",
};
const TENSORGRID_GPU: Record<GpuClass, string[]> = {
  h100: ["H100"],
  h200: ["H200"],
  b200: ["B200"],
  b300: ["B300"],
  a100: ["A100_80G"],
  "4090": ["RTX4090"],
};
// GRI prices the SXM variants of these; an offer must say it is SXM to be comparable.
const NEEDS_SXM: GpuClass[] = ["h100", "h200", "a100"];

export function isGpuClass(value: string): value is GpuClass {
  return Object.hasOwn(TEXEL_ID, value);
}

export function toMicro(value: unknown): bigint {
  const match = /^(\d+)(?:\.(\d{1,6}))?$/.exec(String(value));
  if (!match) throw new Error(`not a price: ${String(value)}`);
  return (
    BigInt(match[1]!) * 1_000_000n + BigInt((match[2] ?? "").padEnd(6, "0"))
  );
}

export function texelOffers(payload: any, gpu: GpuClass): Offer[] {
  const id = TEXEL_ID[gpu];
  if (!payload.open.includes(id)) return [];
  const listed = payload.data.find((entry: any) => entry.id === id);
  if (!listed) throw new Error(`texel lists ${id} as open but gives no rate`);
  const paid =
    (toMicro(listed.rateCreditsPerHour) * TEXEL_CREDIT_MICRO_USDG + 500_000n) /
    1_000_000n;
  return [{ vendor: "texel", microUsdPerHour: paid }];
}

export function tensorgridOffers(payload: any, gpu: GpuClass): Offer[] {
  return payload.offers
    .filter(
      (offer: any) =>
        offer.rentable === true &&
        // Whether the rate of a multi-GPU offer is per GPU is unverified.
        offer.num_gpus === 1 &&
        TENSORGRID_GPU[gpu].includes(offer.gpu) &&
        (!NEEDS_SXM.includes(gpu) || /sxm/i.test(offer.instance_type)),
    )
    .map(
      (offer: any): Offer => ({
        vendor: "tensorgrid",
        microUsdPerHour: toMicro(offer.our_usdc_per_hour),
      }),
    );
}

export function quote(
  gri: Gri,
  offers: Offer[],
  ceilingBps: bigint,
  hours: bigint,
  now: Date,
) {
  const fresh =
    gri.status === "LIVE" &&
    now.getTime() - gri.updatedAt.getTime() <= MAX_GRI_AGE_MS;
  return {
    mayBuy: fresh,
    reason: fresh ? null : "GRI is stale",
    offers: offers
      .map((offer) => ({
        ...offer,
        totalMicroUsd: offer.microUsdPerHour * hours,
        ratioBps:
          (offer.microUsdPerHour * 10_000n + gri.valueMicroUsd / 2n) /
          gri.valueMicroUsd,
        withinCeiling:
          offer.microUsdPerHour * 10_000n <= gri.valueMicroUsd * ceilingBps,
      }))
      .sort((a, b) => (a.microUsdPerHour < b.microUsdPerHour ? -1 : 1)),
  };
}
