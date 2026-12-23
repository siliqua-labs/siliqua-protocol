import { Logo } from "../../components/Logo";
import type { IndexSnapshot } from "../../lib/api/types";
import { formatUsd, formatUtc } from "../../lib/format";
import {
  diffBps,
  type PreviewTone,
  percentLabel,
  priceFromOffset,
  toneOf,
} from "../../lib/trutinaPreview";
import styles from "./page.module.css";

// Offsets are chosen to show every badge state. The provider prices are built from live GRI, so
// they are an illustration and not any provider's price.
const ROWS = [
  { slug: "b200", offsetBps: 1200n, stale: false },
  { slug: "h100", offsetBps: -800n, stale: false },
  { slug: "h200", offsetBps: 100n, stale: false },
  { slug: "a100", offsetBps: 0n, stale: true },
] as const;

type Shown = {
  gpu: string;
  price: bigint;
  gri: bigint;
  tone: PreviewTone | "stale";
  label: string;
  signed: string;
  sources: number;
};

function build(indexes: IndexSnapshot[]): Shown[] {
  const shown: Shown[] = [];
  for (const row of ROWS) {
    const index = indexes.find((i) => i.slug === row.slug);
    if (!index || index.valueMicroUsd === null) continue;
    const gri = BigInt(index.valueMicroUsd);
    const price = priceFromOffset(gri, row.offsetBps);
    const bps = diffBps(price, gri);
    shown.push({
      gpu: index.gpuClass.split(" ")[0] ?? index.gpuClass,
      price,
      gri,
      tone: row.stale ? "stale" : toneOf(bps),
      label: row.stale ? "GRI stale" : `${percentLabel(bps)} vs GRI`,
      signed: formatUtc(index.updatedAt),
      sources: index.validSources,
    });
  }
  return shown;
}

export function TrutinaPreview({ indexes }: { indexes: IndexSnapshot[] }) {
  const rows = build(indexes);
  if (rows.length === 0) return null;
  return (
    <figure className={styles.preview}>
      <div className={styles.chrome} aria-hidden="true">
        <span />
        <span />
        <span />
        <em>provider.example/pricing</em>
      </div>
      <table className={styles.table}>
        <caption className={styles.caption}>
          Illustration of a provider pricing page with Trutina badges
        </caption>
        <thead>
          <tr>
            <th scope="col">GPU</th>
            <th scope="col">On-demand, per GPU-hour</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.gpu}>
              <th scope="row">{row.gpu}</th>
              <td>
                <span className={styles.amount}>
                  {formatUsd(row.price.toString())}
                </span>
                <span className={styles.cell}>
                  <button
                    type="button"
                    className={`${styles.badge} ${styles[row.tone]}`}
                  >
                    <Logo height={12} />
                    {row.label}
                  </button>
                  <span className={styles.card} role="tooltip">
                    <b>{row.gpu} on this page</b>
                    <span>
                      <i>Page price</i>
                      {formatUsd(row.price.toString())}
                    </span>
                    <span>
                      <i>GRI</i>
                      {formatUsd(row.gri.toString())}
                    </span>
                    <span>
                      <i>Signed</i>
                      {row.signed}
                    </span>
                    <span>
                      <i>Sources</i>
                      {row.sources}
                    </span>
                    {row.tone === "stale" ? (
                      <small>
                        GRI is more than 3 hours old, so no percentage is shown.
                      </small>
                    ) : null}
                  </span>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <figcaption>
        Illustration. Prices are built from live GRI and are not any
        provider&apos;s.
      </figcaption>
    </figure>
  );
}
