import type { Narrative } from "./api/types";

// Drawing units of the funnel: a narrow mouth on top, the full width at the bottom.
export const FLOW = { width: 1000, height: 110, mouth: 150 } as const;

/**
 * One ribbon per narrative, from its slice of the mouth down to its slice of the bar. `spine` is
 * the ribbon's centre line.
 */
export function flowRibbons(
  names: Narrative[],
  bps: Record<Narrative, number>,
): { name: Narrative; path: string; spine: string }[] {
  const total = names.reduce((sum, name) => sum + (bps[name] ?? 0), 0);
  if (total === 0) return [];
  const round = (v: number) => Math.round(v * 10) / 10;
  const top = (v: number) =>
    round((FLOW.width - FLOW.mouth) / 2 + (v / total) * FLOW.mouth);
  const bottom = (v: number) => round((v / total) * FLOW.width);
  const mid = FLOW.height / 2;
  let before = 0;
  return names.map((name) => {
    const [from, to] = [before, before + (bps[name] ?? 0)];
    before = to;
    const centre = (from + to) / 2;
    return {
      name,
      spine: `M${top(centre)} 0C${top(centre)} ${mid} ${bottom(centre)} ${mid} ${bottom(centre)} ${FLOW.height}`,
      path: `M${top(from)} 0C${top(from)} ${mid} ${bottom(from)} ${mid} ${bottom(from)} ${FLOW.height}H${bottom(to)}C${bottom(to)} ${mid} ${top(to)} ${mid} ${top(to)} 0Z`,
    };
  });
}
