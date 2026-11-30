// The vertical span of a trend line is at least this share of its middle value. Stretching every
// line to full height made a move of one percent look like a crash.
const MIN_SPAN = 0.1;
// Room above and below the line, in percent of the height.
const EDGE = 8;

export type Spark = {
  // Position of each value in percent of the drawing, y growing downwards.
  points: { x: number; y: number }[];
  // Lowest and highest of the plotted values, as received.
  low: string;
  high: string;
};

/** Null when there are fewer than two values, which cannot make a line. */
export function sparkline(values: string[]): Spark | null {
  const [first] = values;
  if (first === undefined || values.length < 2) return null;
  let low = first;
  let high = first;
  for (const value of values) {
    if (BigInt(value) < BigInt(low)) low = value;
    if (BigInt(value) > BigInt(high)) high = value;
  }
  // Numbers from here on place pixels only; the shown prices stay strings.
  const middle = (Number(low) + Number(high)) / 2;
  const span =
    Math.max(Number(high) - Number(low), Math.abs(middle) * MIN_SPAN) || 1;
  const points = values.map((value, i) => ({
    x: (i / (values.length - 1)) * 100,
    y: 50 - ((Number(value) - middle) / span) * (100 - 2 * EDGE),
  }));
  return { points, low, high };
}
