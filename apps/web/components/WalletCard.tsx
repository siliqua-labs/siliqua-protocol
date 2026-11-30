import type { CSSProperties } from "react";
import { shortAddress } from "./AppState";
import { CopyButton } from "./CopyButton";
import styles from "./WalletCard.module.css";

export function WalletCard({
  address,
  chainName,
  explorerUrl,
  positions,
}: {
  address: string;
  chainName: string;
  explorerUrl: string;
  // Null while the positions are still being read.
  positions: number | null;
}) {
  // The address picks where the avatar gradient starts, so each wallet looks its own.
  const turn = `${Number.parseInt(address.slice(2, 6), 16) % 360}deg`;
  return (
    <section className={styles.card} aria-label="Connected wallet">
      <span
        className={styles.avatar}
        style={{ "--turn": turn } as CSSProperties}
        aria-hidden="true"
      >
        <i />
      </span>
      <div className={styles.identity}>
        <span className={styles.caption}>Connected wallet</span>
        <b title={address}>{shortAddress(address)}</b>
      </div>
      <dl className={styles.facts}>
        <div>
          <dt className={styles.caption}>Network</dt>
          <dd className={styles.network}>{chainName}</dd>
        </div>
        <div>
          <dt className={styles.caption}>Positions</dt>
          <dd>{positions ?? "…"}</dd>
        </div>
      </dl>
      <div className={styles.actions}>
        <CopyButton text={address} />
        <a
          href={`${explorerUrl}/address/${address}`}
          target="_blank"
          rel="noreferrer"
        >
          Explorer <span aria-hidden="true">↗</span>
        </a>
      </div>
    </section>
  );
}
