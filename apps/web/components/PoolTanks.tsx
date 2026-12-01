import { coinPlan, outcomeText, type Side } from "../lib/poolPreview";
import styles from "./PoolTanks.module.css";
import { yesPercent } from "./primitives";
import { ThreeScene } from "./three/ThreeScene";

// Coins in the drawing. Together they stand for the whole pool.
const COINS = 20;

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
  const plan = coinPlan(yes, no, COINS, voided, winner);
  const flows = plan.winners !== null;
  const phases: Side[] = winner ? [winner] : ["YES", "NO"];
  const outcomes = phases.map((side) => ({
    side,
    text:
      side === "YES"
        ? outcomeText(yes, no, feeBps, symbol)
        : outcomeText(no, yes, feeBps, symbol),
  }));
  const empty = yes + no === 0n;
  const yesShown = yesPercent(yes, no);
  const percent = { YES: yesShown, NO: 100 - yesShown };

  return (
    <figure className={styles.figure}>
      <ThreeScene
        kind="settle"
        plan={plan}
        className={styles.scene}
        label={
          empty
            ? "An empty table for the YES and NO pools"
            : `Two coin stacks: the YES pool holds ${percent.YES} percent and the NO pool ${percent.NO} percent. At settlement the losing stack moves to the winning stack, less the fee.`
        }
      />
      <p className={styles.names}>
        {(["YES", "NO"] as const).map((side) => (
          <b key={side} className={styles[side]}>
            {side} {empty ? "empty" : `${percent[side]}%`}
          </b>
        ))}
        {flows ? <span>{feeBps / 100}% fee</span> : null}
      </p>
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
            Stacks start at the current pools, then play each result. Later
            stakes change it.
          </span>
        ) : null}
      </figcaption>
    </figure>
  );
}
