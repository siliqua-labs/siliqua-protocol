import type { CSSProperties } from "react";
import styles from "./MethodPipeline.module.css";

export type MethodStep = "collect" | "filter" | "sign" | "settle";

// Schematic drawings of the four steps from a listing price to a settled market. The counts that
// carry a rule (5 sources, 3 operators, 24 hours) match the methodology; nothing else is data.

// Delay of one part inside its drawing: `--d` for the build, `--l` for the loop.
const after = (seconds: number) => ({ "--d": `${seconds}s` }) as CSSProperties;
const every = (seconds: number) => ({ "--l": `${seconds}s` }) as CSSProperties;

const SERVERS = [8, 33, 58, 83] as const;

function CollectArt() {
  return (
    <>
      {SERVERS.map((y, i) => {
        const route = `M52 ${y + 9}C92 ${y + 9} 92 55 118 55`;
        return (
          <g key={y}>
            <g className={styles.pop} style={after(0.15 + i * 0.1)}>
              <rect
                className={styles.frame}
                x="14"
                y={y}
                width="38"
                height="18"
                rx="3"
              />
              <path className={styles.frame} d={`M30 ${y + 9}h15`} />
              <circle cx="22" cy={y + 9} r="2.4" />
            </g>
            <circle
              className={styles.blink}
              style={every(i * 0.45)}
              cx="22"
              cy={y + 9}
              r="5"
            />
            <path
              className={styles.wire}
              style={after(0.5 + i * 0.1)}
              pathLength={1}
              d={route}
            />
            <path
              className={styles.packet}
              style={every(i * 0.45)}
              pathLength={1}
              d={route}
            />
          </g>
        );
      })}
      <g className={styles.pop} style={after(0.9)}>
        <circle className={styles.frame} cx="152" cy="55" r="34" />
        {[0, 1, 2, 3, 4, 5].map((tick) => (
          <path
            key={tick}
            className={styles.frame}
            d="M152 24v5"
            transform={`rotate(${tick * 60} 152 55)`}
          />
        ))}
        <circle cx="152" cy="55" r="3.5" />
      </g>
      {/* One turn per sampling round. */}
      <path className={styles.hand} d="M152 55V31" />
    </>
  );
}

// Five valid sources fall inside the bounds; the two outside are outliers.
const VALID = [
  [74, 40],
  [88, 24],
  [100, 50],
  [112, 30],
  [126, 44],
] as const;
const OUTLIERS = [
  [26, 34],
  [176, 22],
] as const;

function FilterArt() {
  return (
    <>
      <rect
        className={`${styles.zone} ${styles.widen}`}
        style={after(0.5)}
        x="58"
        y="10"
        width="84"
        height="58"
      />
      <path className={styles.bound} d="M58 8V70M142 8V70" />
      <path className={styles.frame} d="M8 70H192" />
      {OUTLIERS.map(([x, y], i) => (
        <g key={x}>
          <g className={styles.pop} style={after(0.3 + i * 0.15)}>
            <circle className={styles.hollow} cx={x} cy={y} r="5" />
            <path
              className={styles.hollow}
              d={`M${x - 2} ${y - 2}l4 4M${x + 2} ${y - 2}l-4 4`}
            />
          </g>
          <circle
            className={styles.reject}
            style={every(i * 1.6)}
            cx={x}
            cy={y}
            r="5"
          />
        </g>
      ))}
      {VALID.map(([x, y], i) => {
        const slot = 50 + i * 22;
        return (
          <g key={x}>
            <circle
              className={styles.pop}
              style={after(0.7 + i * 0.1)}
              cx={x}
              cy={y}
              r="4.5"
            />
            <circle
              className={styles.drop}
              style={
                {
                  "--l": `${i * 0.5}s`,
                  "--x": `${slot + 7 - x}px`,
                  "--y": `${89 - y}px`,
                } as CSSProperties
              }
              cx={x}
              cy={y}
              r="4"
            />
            <rect
              className={styles.frame}
              x={slot}
              y="82"
              width="14"
              height="14"
              rx="3"
            />
            <rect
              className={styles.pop}
              style={after(1.3 + i * 0.12)}
              x={slot + 3}
              y="85"
              width="8"
              height="8"
              rx="1.5"
            />
            <rect
              className={styles.glow}
              style={every(i * 0.5 + 0.9)}
              x={slot - 3}
              y="79"
              width="20"
              height="20"
              rx="5"
            />
          </g>
        );
      })}
    </>
  );
}

