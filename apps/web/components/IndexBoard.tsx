"use client";

import Link from "next/link";
import {
  type CSSProperties,
  type PointerEvent,
  useId,
  useRef,
  useState,
} from "react";
import type { IndexSnapshot } from "../lib/api/types";
import { at } from "../lib/at";
import { changeTone, formatChange, formatUsd, formatUtc } from "../lib/format";
import { sparkline } from "../lib/spark";
import styles from "./IndexBoard.module.css";
import { StatusChip } from "./StatusChip";
import { usePlayOnView } from "./usePlayOnView";

// The api samples the trend every 12 hours, counted back from the latest point.
const TREND_STEP_HOURS = 12;

export function IndexBoard({
  indexes,
  showWeek,
}: {
  indexes: IndexSnapshot[];
  showWeek: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  usePlayOnView(ref);
  // ISO timestamps of one format sort as text.
  const newest = indexes
    .map((i) => i.updatedAt)
    .filter((time) => time !== null)
    .sort()
    .at(-1);

  return (
    <div ref={ref} className={styles.board} data-week={showWeek}>
      <p className="label">
        GPU Rent Index, all classes · latest value {formatUtc(newest ?? null)}
      </p>
      {/* Column titles for sighted readers; every cell carries its own label too. */}
      <div className={styles.head} aria-hidden="true">
        <span>Index</span>
        <span>Value (USD/hr)</span>
        <span>24h</span>
        {showWeek ? <span>7d</span> : null}
        <span>Trend, up to 7d</span>
        <span>Valid sources</span>
        <span>Status</span>
      </div>
      <ol aria-label="GPU Rent Index, all classes">
        {indexes.map((index, i) => (
          <Row
            key={index.indexId}
            index={index}
            order={i}
            newest={newest}
            showWeek={showWeek}
          />
        ))}
      </ol>
    </div>
  );
}

function Row({
  index,
  order,
  newest,
  showWeek,
}: {
  index: IndexSnapshot;
  order: number;
  newest: string | undefined;
  showWeek: boolean;
}) {
  const chart = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const gradient = useId();
  const spark = sparkline(index.trend7d);
  const live = index.status === "LIVE";

  // The row link covers the chart, so the pointer is followed from the row itself.
  const follow = (event: PointerEvent<HTMLLIElement>) => {
    const box = chart.current?.getBoundingClientRect();
    if (!box || !spark) return;
    const inside =
      event.clientX >= box.left &&
      event.clientX <= box.right &&
      event.clientY >= box.top &&
      event.clientY <= box.bottom;
    const share = (event.clientX - box.left) / box.width;
    setHover(inside ? Math.round(share * (spark.points.length - 1)) : null);
  };

  let note: string | null = null;
  if (index.updatedAt === null) note = "No value published yet";
  else if (!live) note = `No new value since ${formatUtc(index.updatedAt)}`;
  else if (index.updatedAt !== newest)
    note = `Updated ${formatUtc(index.updatedAt)}`;

  const change = (label: string, bps: number | null) => (
    <div className={styles.change}>
      <span className={styles.cellLabel}>{label}</span>
      <span className={changeTone(bps)}>{formatChange(bps)}</span>
    </div>
  );

  const point = spark ? spark.points[hover ?? spark.points.length - 1] : null;
  const hoursBack =
    spark && hover !== null
      ? (spark.points.length - 1 - hover) * TREND_STEP_HOURS
      : 0;

  return (
    <li
      data-block
      data-state={index.status}
      style={{ "--i": order } as CSSProperties}
      onPointerMove={follow}
      onPointerLeave={() => setHover(null)}
    >
      {/* The item keeps still under the pointer; only the row inside it lifts. */}
      <div className={styles.row}>
        <div className={styles.name}>
          <GpuArt />
          <span>
            <Link className={styles.link} href={`/gpu/${index.slug}`}>
              {index.indexId}
            </Link>
            <small>{index.gpuClass}</small>
          </span>
        </div>

        <div className={styles.value}>
          <span className={styles.cellLabel}>Value (USD/hr)</span>
          <b>{formatUsd(index.valueMicroUsd)}</b>
          <small>
            {!live && index.valueMicroUsd ? "last value" : "per GPU-hour"}
          </small>
        </div>

        {change("24h", index.change24hBps)}
        {showWeek ? change("7d", index.change7dBps) : null}

        <div className={styles.trend}>
          <span className={styles.cellLabel}>Trend, up to 7d</span>
          {spark && point ? (
            <>
              <div ref={chart} className={styles.chart}>
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  role="img"
                  aria-label={`Trend from ${formatUsd(at(index.trend7d, 0))} to ${formatUsd(at(index.trend7d, index.trend7d.length - 1))} USD`}
                >
                  <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="0"
                      stopColor="currentColor"
                      stopOpacity="0.22"
                    />
                    <stop offset="1" stopColor="currentColor" stopOpacity="0" />
                  </linearGradient>
                  <path
                    d={`M0 100L${spark.points.map((p) => `${p.x} ${p.y}`).join("L")}L100 100Z`}
                    fill={`url(#${gradient})`}
                  />
                  <path
                    className={styles.line}
                    d={`M${spark.points.map((p) => `${p.x} ${p.y}`).join("L")}`}
                  />
                </svg>
                <i
                  className={styles.dot}
                  style={{ left: `${point.x}%`, top: `${point.y}%` }}
                />
                {hover !== null ? (
                  <span
                    className={styles.bubble}
                    style={{ left: `${point.x}%`, translate: `-${point.x}% 0` }}
                  >
                    {formatUsd(at(index.trend7d, hover))}
                    {hoursBack === 0 ? " · latest" : ` · ${hoursBack}h earlier`}
                  </span>
                ) : null}
              </div>
              <small>
                {formatUsd(spark.low)} to {formatUsd(spark.high)}
              </small>
            </>
          ) : (
            <small>Not enough history</small>
          )}
        </div>

        <div className={styles.sources}>
          <span className={styles.cellLabel}>Valid sources</span>
          {/* One cell per source; the mark shows the minimum needed to publish. */}
          <span className={styles.cells} aria-hidden="true">
            {Array.from(
              {
                length: Math.max(index.validSources, index.minValidSources),
              },
              (_, i) => i + 1,
            ).map((n) => (
              <i
                key={n}
                data-filled={n <= index.validSources}
                data-min={n === index.minValidSources}
                style={{ "--c": n } as CSSProperties}
              />
            ))}
          </span>
          <small>
            {index.validSources} valid · min {index.minValidSources}
          </small>
        </div>

        <div className={styles.status}>
          <span className={styles.cellLabel}>Status</span>
          <span className={styles.chip}>
            <StatusChip status={index.status} />
          </span>
          {note ? <small>{note}</small> : null}
        </div>

        <span className={styles.arrow} aria-hidden="true">
          →
        </span>
      </div>
    </li>
  );
}

// A graphics card whose fans turn while its index is live.
function GpuArt() {
  return (
    <svg className={styles.gpu} viewBox="0 0 56 40" aria-hidden="true">
      <rect x="3" y="6" width="50" height="26" rx="5" />
      <path d="M9 32v5M14 32v5M19 32v5M24 32v5M3 3v34" />
      {[17, 39].map((x) => (
        <g key={x}>
          <circle cx={x} cy="19" r="9" />
          <g className={styles.fan}>
            {/* The unseen circle keeps the turning centre on the hub. */}
            <circle cx={x} cy="19" r="7" stroke="none" />
            <path
              d={`M${x} 19q1-5 5-5M${x} 19q5 1 5 5M${x} 19q-1 5-5 5M${x} 19q-5-1-5-5`}
            />
          </g>
          <circle className={styles.hub} cx={x} cy="19" r="1.8" />
        </g>
      ))}
    </svg>
  );
}
