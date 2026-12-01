import type { NarrativeDay } from "./api/types";
import { narrativeNames } from "./narrativeNames.ts";

export type NarrativeReadout = {
  date: string;
  // Every share of the day, in the order of the ring.
  shares: { name: string; bps: number }[];
};

/** The newest published day, or null while no day has been published. */
export function latestReadout(days: NarrativeDay[]): NarrativeReadout | null {
  let latest: NarrativeReadout | null = null;
  for (const { date, bps } of days) {
    if (!bps || (latest && date < latest.date)) continue;
    latest = {
      date,
      shares: narrativeNames(bps).map((name) => ({
        name,
        bps: bps[name] ?? 0,
      })),
    };
  }
  return latest;
}

/** The largest named narratives. OTHER is the rest, so it never leads. */
export function leading({ shares }: NarrativeReadout, count: number) {
  return shares
    .filter((s) => s.name !== "OTHER")
    .sort((a, b) => b.bps - a.bps)
    .slice(0, count);
}
