import type { Narrative, SourceRow } from "../lib/api/types";
import { at } from "../lib/at";
import { formatUsd } from "../lib/format";

// The api decides which narratives exist. Colours go by position, OTHER is always the lightest.
const PALETTE: { bg: string; text: string }[] = [
  { bg: "#6D001A", text: "#FFFFFF" },
  { bg: "#111111", text: "#FFFFFF" },
  { bg: "#3A3A3A", text: "#FFFFFF" },
  { bg: "#5A5A5A", text: "#FFFFFF" },
  { bg: "#767676", text: "#FFFFFF" },
  { bg: "#9B3B52", text: "#FFFFFF" },
  { bg: "#C9A0AA", text: "#111111" },
];
const OTHER_STYLE = { bg: "#C8C8C8", text: "#111111" };

export function narrativeStyle(names: Narrative[], name: Narrative) {
  if (name === "OTHER") return OTHER_STYLE;
  return at(PALETTE, names.indexOf(name) % PALETTE.length);
}

export function SourceSpread({
  sources,
  medianMicroUsd,
}: {
  sources: SourceRow[];
  medianMicroUsd: string | null;
}) {
  if (sources.length === 0) {
    return <p className="label">No source prices for this hour.</p>;
  }
  const prices = sources.map((s) => Number(s.priceMicroUsd));
  const lo = Math.min(...prices) * 0.97;
  const hi = Math.max(...prices) * 1.03;
  const x = (p: number) => 30 + ((p - lo) / (hi - lo)) * 740;
  const med = medianMicroUsd === null ? null : Number(medianMicroUsd);
  return (
    <svg
      viewBox="0 0 800 110"
      width="100%"
      role="img"
      aria-label={`Source prices from ${formatUsd(String(Math.min(...prices)))} to ${formatUsd(String(Math.max(...prices)))}${
        med === null ? "" : `; median ${formatUsd(String(med))}`
      }`}
      style={{ fontFamily: "var(--font-mono), monospace" }}
    >
      <line x1={30} x2={770} y1={70} y2={70} stroke="#E8E8E8" />
      {med !== null && (
        <g>
          <line x1={x(med)} x2={x(med)} y1={20} y2={90} stroke="#6D001A" />
          <text x={x(med) + 6} y={28} fill="#6D001A" fontSize={11}>
            median {formatUsd(String(med))}
          </text>
        </g>
      )}
      {sources.map((s, j) => {
        const cy = 50 + (j % 3) * 14;
        const p = Number(s.priceMicroUsd);
        return (
          <g key={s.name}>
            <circle
              cx={x(p)}
              cy={cy}
              r={6}
              fill={s.included ? "#111111" : "none"}
              stroke={s.included ? "#111111" : "#A1500B"}
              strokeWidth={2}
            >
              <title>{`${s.name} ${formatUsd(s.priceMicroUsd)}${s.included ? "" : " excluded"}`}</title>
            </circle>
            {!s.included && (
              <text x={x(p) + 10} y={cy + 4} fill="#A1500B" fontSize={11}>
                excluded
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
