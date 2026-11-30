/** Each platform's part of all counted posts in bps, rounded down. */
export function platformShares<T extends { posts: number }>(
  platforms: T[],
): (T & { shareBps: number })[] {
  const total = platforms.reduce((sum, p) => sum + p.posts, 0);
  return platforms.map((p) => ({
    ...p,
    shareBps: total === 0 ? 0 : Math.floor((p.posts * 10_000) / total),
  }));
}
