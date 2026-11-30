"use client";

import { type CSSProperties, useRef } from "react";
import type { Narrative } from "../lib/api/types";
import { narrativeStyle } from "./charts";
import { narrativeIconPath } from "./NarrativeArt";
import styles from "./NarrativeBoard.module.css";
import { usePlayOnView } from "./usePlayOnView";

const POSTS = [62, 138, 214] as const;
const STEP = 0.8;

const timing = (delay: number, loop = 0) =>
  ({ "--d": `${delay}s`, "--l": `${loop}s` }) as CSSProperties;

/**
 * Posts are read one at a time and each goes to a single narrative. A schematic: the order the
 * narratives light up in says nothing about their shares.
 */
export function AttentionArt({ names }: { names: Narrative[] }) {
  const ref = useRef<HTMLDivElement>(null);
  usePlayOnView(ref);

  const nodeY = (i: number) => 28 + (i * 264) / Math.max(names.length - 1, 1);

  return (
    <div ref={ref} className={styles.art}>
      <svg
        data-block
        viewBox="0 0 380 320"
        aria-hidden="true"
        style={{ "--cycle": `${names.length * STEP}s` } as CSSProperties}
      >
        {POSTS.map((y, i) => {
          const wire = `M52 ${y + 17}C88 ${y + 17} 84 160 114 160`;
          return (
            <g key={y}>
              <path
                className={styles.wire}
                style={timing(0.4 + i * 0.1)}
                pathLength={1}
                d={wire}
              />
              <path
                className={styles.inbound}
                style={timing(0, 1.2 + i * STEP)}
                pathLength={1}
                d={wire}
              />
              <g className={styles.pop} style={timing(i * 0.12)}>
                <g className={styles.bob} style={timing(0, i * -1.3)}>
                  <rect
                    className={styles.sheet}
                    x="6"
                    y={y}
                    width="46"
                    height="34"
                    rx="6"
                  />
                  <circle className={styles.author} cx="17" cy={y + 11} r="4" />
                  <path
                    className={styles.text}
                    d={`M27 ${y + 11}h17M14 ${y + 24}h30`}
                  />
                </g>
              </g>
            </g>
          );
        })}

        {names.map((name, i) => {
          const y = nodeY(i);
          const wire = `M206 160C262 160 266 ${y} 321 ${y}`;
          const colour = narrativeStyle(names, name);
          const turn = timing(0.8 + i * 0.1, 1.8 + i * STEP);
          return (
            <g key={name}>
              <path
                className={styles.wire}
                style={turn}
                pathLength={1}
                d={wire}
              />
              <path
                className={styles.outbound}
                style={turn}
                pathLength={1}
                d={wire}
              />
              <circle
                className={styles.halo}
                style={turn}
                cx="340"
                cy={y}
                r="19"
              />
              <g className={styles.pop} style={turn}>
                <circle cx="340" cy={y} r="19" fill={colour.bg} />
                <path
                  className={styles.glyph}
                  stroke={colour.text}
                  transform={`translate(329.8 ${y - 10.2}) scale(.85)`}
                  d={narrativeIconPath(name)}
                />
              </g>
            </g>
          );
        })}

        <g className={styles.pop} style={timing(0.3)}>
          <circle className={styles.orbit} cx="160" cy="160" r="46" />
          <circle className={styles.lens} cx="160" cy="160" r="34" />
          <path
            className={styles.eye}
            d="M138 160C148 142 172 142 182 160C172 178 148 178 138 160Z"
          />
          <circle className={styles.pupil} cx="160" cy="160" r="7" />
        </g>
      </svg>
    </div>
  );
}
