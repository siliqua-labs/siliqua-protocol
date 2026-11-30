import type { CSSProperties } from "react";
import styles from "./PhaseRoadmap.module.css";

export type Phase = "data" | "oracle" | "cmi" | "markets";

// Schematic drawings of what each phase does. They carry no values and no gate progress, so
// nothing here may be read as live data. Each drawing builds once, then loops through its process;
// the looping parts are invisible when motion is off.

// Delay of one part inside its drawing: `--d` for the build, `--l` for the loop.
const after = (seconds: number) => ({ "--d": `${seconds}s` }) as CSSProperties;
const every = (seconds: number) => ({ "--l": `${seconds}s` }) as CSSProperties;

// One column per sampling round: three provider prices, the middle one on the median line.
const SAMPLES = [
  [20, 62, 74, 52],
  [60, 55, 68, 46],
  [100, 46, 57, 38],
  [140, 44, 56, 34],
  [180, 32, 44, 22],
] as const;
const MEDIAN_LINE = "M20 62L60 55L100 46L140 44L180 32";

function DataArt() {
  return (
    <>
      <path className={styles.rule} d="M8 90H192" />
      {/* The sampler sweeps the rounds in turn. */}
      <path className={styles.scan} d="M8 8V90" />
      {SAMPLES.map(([x, median, low, high], column) => (
        <g key={x} className={styles.pop} style={after(0.2 + column * 0.12)}>
          <circle cx={x} cy={low} r="2.6" opacity="0.4" />
          <circle cx={x} cy={high} r="2.6" opacity="0.4" />
          <circle cx={x} cy={median} r="3.6" />
        </g>
      ))}
      {SAMPLES.map(([x, median]) => (
        <circle
          key={x}
          className={styles.ping}
          // The scan crosses 184 units in the first 80% of a 4s loop.
          style={every(((x - 8) / 184) * 3.2)}
          cx={x}
          cy={median}
          r="4"
        />
      ))}
      {/* The outlier stays hollow and off the line, then drifts away: it is dropped. */}
      <circle
        className={`${styles.pop} ${styles.hollow}`}
        style={after(0.55)}
        cx="100"
        cy="14"
        r="3.6"
      />
      <circle className={styles.dropped} cx="100" cy="14" r="3.6" />
      <path
        className={styles.draw}
        style={after(0.9)}
        pathLength={1}
        d={MEDIAN_LINE}
      />
      <path className={styles.bead} pathLength={1} d={MEDIAN_LINE} />
    </>
  );
}

const HEXAGON = "M146 26l21 12v24l-21 12-21-12V38z";

function OracleArt() {
  return (
    <>
      {[18, 50, 82].map((y, i) => {
        const route = `M32 ${y}C76 ${y} 82 50 122 50`;
        return (
          <g key={y}>
            <circle
              className={styles.ripple}
              style={every(i * 0.22)}
              cx="22"
              cy={y}
              r="8"
            />
            <circle
              className={styles.pop}
              style={after(0.2 + i * 0.12)}
              cx="22"
              cy={y}
              r="7"
            />
            <path
              className={styles.draw}
              style={after(0.55 + i * 0.12)}
              pathLength={1}
              d={route}
            />
            {/* A signed report on its way to the contract. */}
            <path
              className={styles.packet}
              style={every(i * 0.22)}
              pathLength={1}
              d={route}
            />
          </g>
        );
      })}
      <path className={styles.accept} d={HEXAGON} />
      <g className={styles.pop} style={after(1.3)}>
        <path className={styles.hollow} d={HEXAGON} />
        <circle className={styles.median} cx="146" cy="50" r="7" />
      </g>
      <path
        className={styles.draw}
        style={after(1.6)}
        pathLength={1}
        d="M168 50H192"
      />
      <path className={styles.publish} pathLength={1} d="M168 50H192" />
    </>
  );
}

const SHARES = [
  [8, 76, 1],
  [86, 50, 0.7],
  [138, 34, 0.45],
  [174, 18, 0.25],
] as const;

// x, y, and the order in which the post drops into the bar.
const POSTS = [
  [24, 20, 0],
  [44, 36, 4],
  [66, 14, 2],
  [96, 30, 6],
  [118, 12, 1],
  [150, 34, 5],
  [180, 18, 3],
] as const;

function MindshareArt() {
  return (
    <>
      {POSTS.map(([x, y, turn]) => (
        <g key={x}>
          <rect
            className={styles.fall}
            style={after(0.2 + turn * 0.09)}
            x={x - 6}
            y={y - 4}
            width="12"
            height="8"
            rx="2"
            opacity="0.3"
          />
          <rect
            className={styles.sink}
            style={
              {
                "--l": `${turn * 0.5}s`,
                "--fall": `${74 - y}px`,
              } as CSSProperties
            }
            x={x - 6}
            y={y - 4}
            width="12"
            height="8"
            rx="2"
          />
        </g>
      ))}
      <path className={styles.rule} d="M8 52H192" />
      {SHARES.map(([x, width, opacity], i) => (
        <g key={x}>
          <rect
            className={styles.widen}
            style={after(0.9 + i * 0.16)}
            x={x}
            y="66"
            width={width}
            height="22"
            rx="2"
            opacity={opacity}
          />
          <rect
            className={styles.glint}
            style={every(i * 0.875)}
            x={x}
            y="66"
            width={width}
            height="22"
            rx="2"
          />
        </g>
      ))}
    </>
  );
}

const PRICE =
  "M10 74L28 66L46 71L72 58L90 63L108 46L124 36L140 45L158 30L180 34";

function MarketsArt() {
  return (
    <>
      <rect
        className={styles.widen}
        style={after(1)}
        x="108"
        y="10"
        width="72"
        height="80"
        opacity="0.07"
      />
      {/* The TWAP window filling up. */}
      <rect className={styles.window} x="108" y="10" width="72" height="80" />
      <path className={styles.rule} d="M8 90H192M72 10V90" />
      <path
        className={`${styles.fade} ${styles.threshold}`}
        style={after(0.2)}
        d="M8 56H192"
      />
      <path
        className={styles.draw}
        style={after(0.45)}
        pathLength={1}
        d={PRICE}
      />
      <path className={styles.bead} pathLength={1} d={PRICE} />
      <path
        className={`${styles.draw} ${styles.average}`}
        style={after(1.5)}
        pathLength={1}
        d="M108 38H180"
      />
      <circle className={styles.settled} cx="190" cy="38" r="5" />
      <circle
        className={styles.pop}
        style={after(2.1)}
        cx="190"
        cy="38"
        r="4.5"
      />
    </>
  );
}

const ART = {
  data: DataArt,
  oracle: OracleArt,
  cmi: MindshareArt,
  markets: MarketsArt,
};

export function PhaseArt({ phase }: { phase: Phase }) {
  const Drawing = ART[phase];
  return (
    <svg className={styles.art} viewBox="0 0 200 100" aria-hidden="true">
      <Drawing />
    </svg>
  );
}
