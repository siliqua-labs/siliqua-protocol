import type { CSSProperties } from "react";
import type { NarrativesResponse } from "../lib/api/types";
import { formatBpsPercent, formatInt } from "../lib/format";
import { platformShares } from "../lib/platformShare";
import styles from "./PlatformSummary.module.css";

export function PlatformSummary({
  counts,
}: {
  counts: NonNullable<NarrativesResponse["postCounts"]>;
}) {
  return (
    <div className={styles.summary}>
      <p className="label">
        Posts counted, {counts.days} days to {counts.endDate}
      </p>
      <ul>
        {platformShares(counts.platforms).map((p, i) => (
          <li key={p.platform} style={{ "--i": i } as CSSProperties}>
            <span className="label">{p.platform}</span>
            <b>{formatInt(p.posts)}</b>
            <small>{formatBpsPercent(p.shareBps)} of posts</small>
            <span className={styles.track}>
              <i style={{ width: `${p.shareBps / 100}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
