// Chart coordinates only: values are scaled for drawing, never shown as money.
export function sparklinePoints(
  values: string[],
  width: number,
  height: number,
): string {
  if (values.length < 2) return "";
  const numbers = values.map(Number);
  const min = Math.min(...numbers);
  const max = Math.max(...numbers);
  const span = max - min;
  const pad = 2;
  return numbers
    .map((value, i) => {
      const x = (i / (numbers.length - 1)) * width;
      const y =
        span === 0
          ? height / 2
          : pad + (1 - (value - min) / span) * (height - 2 * pad);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}
