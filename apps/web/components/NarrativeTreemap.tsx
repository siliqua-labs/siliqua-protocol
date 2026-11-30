import type { CSSProperties } from "react";
import type { Narrative } from "../lib/api/types";
import { formatBpsPercent, formatInt } from "../lib/format";
import { narrativeNames } from "../lib/narrativeNames";
import { narrativeStyle } from "./charts";
import { NarrativeIcon } from "./NarrativeArt";
import styles from "./NarrativeBoard.module.css";
import { NarrativeScene } from "./NarrativeScene";

export function NarrativeTreemap({ bps }: { bps: Record<Narrative, number> }) {
  const names = narrativeNames(bps);
  const share = (name: Narrative) => bps[name] ?? 0;
  const order = [...names].sort((a, b) => share(b) - share(a));
  const rows = [order.slice(0, 2), order.slice(2)].filter((r) => r.length > 0);
  const sum = (r: Narrative[]) => r.reduce((a, n) => a + share(n), 0);
  // OTHER is the remainder, so it takes no place in the ranking even when it is large.
  const ranked = order.filter((n) => n !== "OTHER");
  const rank = (name: Narrative) => {
    if (name === "OTHER") return "Rest";
    const place = ranked.indexOf(name);
    return place === 0 ? "Leading" : `#${place + 1}`;
  };

  return (
    <>
      <div
        className={styles.map}
        role="img"
        aria-label={names.map((n) => `${n} ${share(n)} bps`).join(", ")}
      >
        {rows.map((row, r) => (
          <div
            // The row keeps its identity across days so that tiles resize instead of remounting.
            key={r === 0 ? "top" : "rest"}
            className={styles.row}
            style={{ minHeight: Math.max(180, sum(row) * 0.046) }}
          >
            {row.map((name) => {
              const colour = narrativeStyle(names, name);
              return (
                <div
                  key={name}
                  className={styles.tile}
                  style={
                    {
                      flex: `${share(name)} 1 0`,
                      "--i": order.indexOf(name),
                    } as CSSProperties
                  }
                >
                  {/* The tile keeps still under the pointer; only its face lifts. */}
                  <div
                    className={styles.face}
                    style={
                      {
                        backgroundColor: colour.bg,
                        color: colour.text,
                        "--tile": colour.bg,
                      } as CSSProperties
                    }
                  >
                    <span className={styles.drawing}>
                      <NarrativeScene name={name} />
                    </span>
                    {rank(name) === "Leading" ? (
                      <span className={styles.sheen} />
                    ) : null}
                    <span className={styles.head}>
                      <NarrativeIcon name={name} className={styles.badge} />
                      <span className={styles.rank}>{rank(name)}</span>
                    </span>
                    <span className={styles.foot}>
                      <b>{name}</b>
                      <strong>{formatBpsPercent(share(name))}</strong>
                      <small>{formatInt(share(name))} bps</small>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p className="label" style={{ marginTop: 14 }}>
        Total {formatInt(sum(names))} bps
      </p>
    </>
  );
}
