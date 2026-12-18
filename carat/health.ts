// Vendor failures and the automatic pause (brief, "Vendors and failover", rule 3): three failures
// from one vendor inside an hour pause it for an hour. A refusal by the user's own rules is not a
// vendor failure and is never recorded here.
import type { Store } from "./store.ts";

export type FailureKind = "not_ready" | "not_started";

const HOUR_MS = 3_600_000;
const FAILURES_TO_PAUSE = 3;

export function openHealth(store: Store) {
  // The pause runs from the newest failure, and only while three failures sit inside the hour
  // that ends with it.
  async function pausedUntil(vendor: string, now: number) {
    const recent = await store.run<{ at: string }>(
      "server",
      "SELECT at FROM vendor_failures WHERE vendor = $1 AND at > $2 ORDER BY at DESC LIMIT $3",
      [vendor, now - 2 * HOUR_MS, FAILURES_TO_PAUSE * 4],
    );
    const times = recent.map((row) => Number(row.at));
    const newest = times[0];
    if (newest === undefined || newest + HOUR_MS <= now) return null;
    const inWindow = times.filter((at) => at > newest - HOUR_MS).length;
    return inWindow >= FAILURES_TO_PAUSE ? newest + HOUR_MS : null;
  }

  return {
    pausedUntil,

    async record(vendor: string, kind: FailureKind, now = Date.now()) {
      await store.run(
        "server",
        "INSERT INTO vendor_failures (vendor, kind, at) VALUES ($1, $2, $3)",
        [vendor, kind, now],
      );
    },

    // What the status page shows for each vendor over the last day.
    async summary(vendors: string[], now = Date.now()) {
      const since = now - 24 * HOUR_MS;
      return Promise.all(
        vendors.map(async (vendor) => {
          const [fills] = await store.run<{ n: number }>(
            "server",
            "SELECT COUNT(*)::int AS n FROM jobs WHERE vendor = $1 AND started_at > $2 AND status IN ('running', 'done')",
            [vendor, since],
          );
          const [failures] = await store.run<{ n: number }>(
            "server",
            "SELECT COUNT(*)::int AS n FROM vendor_failures WHERE vendor = $1 AND at > $2",
            [vendor, since],
          );
          const until = await pausedUntil(vendor, now);
          return {
            vendor,
            fills: fills?.n ?? 0,
            failures: failures?.n ?? 0,
            pausedUntil: until,
          };
        }),
      );
    },
  };
}
