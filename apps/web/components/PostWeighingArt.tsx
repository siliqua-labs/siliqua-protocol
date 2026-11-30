import type { CSSProperties } from "react";
import styles from "./PostWeighingArt.module.css";

// Where each card stands when nothing moves, the share of its score ring, and its tag tone.
const CARDS = [
  { at: 20, score: 0.8, tone: "main" },
  { at: 167, score: 0.45, tone: "ink" },
  { at: 314, score: 0.65, tone: "muted" },
  { at: 461, score: 0.3, tone: "main" },
  { at: 608, score: 0.55, tone: "ink" },
  { at: 755, score: 0.9, tone: "muted" },
];
const RANKS = [
  { y: 52, width: 214 },
  { y: 100, width: 156 },
  { y: 148, width: 104 },
];
const GATE = 460;
// The belt ends where the ranking begins.
const END = 785;

// A post carries no text here, as on the page: only an id line and its marks.
function Cards({ scored }: { scored: boolean }) {
  return CARDS.map(({ at, score, tone }, i) => (
    <g
      key={at}
      className={styles.card}
      style={{ "--at": `${at}px`, "--i": i } as CSSProperties}
    >
      <rect className={styles.sheet} y="60" width="78" height="96" rx="10" />
      <circle className={styles[tone]} cx="18" cy="80" r="8" />
      <rect
        className={styles.line}
        x="32"
        y="76"
        width="34"
        height="8"
        rx="4"
      />
      {scored ? (
        <>
          <circle className={styles.ring} cx="39" cy="122" r="19" />
          <circle
            className={styles.arc}
            cx="39"
            cy="122"
            r="19"
            pathLength={1}
            strokeDasharray={`${score} 1`}
            transform="rotate(-90 39 122)"
          />
        </>
      ) : (
        [102, 118, 134].map((y, line) => (
          <rect
            key={y}
            className={styles.line}
            x="12"
            y={y}
            width={54 - line * 12}
            height="7"
            rx="3.5"
          />
        ))
      )}
    </g>
  ));
}

// Posts pass a bot score check and end up ranked by weight. A schematic, not data.
export function PostWeighingArt() {
  return (
    <figure className={styles.art}>
      <svg
        viewBox="0 18 1100 196"
        role="img"
        aria-label="Schematic: posts pass a bot score check and are ranked by weight share."
      >
        <clipPath id="posts-before">
          <rect width={GATE} height="220" />
        </clipPath>
        <clipPath id="posts-after">
          <rect x={GATE} width={END - GATE} height="220" />
        </clipPath>
        <path className={styles.belt} d={`M10 172 H${END}`} />
        <path className={styles.flow} d={`M10 172 H${END}`} />
        {/* The same cards twice: plain before the gate, scored after it. */}
        <g clipPath="url(#posts-before)">
          <Cards scored={false} />
        </g>
        <g clipPath="url(#posts-after)">
          <Cards scored />
        </g>
        <rect
          className={styles.glow}
          x={GATE - 22}
          y="40"
          width="44"
          height="132"
        />
        <path className={styles.beam} d={`M${GATE} 40 V172`} />
        <circle className={styles.lamp} cx={GATE} cy="34" r="7" />
        {RANKS.map(({ y, width }, i) => (
          <g key={y} style={{ "--i": i } as CSSProperties}>
            <circle className={styles.rank} cx="824" cy={y + 14} r="14" />
            <text className={styles.number} x="824" y={y + 18}>
              {i + 1}
            </text>
            <rect
              className={styles.track}
              x="850"
              y={y + 6}
              width="240"
              height="16"
              rx="8"
            />
            <rect
              className={styles.weight}
              x="850"
              y={y + 6}
              width={width}
              height="16"
              rx="8"
            />
          </g>
        ))}
        <text className={`${styles.step} ${styles.first}`} x="220" y="206">
          Posts
        </text>
        <text className={styles.step} x={GATE} y="206">
          Bot score
        </text>
        <text className={styles.step} x="960" y="206">
          Weight share
        </text>
      </svg>
      <figcaption>Schematic</figcaption>
    </figure>
  );
}
