import type { CSSProperties } from "react";
import styles from "./GpuChip.module.css";

// An isometric GPU package carrying the class name. Everything is drawn flat around (0, 0)
// and laid down by one transform; thickness is the same square repeated one unit lower.
const lay = (down: number) =>
  `translate(64 ${46 + down}) matrix(0.866 0.5 -0.866 0.5 0 0)`;

const SIDES = [0, 90, 180, 270];
const PINS = [-14, -7, 0, 7, 14];
// Two circuit traces leaving one side; each is repeated on all four.
const TRACES = [
  { path: "M28 -12H35L39 -18H45", end: -18 },
  { path: "M28 10H35L39 17H45", end: 17 },
];

function Slab({
  half,
  lift,
  depth,
  className,
}: {
  half: number;
  lift: number;
  depth: number;
  className: string | undefined;
}) {
  const square = {
    x: -half,
    y: -half,
    width: half * 2,
    height: half * 2,
    rx: 4,
  };
  return (
    <g className={className}>
      {Array.from({ length: depth }, (_, i) => depth - i).map((down) => (
        <rect
          key={down}
          className={styles.side}
          transform={lay(down - lift)}
          {...square}
        />
      ))}
      <rect className={styles.face} transform={lay(-lift)} {...square} />
    </g>
  );
}

// While `running`, data flows in along the traces, light runs round the pins and the die
// hovers. `--k` and `--p` stagger the parts.
export function GpuChip({ name, running }: { name: string; running: boolean }) {
  return (
    <svg
      className={styles.chip}
      viewBox="5 14 118 72"
      data-running={running}
      aria-hidden="true"
    >
      <g transform={lay(4)}>
        {SIDES.map((turn, side) =>
          TRACES.map(({ path, end }) => (
            <g
              key={`${turn} ${end}`}
              transform={`rotate(${turn})`}
              style={{ "--k": side * 2 + (end > 0 ? 5 : 0) } as CSSProperties}
            >
              <path className={styles.trace} d={path} />
              <path className={styles.pulse} d={path} pathLength={1} />
              <circle className={styles.node} cx="45" cy={end} r="2.2" />
            </g>
          )),
        )}
      </g>
      <Slab half={28} lift={0} depth={6} className={styles.base} />
      <g className={styles.pins} transform={lay(0)}>
        {SIDES.map((turn, side) =>
          PINS.map((at, pin) => (
            <rect
              key={`${turn} ${at}`}
              transform={`rotate(${turn})`}
              x="21.5"
              y={at - 2}
              width="5"
              height="4"
              rx="0.8"
              style={{ "--p": side * PINS.length + pin } as CSSProperties}
            />
          )),
        )}
      </g>
      <Slab half={19} lift={3} depth={3} className={styles.socket} />
      <g className={styles.die}>
        <Slab half={16.5} lift={8} depth={4} className={styles.plate} />
        <g transform={lay(-8)}>
          <rect
            className={styles.rim}
            x="-14.5"
            y="-14.5"
            width="29"
            height="29"
            rx="3"
          />
          <rect
            className={styles.runner}
            x="-14.5"
            y="-14.5"
            width="29"
            height="29"
            rx="3"
            pathLength={1}
          />
          <text y="4.3">{name}</text>
        </g>
      </g>
    </svg>
  );
}
