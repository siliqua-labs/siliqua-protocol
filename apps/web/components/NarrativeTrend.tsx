"use client";

import { type CSSProperties, type PointerEvent, useRef, useState } from "react";
import type { Narrative, NarrativeDay } from "../lib/api/types";
import { at } from "../lib/at";
import { formatBpsPercent, formatInt } from "../lib/format";
import { narrativeNames } from "../lib/narrativeNames";
import { stackDays } from "../lib/trend";
import { narrativeStyle } from "./charts";
import { NarrativeIcon } from "./NarrativeArt";
import styles from "./NarrativeTrend.module.css";
import { usePlayOnView } from "./usePlayOnView";

// A thinner layer has no room for a label on the chart; the list beside it carries the value.
const LABEL_MIN_BPS = 800;

export function NarrativeTrend({ days }: { days: NarrativeDay[] }) {
  const ref = useRef<HTMLDivElement>(null);
  // Opens on the newest day.
  const [index, setIndex] = useState(days.length - 1);
  const [active, setActive] = useState<Narrative | null>(null);
  usePlayOnView(ref, 0.25);

  const names = narrativeNames(days.find((d) => d.bps)?.bps ?? {});
  const stacked = stackDays(days, names);
  // The x axis divides by days - 1, so a single day cannot draw an area.
  if (days.length < 2 || stacked.length === 0)
    return <p className="label">A trend needs at least two published days.</p>;

  const last = days.length - 1;
  const x = (i: number) => (i / last) * 100;
  const y = (bps: number) => 100 - bps / 100;
  const day = at(days, index);
  const picked = at(stacked, index);
  const ticks =
    days.length <= 7 ? days.map((_, i) => i) : [0, Math.round(last / 2), last];

  const scrub = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const share = (event.clientX - box.left) / box.width;
    setIndex(Math.min(last, Math.max(0, Math.round(share * last))));
  };
  // Pointing at a row of the list lights its layer. The chart itself only moves the cursor.
  const dim = (name: Narrative) => active !== null && active !== name;

  return (
    <div ref={ref}>
      <div className={styles.trend} data-block>
        <div className={styles.chart}>
          <div className={styles.frame}>
            <div className={styles.scale} aria-hidden="true">
              {[100, 75, 50, 25, 0].map((percent) => (
                <span key={percent} style={{ top: `${100 - percent}%` }}>
                  {percent}%
                </span>
              ))}
            </div>
            <div
              className={styles.plot}
              onPointerMove={scrub}
              onPointerDown={scrub}
            >
              <svg
                className={styles.area}
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                role="img"
                aria-label={`Stacked area of CMI shares over ${days.length} days. Dashed lines mark days with no published value.`}
              >
                {names.map((name, j) => {
                  const upper = stacked.map(
                    (d, i) => `${x(i)},${y(at(d.tops, j))}`,
                  );
                  const lower = stacked
                    .map(
                      (d, i) => `${x(i)},${y(at(d.tops, j) - at(d.shares, j))}`,
                    )
                    .reverse();
                  return (
                    <polygon
                      key={name}
                      points={[...upper, ...lower].join(" ")}
                      fill={narrativeStyle(names, name).bg}
                      data-dim={dim(name)}
                    />
                  );
                })}
                {[25, 50, 75].map((line) => (
                  <path
                    key={line}
                    className={styles.grid}
                    d={`M0 ${line}H100`}
                  />
                ))}
                {days.map((d, i) =>
                  d.stale ? (
                    <path
                      key={d.date}
                      className={styles.stale}
                      d={`M${x(i)} 0V100`}
                    />
                  ) : null,
                )}
              </svg>
              <div
                className={styles.cursor}
                style={{ left: `${x(index)}%` }}
                aria-hidden="true"
              >
                {picked.tops.slice(0, -1).map((top, j) => (
                  <i key={at(names, j)} style={{ top: `${y(top)}%` }} />
                ))}
              </div>
              {day.bps
                ? names.map((name, j) =>
                    at(picked.shares, j) < LABEL_MIN_BPS ? null : (
                      <span
                        key={name}
                        className={styles.pill}
                        data-side={x(index) > 50 ? "left" : "right"}
                        style={{
                          left: `${x(index)}%`,
                          top: `${y(at(picked.tops, j) - at(picked.shares, j) / 2)}%`,
                        }}
                        data-dim={dim(name)}
                      >
                        <NarrativeIcon name={name} className={styles.icon} />
                        {formatBpsPercent(at(picked.shares, j))}
                      </span>
                    ),
                  )
                : null}
            </div>
          </div>
          <div className={styles.dates} aria-hidden="true">
            {ticks.map((i) => (
              <span
                key={i}
                data-on={i === index}
                style={{ left: `${x(i)}%`, translate: `${-x(i)}% 0` }}
              >
                {at(days, i).date.slice(5)}
              </span>
            ))}
          </div>
          {/* Keyboard and touch way to move the cursor. */}
          <input
            className={styles.range}
            type="range"
            min={0}
            max={last}
            value={index}
            onChange={(event) => setIndex(Number(event.target.value))}
            aria-label="Day shown in the trend"
            aria-valuetext={day.date}
          />
        </div>

        <div className={styles.readout}>
          <p className="label">Date (UTC)</p>
          <output>{day.date}</output>
          {day.bps ? null : (
            <p className={styles.missing}>▲ stale, not published</p>
          )}
          {/* Top layer first, so the list reads in the order of the chart. */}
          <ul>
            {names
              .map((name, j) => ({ name, share: at(picked.shares, j) }))
              .reverse()
              .map(({ name, share }, i) => (
                <li
                  key={name}
                  style={
                    {
                      "--i": i,
                      "--series": narrativeStyle(names, name).bg,
                      "--on-series": narrativeStyle(names, name).text,
                    } as CSSProperties
                  }
                  data-dim={dim(name)}
                  onPointerEnter={() => setActive(name)}
                  onPointerLeave={() => setActive(null)}
                >
                  <NarrativeIcon name={name} className={styles.swatch} />
                  <span>
                    <b>{name}</b>
                    <small>
                      {day.bps ? `${formatInt(share)} bps` : "no value"}
                    </small>
                  </span>
                  <strong>{day.bps ? formatBpsPercent(share) : "n/a"}</strong>
                </li>
              ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
