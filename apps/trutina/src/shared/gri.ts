// All money is micro-USD bigint. No floats anywhere in this file: the badge, popup and alerts
// import these rules so they cannot disagree.

export const STALE_AFTER_MS = 3 * 60 * 60 * 1000;
export const NEUTRAL_BAND_BPS = 200n;

export interface IndexValue {
  slug: string;
  valueMicroUsd: string;
  updatedAt: string;
  status: string;
  validSources: number;
  change24hBps: number;
  trend7d: string[];
}

export type Band = "above" | "neutral" | "below";

const USD_TEXT = /^\$?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,6}))?$/;

export function parseUsdToMicro(text: string): bigint | null {
  const match = USD_TEXT.exec(text.trim());
  if (match === null) return null;
  const whole = (match[1] ?? "").replaceAll(",", "");
  const fraction = (match[2] ?? "").padEnd(6, "0");
  return BigInt(whole) * 1_000_000n + BigInt(fraction);
}

function divideHalfAwayFromZero(
  numerator: bigint,
  denominator: bigint,
): bigint {
  const negative = numerator < 0n !== denominator < 0n;
  const n = numerator < 0n ? -numerator : numerator;
  const d = denominator < 0n ? -denominator : denominator;
  const quotient = (2n * n + d) / (2n * d);
  return negative ? -quotient : quotient;
}

export function perGpuHour(totalMicroUsd: bigint, gpuCount: number): bigint {
  if (!Number.isInteger(gpuCount) || gpuCount < 1) {
    throw new Error(`gpu count must be a positive integer, got ${gpuCount}`);
  }
  return divideHalfAwayFromZero(totalMicroUsd, BigInt(gpuCount));
}

export function diffBps(priceMicroUsd: bigint, griMicroUsd: bigint): bigint {
  if (griMicroUsd <= 0n) throw new Error("GRI value must be positive");
  return divideHalfAwayFromZero(
    (priceMicroUsd - griMicroUsd) * 10_000n,
    griMicroUsd,
  );
}

export function bandOf(bps: bigint): Band {
  if (bps > NEUTRAL_BAND_BPS) return "above";
  if (bps < -NEUTRAL_BAND_BPS) return "below";
  return "neutral";
}

export function formatPercent(bps: bigint): string {
  const whole = divideHalfAwayFromZero(bps, 100n);
  if (whole > 0n) return `+${whole}%`;
  if (whole < 0n) return `\u2212${-whole}%`;
  return "0%";
}

export function formatUsd(microUsd: bigint): string {
  const cents = divideHalfAwayFromZero(microUsd, 10_000n);
  const whole = cents / 100n;
  const fraction = (cents % 100n).toString().padStart(2, "0");
  return `$${whole}.${fraction}`;
}

export function isStale(index: IndexValue, nowMs: number): boolean {
  if (index.status !== "LIVE") return true;
  const updated = Date.parse(index.updatedAt);
  if (Number.isNaN(updated)) return true;
  return nowMs - updated > STALE_AFTER_MS;
}
