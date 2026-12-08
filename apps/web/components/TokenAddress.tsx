import { silqToken } from "../lib/silqToken";
import { CopyButton } from "./CopyButton";
import styles from "./TokenAddress.module.css";

export function TokenAddress({ onDark = false }: { onDark?: boolean }) {
  const token = silqToken(process.env);
  if (!token) return null;
  return (
    <div className={`${styles.pill} ${onDark ? styles.onDark : ""}`}>
      <a href={token.href} target="_blank" rel="noopener noreferrer">
        <span className={styles.hidden}>SILQ token contract on explorer: </span>
        {token.address}
      </a>
      <CopyButton
        text={token.address}
        iconClassName={styles.copy}
        label="Copy token address"
      />
    </div>
  );
}
