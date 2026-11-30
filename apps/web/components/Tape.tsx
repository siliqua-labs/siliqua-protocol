import type { IndexSnapshot } from "../lib/api/types";
import { changeTone, formatChange, formatUsd } from "../lib/format";
import styles from "./Tape.module.css";

// Decorative ticker; the same values are in the table below it.
export function Tape({
  indexes,
  isSample,
}: {
  indexes: IndexSnapshot[];
  isSample: boolean;
}) {
  // An index that never published has nothing to show here.
  const shown = indexes.filter((i) => i.valueMicroUsd !== null);
  const items = (copy: string) => [
    ...(isSample ? [<span key={`${copy}-sample`}>SAMPLE DATA</span>] : []),
    ...shown.map((i) => (
      <span key={`${copy}-${i.indexId}`}>
        {i.indexId} {formatUsd(i.valueMicroUsd)}{" "}
        {/* An old value is marked as such, and its change would read as current, so it is left out. */}
        {i.status === "LIVE" ? (
          <i className={`${styles.change} ${changeTone(i.change24hBps)}`}>
            {formatChange(i.change24hBps)}
          </i>
        ) : (
          <i className={styles.change}>last</i>
        )}
      </span>
    )),
  ];
  return (
    <div className={styles.tape} aria-hidden="true">
      <div>
        {items("a")}
        {items("b")}
      </div>
    </div>
  );
}
