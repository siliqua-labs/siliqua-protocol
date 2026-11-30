import type { CSSProperties } from "react";
import styles from "./MethodologyArt.module.css";

// Animated schematics of two rules. Bar heights and marker positions are illustrative, never
// data. Both play when ScrollReveal reaches them; without it they render complete.

// A zero is a stale hour.
const HOURS = [
  40, 46, 43, 52, 60, 55, 49, 44, 0, 50, 57, 64, 68, 60, 52, 45, 41, 0, 47, 55,
  62, 56, 50, 44,
];
const COUNTED = HOURS.filter((height) => height > 0);
const BASE = 108;
const MEAN_Y =
  BASE - COUNTED.reduce((sum, height) => sum + height, 0) / COUNTED.length;

// Position of one part in its sequence, read by the style sheet for delays.
const at = (index: number) => ({ "--k": index }) as CSSProperties;

export function TwapArt() {
  return (
    <figure className={styles.figure} data-block data-reveal="right">
      <header>
        <b>24-hour TWAP</b>
        <span>
          {COUNTED.length} of {HOURS.length} hours counted
        </span>
      </header>
      <svg
        viewBox="0 0 320 128"
        role="img"
        aria-label="24 hourly values and their average; hours with no value are skipped"
      >
        <defs>
          <linearGradient id="twap-bar" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ee9b12" />
            <stop offset="0.4" stopColor="#e0486b" />
            <stop offset="1" stopColor="#6d001a" />
          </linearGradient>
          <linearGradient id="twap-cursor" x1="0" x2="1">
            <stop offset="0" stopColor="#6d001a" stopOpacity="0" />
            <stop offset="1" stopColor="#6d001a" stopOpacity="0.18" />
          </linearGradient>
        </defs>
        <path className={styles.axis} d="M6 108H314" />
        <rect
          className={styles.cursor}
          x="-14"
          y="22"
          width="22"
          height="86"
          fill="url(#twap-cursor)"
        />
        {HOURS.map((height, hour) => {
          const x = 10 + hour * 12.5;
          return height === 0 ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: the hour is the identity
            <g key={hour} style={at(hour)}>
              <rect
                className={styles.stale}
                x={x}
                y="46"
                width="8"
                height="62"
                rx="2"
              />
              <text className={styles.skip} x={x + 4} y="38">
                SKIP
              </text>
            </g>
          ) : (
            // biome-ignore lint/suspicious/noArrayIndexKey: the hour is the identity
            <g key={hour} style={at(hour)}>
              <rect
                className={styles.bar}
                x={x}
                y={BASE - height}
                width="8"
                height={height}
                rx="2"
                fill="url(#twap-bar)"
              />
              <rect
                className={styles.flash}
                x={x}
                y={BASE - height}
                width="8"
                height={height}
                rx="2"
              />
            </g>
          );
        })}
        <path className={styles.mean} pathLength={1} d={`M6 ${MEAN_Y}H314`} />
        <circle className={styles.rider} cx="6" cy={MEAN_Y} r="4.5" />
        <text className={styles.hours} x="10" y="122">
          HOUR 1
        </text>
        <text className={styles.hours} x="310" y="122" textAnchor="end">
          HOUR 24
        </text>
      </svg>
      <ul>
        <li data-key="counted">Counted hour</li>
        <li data-key="stale">Stale hour, skipped</li>
        <li data-key="result">TWAP</li>
      </ul>
      <figcaption>Dashed hours are stale: skipped, and counted.</figcaption>
    </figure>
  );
}

// The two accepted operators: position on the axis and order of arrival.
const ACCEPTED = [
  ["OP1", 108],
  ["OP2", 140],
] as const;

export function ReportArt() {
  return (
    <figure className={styles.figure} data-block data-reveal="right">
      <header>
        <b>One oracle report</b>
        <span>2 of 3 values kept</span>
      </header>
      <svg
        viewBox="0 0 320 148"
        role="img"
        aria-label="Three operator values: one outside the tolerance is dropped, the mean of the other two is stored"
      >
        <defs>
          <linearGradient id="report-zone" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#1fae78" stopOpacity="0.06" />
            <stop offset="0.5" stopColor="#1fae78" stopOpacity="0.28" />
            <stop offset="1" stopColor="#1fae78" stopOpacity="0.06" />
          </linearGradient>
        </defs>
        <rect
          className={styles.zone}
          x="82"
          y="28"
          width="116"
          height="62"
          fill="url(#report-zone)"
        />
        <path className={styles.axis} d="M8 70H312" />
        <path className={styles.bound} d="M82 24V94M198 24V94" />
        <text className={styles.accept} x="140" y="17" textAnchor="middle">
          TOLERANCE ±1%
        </text>
        {ACCEPTED.map(([name, x], i) => {
          const route = `M${x} 78C${x} 98 124 92 124 108`;
          return (
            <g key={name} style={at(i)}>
              <path className={styles.route} pathLength={1} d={route} />
              <path className={styles.packet} pathLength={1} d={route} />
              <g className={styles.arrive}>
                <circle className={styles.halo} cx={x} cy="70" r="8" />
                <circle className={styles.value} cx={x} cy="70" r="8" />
                <text x={x} y="52" textAnchor="middle">
                  {name}
                </text>
              </g>
            </g>
          );
        })}
        <g className={styles.arrive} style={at(2)}>
          <g className={styles.shake}>
            <circle className={styles.dropped} cx="262" cy="70" r="10" />
            <path
              className={styles.cross}
              pathLength={1}
              d="M256 64l12 12M268 64l-12 12"
            />
            <text x="262" y="52" textAnchor="middle">
              OP3
            </text>
          </g>
        </g>
        <text className={styles.reject} x="262" y="96" textAnchor="middle">
          DROPPED
        </text>
        <circle className={styles.ripple} cx="124" cy="115" r="9" />
        <path className={styles.stored} d="M124 106l9 9-9 9-9-9z" />
        <text className={styles.result} x="124" y="141" textAnchor="middle">
          STORED
        </text>
      </svg>
      <figcaption>
        OP3 deviates too far and is dropped. Two values remain, so their mean is
        stored.
      </figcaption>
    </figure>
  );
}
