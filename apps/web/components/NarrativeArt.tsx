import type { CSSProperties } from "react";
import type { Narrative } from "../lib/api/types";
import styles from "./NarrativeShowcase.module.css";

// x, y and tilt of the post cards above the funnel. Decorative: not a count of real posts.
const POSTS = [
  [8, 26, -8],
  [48, 6, 5],
  [90, 32, -3],
  [132, 12, 7],
  [174, 30, -6],
  [216, 4, 3],
  [258, 24, 8],
] as const;

export function FallingPosts() {
  return (
    <svg className={styles.posts} viewBox="0 0 300 62" aria-hidden="true">
      {POSTS.map(([x, y, tilt], i) => (
        <g
          key={x}
          className={styles.post}
          style={{ "--d": `${i * 0.08}s` } as CSSProperties}
        >
          <g transform={`translate(${x} ${y}) rotate(${tilt} 17 12)`}>
            <rect className={styles.postCard} width="34" height="24" rx="4" />
            <circle className={styles.postDot} cx="8" cy="8" r="3" />
            <path className={styles.postLine} d="M15 8h12M6 16h22" />
          </g>
        </g>
      ))}
    </svg>
  );
}

// 24x24 line drawings. A narrative the api adds later gets the generic one.
const ICONS: Record<string, string> = {
  AI_AGENTS:
    "M5 9h14v10H5zM12 9V5M12 5h.01M9 13h.01M15 13h.01M9 16h6M2 12v4M22 12v4",
  AI_INFERENCE:
    "M3 5a2 2 0 104 0 2 2 0 10-4 0M3 19a2 2 0 104 0 2 2 0 10-4 0M16 12a2.5 2.5 0 105 0 2.5 2.5 0 10-5 0M6.7 6.1l9.6 4.8M6.7 17.9l9.6-4.8",
  DATACENTER_POWER: "M13 2L4 14h7l-1 8 9-12h-7z",
  DEPIN_COMPUTE:
    "M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12L4 7.5M12 12v9",
  GPU_SUPPLY:
    "M6 6h12v12H6zM10 10h4v4h-4zM9 6V2M15 6V2M9 22v-4M15 22v-4M6 9H2M6 15H2M22 9h-4M22 15h-4",
  OTHER: "M5 12h.01M12 12h.01M19 12h.01",
};
const GENERIC = "M12 4a8 8 0 100 16 8 8 0 000-16zM12 12h.01";

export function narrativeIconPath(name: Narrative): string {
  return ICONS[name] ?? GENERIC;
}

export function NarrativeIcon({
  name,
  className,
}: {
  name: Narrative;
  className: string | undefined;
}) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path d={narrativeIconPath(name)} />
    </svg>
  );
}
