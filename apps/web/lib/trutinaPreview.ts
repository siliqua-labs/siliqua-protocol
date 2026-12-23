// The illustration on /trutina uses the extension's rules: a price is this many basis points
// from GRI, grey inside the neutral band. Integers only; rounding is half away from zero.
const NEUTRAL_BAND_BPS = 200n;

export type PreviewTone = "above" | "neutral" | "below";

export function priceFromOffset(
  griMicroUsd: bigint,
  offsetBps: bigint,
): bigint {
  const scaled = griMicroUsd * (10_000n + offsetBps);
  return (scaled + 5_000n) / 10_000n;
}

export function diffBps(priceMicroUsd: bigint, griMicroUsd: bigint): bigint {
  const numerator = (priceMicroUsd - griMicroUsd) * 10_000n;
  const half = griMicroUsd / 2n;
  return numerator >= 0n
    ? (numerator + half) / griMicroUsd
    : -((-numerator + half) / griMicroUsd);
}

export function toneOf(bps: bigint): PreviewTone {
  if (bps > NEUTRAL_BAND_BPS) return "above";
  if (bps < -NEUTRAL_BAND_BPS) return "below";
  return "neutral";
}

// Whole percent, with the true minus sign the extension uses.
export function percentLabel(bps: bigint): string {
  const abs = bps < 0n ? -bps : bps;
  const whole = (abs + 50n) / 100n;
  if (whole === 0n) return "0%";
  return `${bps < 0n ? "\u2212" : "+"}${whole}%`;
}
