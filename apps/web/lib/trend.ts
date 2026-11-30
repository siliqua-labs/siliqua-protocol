import type { Narrative, NarrativeDay } from "./api/types";

/** One day of the stacked area: per narrative its share and the upper edge of its layer, in bps. */
export type StackedDay = { shares: number[]; tops: number[] };

/**
 * A day with nothing published repeats the day before it (or the first published day) so that
 * the area stays continuous. The caller has to mark such days as stale.
 */
export function stackDays(
  days: NarrativeDay[],
  names: Narrative[],
): StackedDay[] {
  let carried = days.find((d) => d.bps)?.bps;
  if (!carried) return [];
  return days.map((day) => {
    carried = day.bps ?? carried;
    const shares = names.map((name) => carried?.[name] ?? 0);
    let sum = 0;
    const tops = shares.map((share) => {
      sum += share;
      return sum;
    });
    return { shares, tops };
  });
}