// One document per operator: left edge, and the height of the value it signed. The third is the
// median by value, whatever its position.
const REPORTS = [
  [14, 46],
  [76, 28],
  [138, 36],
] as const;

function SignArt() {
  return (
    <>
      {REPORTS.map(([x, value], i) => {
        const signature = `M${x + 9} 60c4-10 7-10 7-2s3 6 6 0 5-5 6 0 4 3 8-2`;
        return (
          <g key={x}>
            <g className={styles.pop} style={after(0.15 + i * 0.15)}>
              <rect
                className={styles.frame}
                x={x}
                y="10"
                width="48"
                height="60"
                rx="5"
              />
              <circle cx={x + 24} cy={value} r="4.5" />
            </g>
            <path
              className={styles.signature}
              style={every(i * 0.4)}
              pathLength={1}
              d={signature}
            />
          </g>
        );
      })}
      <path
        className={`${styles.bound} ${styles.fade}`}
        style={after(1.1)}
        d="M6 36H194"
      />
      <rect
        className={styles.chosen}
        x="138"
        y="10"
        width="48"
        height="60"
        rx="5"
      />
      <circle className={styles.ripple} cx="162" cy="36" r="6" />
      <path
        className={styles.wire}
        style={after(1.4)}
        pathLength={1}
        d="M162 70C162 90 140 89 112 89"
      />
      <path
        className={styles.packet}
        style={every(1.6)}
        pathLength={1}
        d="M162 70C162 90 140 89 112 89"
      />
      <g className={styles.pop} style={after(1.7)}>
        <rect
          className={styles.hollow}
          x="88"
          y="78"
          width="24"
          height="22"
          rx="4"
        />
        <circle cx="100" cy="89" r="3.5" />
      </g>
    </>
  );
}

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

function SettleArt() {
  return (
    <>
      {HOURS.map((hour) => (
        <g key={hour} transform={`rotate(${hour * 15} 66 55)`}>
          <path
            className={`${styles.hour} ${styles.fade}`}
            style={after(0.2 + hour * 0.03)}
            d="M66 13v10"
          />
          {/* The 24 hourly values add up, one after another. */}
          <path
            className={styles.lit}
            style={every(hour * 0.11)}
            d="M66 13v10"
          />
        </g>
      ))}
      <text className={styles.caption} x="66" y="55">
        24h
      </text>
      <text className={styles.small} x="66" y="68">
        TWAP
      </text>
      <path
        className={styles.wire}
        style={after(1.1)}
        pathLength={1}
        d="M116 55H138"
      />
      <path
        className={styles.packet}
        style={every(2.6)}
        pathLength={1}
        d="M116 55H138"
      />
      <circle className={styles.ripple} cx="164" cy="55" r="24" />
      <g className={styles.pop} style={after(1.4)}>
        <circle className={styles.hollow} cx="164" cy="55" r="24" />
      </g>
      <path
        className={styles.check}
        style={after(1.7)}
        pathLength={1}
        d="M153 55l8 8 15-16"
      />
    </>
  );
}

const ART = {
  collect: CollectArt,
  filter: FilterArt,
  sign: SignArt,
  settle: SettleArt,
};

export function MethodArt({ step }: { step: MethodStep }) {
  const Drawing = ART[step];
  return (
    <svg className={styles.art} viewBox="0 0 200 110" aria-hidden="true">
      <Drawing />
    </svg>
  );
}
