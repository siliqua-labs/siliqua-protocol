"use client";

import { type CSSProperties, useId, useRef, useState } from "react";
import type { Narrative } from "../lib/api/types";
import { formatBpsPercent, formatInt } from "../lib/format";
import { FLOW, flowRibbons } from "../lib/narrativeFlow";
import { narrativeNames } from "../lib/narrativeNames";
import { narrativeStyle } from "./charts";
import { FallingPosts } from "./NarrativeArt";
import { NarrativeScene } from "./NarrativeScene";
import styles from "./NarrativeShowcase.module.css";
import { usePlayOnView } from "./usePlayOnView";

export function NarrativeShowcase({ bps }: { bps: Record<Narrative, number> }) {
  const ref = useRef<HTMLDivElement>(null);
  const gradient = useId();
  const [active, setActive] = useState<Narrative | null>(null);
  usePlayOnView(ref);

  const names = narrativeNames(bps);
  const share = (name: Narrative) => bps[name] ?? 0;
  // Funnel, bar and cards share this order: largest first, and OTHER last whatever its size.
  // Colours still come from the api order, so a narrative keeps its colour when ranks change.
  const ranked = [...names].sort(
    (a, b) =>
      Number(a === "OTHER") - Number(b === "OTHER") || share(b) - share(a),
  );
  const style = (name: Narrative) => narrativeStyle(names, name);
  const ribbons = flowRibbons(ranked, bps);
  const focus = ribbons.find((r) => r.name === active);
  // Pointing at a segment, a ribbon or a card lights that narrative and dims the others.
  const link = (name: Narrative) => ({
    "data-active": active === name,
    "data-dim": active !== null && active !== name,
    onPointerEnter: () => setActive(name),
    onPointerLeave: () => setActive(null),
  });

  return (
    <div ref={ref} className={styles.showcase}>
      <div className={styles.flow} data-block>
        <FallingPosts />
        <p className="label">
          {focus
            ? `${focus.name} · ${formatBpsPercent(share(focus.name))}`
            : "One post, one narrative"}
        </p>
        <svg
          className={styles.ribbons}
          viewBox={`0 0 ${FLOW.width} ${FLOW.height}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {ribbons.map(({ name, path }, i) => (
            <g key={name}>
              <linearGradient
                id={`${gradient}${i}`}
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop
                  offset="0"
                  stopColor={style(name).bg}
                  stopOpacity="0.08"
                />
                <stop
                  offset="1"
                  stopColor={style(name).bg}
                  stopOpacity="0.45"
                />
              </linearGradient>
              <path d={path} fill={`url(#${gradient}${i})`} {...link(name)} />
            </g>
          ))}
          {focus ? <path className={styles.spine} d={focus.spine} /> : null}
        </svg>
        <div
          className={styles.bar}
          role="img"
          aria-label={`CMI shares: ${ranked.map((n) => `${n} ${share(n)} bps`).join(", ")}`}
        >
          {ranked.map((name, i) => (
            <span
              key={name}
              title={`${name} ${formatInt(share(name))} bps`}
              style={
                {
                  flex: `${share(name)} 1 0`,
                  background: style(name).bg,
                  color: style(name).text,
                  "--i": i,
                } as CSSProperties
              }
              {...link(name)}
            >
              <em>{formatBpsPercent(share(name))}</em>
            </span>
          ))}
        </div>
      </div>
      <ol className={styles.cards}>
        {ranked.map((name, i) => (
          <li
            key={name}
            data-block
            style={{ "--i": i, "--series": style(name).bg } as CSSProperties}
            {...link(name)}
          >
            {/* The item keeps still under the pointer; only the card inside it lifts. */}
            <div className={styles.card}>
              <span className="label">{name}</span>
              <div className={styles.body}>
                <div>
                  <b>{formatBpsPercent(share(name))}</b>
                  <small>{formatInt(share(name))} bps</small>
                </div>
                <span className={styles.art}>
                  <NarrativeScene name={name} />
                </span>
              </div>
              <span className={styles.rank}>
                {name === "OTHER" ? "Rest" : i === 0 ? "Leading" : `#${i + 1}`}
              </span>
              {/* The filled part of the track is the share of all attention. */}
              <span className={styles.track}>
                <i style={{ width: `${share(name) / 100}%` }} />
              </span>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
