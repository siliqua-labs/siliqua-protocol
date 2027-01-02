// M1 prototype: quote only, public data, no keys and no payment.
// Money is bigint micro-USD per GPU-hour.

export type GpuClass = "h100" | "h200" | "b200" | "b300" | "a100" | "4090";
export type Vendor = "texel" | "tensorgrid";
export type Offer = {
  vendor: Vendor;
  microUsdPerHour: bigint;
  // Set only when the machine cannot be rented as long as asked.
  maxMinutes?: number;
};
export type Gri = { valueMicroUsd: bigint; status: string; updatedAt: Date };

const MAX_GRI_AGE_MS = 3 * 60 * 60 * 1000;

// Price of one Texel credit (1 USD at listed rates), from texel.run/docs on 2 Jan 2027, when its
// 402 answers also asked the full listed rate. It was 0.70 USDG during the launch.
// The API does not return it; recheck if Texel changes its prices.
export const TEXEL_CREDIT_MICRO_USDG = 1_000_000n;

export const TEXEL_ID: Record<GpuClass, string> = {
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
    BigInt(match[1] as string) * 1_000_000n +
    BigInt((match[2] ?? "").padEnd(6, "0"))
  );
}

type TexelGpus = {
  open: string[];
  data: { id: string; rateCreditsPerHour: number | string }[];
};
type TensorgridOffers = {
  offers: {
    rentable: boolean;
    num_gpus: number;
    gpu: string;
    instance_type: string;
    our_usdc_per_hour: number | string;
    max_minutes_now?: number;
  }[];
};

export function texelOffers(payload: TexelGpus, gpu: GpuClass): Offer[] {
  const id = TEXEL_ID[gpu];
  if (!payload.open.includes(id)) return [];
  const listed = payload.data.find((entry) => entry.id === id);
  if (!listed) throw new Error(`texel lists ${id} as open but gives no rate`);
  const paid =
    (toMicro(listed.rateCreditsPerHour) * TEXEL_CREDIT_MICRO_USDG + 500_000n) /
    1_000_000n;
  return [{ vendor: "texel", microUsdPerHour: paid }];
}

// The offers that are the same machine as the GRI class.
export const tensorgridMatches = <T extends TensorgridOffers["offers"][number]>(
  offers: T[],
  gpu: GpuClass,
): T[] =>
  offers.filter(
    (offer) =>
      offer.rentable === true &&
      // Whether the rate of a multi-GPU offer is per GPU is unverified.
      offer.num_gpus === 1 &&
      TENSORGRID_GPU[gpu].includes(offer.gpu) &&
      (!NEEDS_SXM.includes(gpu) || /sxm/i.test(offer.instance_type)),
  );

export function tensorgridOffers(
  payload: TensorgridOffers,
  gpu: GpuClass,
  minutes = 60,
): Offer[] {
  const found = tensorgridMatches(payload.offers, gpu).map((offer) => ({
    price: toMicro(offer.our_usdc_per_hour),
    max: offer.max_minutes_now ?? 0,
  }));
  // Rent takes only the vendor and buys its cheapest machine that lasts long enough.
  const fitting = found.filter((o) => o.max >= minutes);
  const [best] = (fitting.length > 0 ? fitting : found).sort((a, b) =>
    a.price < b.price ? -1 : 1,
  );
  if (!best) return [];
  return [
    {
      vendor: "tensorgrid",
      microUsdPerHour: best.price,
      ...(best.max < minutes && { maxMinutes: best.max }),
    },
  ];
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
