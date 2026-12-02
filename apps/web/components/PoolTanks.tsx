import { coinPlan, outcomeText, type Side } from "../lib/poolPreview";
import styles from "./PoolTanks.module.css";
import { yesPercent } from "./primitives";
import { ThreeScene } from "./three/ThreeScene";

// Coins in the drawing. Together they stand for the whole pool.
const COINS = 20;

// What an empty market draws, so the table is not bare. It is an example, not data.
const EXAMPLE = { yes: 60n, no: 40n };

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
  const empty = yes + no === 0n;
  const plan = empty
    ? coinPlan(EXAMPLE.yes, EXAMPLE.no, COINS, false)
    : coinPlan(yes, no, COINS, voided, winner);
  const flows = plan.winners !== null;
  const phases: Side[] = winner ? [winner] : ["YES", "NO"];
  const outcomes = phases.map((side) => ({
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
      <ThreeScene
        kind="settle"
        plan={plan}
        className={styles.scene}
        label={
          empty
            ? "An example of two coin stacks, YES 60 percent and NO 40 percent. No stakes are in this market yet."
            : `Two coin stacks: the YES pool holds ${percent.YES} percent and the NO pool ${percent.NO} percent. At settlement the losing stack moves to the winning stack, less the fee.`
        }
      />
      <p className={styles.names}>
        {(["YES", "NO"] as const).map((side) => (
          <b key={side} className={styles[side]}>
            {side} {empty ? "example" : `${percent[side]}%`}
          </b>
        ))}
        {flows ? <span>{feeBps / 100}% fee</span> : null}
      </p>
      <figcaption>
        {empty ? (
          <p className={styles.outcome}>
            No stakes yet. The drawing is an example of a 60/40 pool: the losing
            stack moves to the winning stack, less the fee.
          </p>
        ) : voided ? (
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
        {!empty && !voided && !winner ? (
          <span className={styles.note}>
            Stacks start at the current pools, then play each result. Later
            stakes change it.
          </span>
        ) : null}
      </figcaption>
    </figure>
  );
}
