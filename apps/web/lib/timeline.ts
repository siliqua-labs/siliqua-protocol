/** Share of the way from `from` to `to` that `now` has covered, 0 to 1. */
export function elapsedShare(from: number, to: number, now: number): number {
  if (now >= to) return 1;
  return now <= from ? 0 : (now - from) / (to - from);
}

/** Time to go in its two largest units, rounded down. */
export function timeLeft(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor(minutes / 60) % 24;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes % 60}m`;
  return minutes > 0 ? `${minutes}m` : "under 1m";
}
