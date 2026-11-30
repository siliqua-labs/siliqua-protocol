import type { CSSProperties } from "react";
import { outcomeText, type Side, tankShares } from "../lib/poolPreview";
import styles from "./PoolTanks.module.css";
import { yesPercent } from "./primitives";

// Drawing units of the viewBox. A full tank holds the whole pool.
const TOP = 62;
const BOTTOM = 190;
const FILL = 118;
const HALF = 50;
const TANK_X: Record<Side, number> = { YES: 82, NO: 278 };
// The pipe over both tanks, drawn from each side so droplets always travel forwards.
const PIPE: Record<Side, string> = {
  YES: "M82 50 C82 2 278 2 278 50",
  NO: "M278 50 C278 2 82 2 82 50",
};

// Liquid surface: two wavelengths wider than the tank, so it can slide without a gap.
const WAVE = `M-100 0 ${"q12.5 -7 25 0 t25 0 ".repeat(4)}V150 H-100 Z`;

const wall = (x: number) =>
  `M${x - HALF} ${TOP} V${BOTTOM} A${HALF} 12 0 0 0 ${x + HALF} ${BOTTOM} V${TOP}`;

// Distance the surface sits below the full mark. An empty tank is pushed out of sight.
const drop = (share: number) =>
  `${share === 0 ? FILL + 30 : Math.round(FILL * (1 - share) * 10) / 10}px`;

export function PoolTanks({
  yes,
  no,
  feeBps,
  symbol,
  voided,
  winner,
}: {
  // Any one unit for both; only their ratio is drawn.
  yes: bigint;
  no: bigint;
  feeBps: number;
  symbol: string;
  voided: boolean;
  winner?: Side;
}) {
  // A settled market replays its result; any other shows both ways it can end.
  const phases: [Side, Side] = winner ? [winner, winner] : ["YES", "NO"];
  const flows = !voided && yes > 0n && no > 0n;
  const first = tankShares(yes, no, phases[0], feeBps);
  const second = tankShares(yes, no, phases[1], feeBps);
  const outcomes = (winner ? [winner] : phases).map((side) => ({
    side,
    text:
      side === "YES"
        ? outcomeText(yes, no, feeBps, symbol)
        : outcomeText(no, yes, feeBps, symbol),
  }));
  const yesShown = yesPercent(yes, no);
  const percent = { YES: yesShown, NO: 100 - yesShown };

  return (
    <figure className={styles.figure}>
      <svg
        viewBox="0 0 360 232"
        role="img"
        aria-label={
          yes + no === 0n
            ? "Two empty pools, YES and NO"
            : `YES pool holds ${percent.YES} percent and NO pool ${percent.NO} percent. At settlement the losing pool moves to the winning side, less the fee.`
        }
      >
        {flows ? (
          <>
            <path className={styles.pipe} d={PIPE.YES} />
            {phases.map((side, i) => {
              const loser: Side = side === "YES" ? "NO" : "YES";
              return (
                <path
                  // biome-ignore lint/suspicious/noArrayIndexKey: two fixed halves of one loop
                  key={i}
                  className={`${styles.drops} ${i ? styles.second : styles.first} ${styles[loser]}`}
                  d={PIPE[loser]}
                />
              );
            })}
            <circle className={styles.feeDrop} cx="180" cy="20" r="4" />
            <text className={styles.fee} x="180" y="84">
              {feeBps / 100}% fee
            </text>
          </>
        ) : null}
        {(["YES", "NO"] as const).map((side) => {
          const x = TANK_X[side];
          return (
            <g key={side} className={styles[side]}>
              <ellipse
                className={styles.shadow}
                cx={x}
                cy={BOTTOM + 14}
                rx={HALF + 6}
                ry="9"
              />
              <clipPath id={`pool-tank-${side}`}>
                <path d={`${wall(x)} Z`} />
              </clipPath>
              <g clipPath={`url(#pool-tank-${side})`}>
                <g
                  className={styles.level}
                  style={
                    {
                      "--rest": drop(first[side].rest),
                      "--a": drop(first[side].settled),
                      "--b": drop(second[side].settled),
                    } as CSSProperties
                  }
                >
                  <g transform={`translate(${x} ${BOTTOM + 12 - FILL})`}>
                    <path className={styles.back} d={WAVE} />
                    <path className={styles.liquid} d={WAVE} />
                  </g>
                </g>
                {first[side].rest > 0
                  ? [-24, 4, 28].map((dx) => (
                      <circle
                        key={dx}
                        className={styles.bubble}
                        cx={x + dx}
                        cy={BOTTOM}
                        r="2.5"
                      />
                    ))
                  : null}
                <rect
                  className={styles.gloss}
                  x={x - HALF + 9}
                  y={TOP}
                  width="9"
                  height={FILL + 12}
                  rx="4.5"
                />
              </g>
              <path className={styles.glass} d={wall(x)} />
              <ellipse
                className={styles.glass}
                cx={x}
                cy={TOP}
                rx={HALF}
                ry="12"
              />
              <text className={styles.name} x={x} y="226">
                {side} {yes + no === 0n ? "empty" : `${percent[side]}%`}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption>
        {voided ? (
          <p className={styles.outcome}>
            This market is void. Every stake is refunded.
          </p>
        ) : (
          outcomes.map(({ side, text }, i) => (
            <p
              key={side}
              className={`${styles.outcome} ${styles[side]} ${winner || !flows ? "" : i ? styles.second : styles.first}`}
            >
              <b>{winner ? `${side} won` : `If ${side} wins`}</b>
              {text}
            </p>
          ))
        )}
        {!voided && !winner ? (
          <span className={styles.note}>
            Tanks start at the current pools, then play each result. Later
            stakes change it.
          </span>
        ) : null}
      </figcaption>
    </figure>
  );
}
