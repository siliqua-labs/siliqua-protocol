import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink } from "../../components/primitives";
import ui from "../../components/ui.module.css";
import { getIndexes } from "../../lib/api/client";
import styles from "./page.module.css";
import { TrutinaPreview } from "./TrutinaPreview";

export const metadata: Metadata = {
  title: "Trutina",
  description:
    "A Chrome extension that shows how a GPU price compares with GRI, the hourly index signed on Robinhood Chain.",
};

const STORE_URL =
  "https://chromewebstore.google.com/detail/iaopagdopmiielpegloljngbkiffjbgf";

const STATES = [
  {
    pill: "+X% vs GRI",
    tone: "above",
    text: "The provider price is more than 2% above GRI.",
  },
  {
    pill: "\u00b1X% vs GRI",
    tone: "neutral",
    text: "Within 2% of GRI, shown in grey.",
  },
  {
    pill: "\u2212X% vs GRI",
    tone: "below",
    text: "More than 2% below GRI.",
  },
  {
    pill: "GRI stale",
    tone: "stale",
    text: "GRI for that class is more than 3 hours old. No percentage is shown, and an old number is never presented as current.",
  },
] as const;

const SITES = ["RunPod", "Vast.ai", "Lambda", "Hyperstack", "Nebius"];

export default async function TrutinaPage() {
  const { indexes } = await getIndexes();
  return (
    <div className={`${ui.page} ${styles.page}`}>
      <div className={`${styles.wrap} ${styles.hero}`}>
        <div>
          <p className="label">
            <b style={{ color: "var(--em)" }}>■</b> TRUTINA, BY SILIQUA
          </p>
          <h1>
            Every GPU price, on the scale
            <span style={{ color: "var(--em)" }}>.</span>
          </h1>
          <p className={styles.lead}>
            Open a GPU pricing page and Trutina shows how that price compares
            with GRI, the hourly GPU rent index signed on Robinhood Chain. No
            wallet, no account, no key.
          </p>
          <div className={styles.actions}>
            <ButtonLink href={STORE_URL} primary>
              Add to Chrome
            </ButtonLink>
            <ButtonLink href="/trutina/privacy">Privacy</ButtonLink>
          </div>
        </div>
        <TrutinaPreview indexes={indexes} />
      </div>

      <section className={styles.band}>
        <div className={styles.wrap}>
          <p className="label">WHAT YOU SEE</p>
          <h2>A small badge next to each price.</h2>
          <p className={styles.sub}>
            Hover it for the provider price, the GRI value, the hour GRI was
            signed, the number of sources, and links to the methodology and
            status pages. A toolbar popup lists all six classes with a 7 day
            line, and you can set up to 10 price alerts.
          </p>
          <ul className={styles.states}>
            {STATES.map((state) => (
              <li key={state.pill}>
                <span className={`${styles.pill} ${styles[state.tone]}`}>
                  {state.pill}
                </span>
                <p>{state.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className={styles.wrap}>
        <div className={styles.split}>
          <div>
            <p className="label">WHERE IT WORKS</p>
            <h2>Five provider sites.</h2>
            <ul className={styles.sites}>
              {SITES.map((site) => (
                <li key={site}>{site}</li>
              ))}
            </ul>
          </div>
          <div>
            <p className={styles.sub}>
              Only on-demand prices are compared, per GPU-hour and in USD. Spot,
              interruptible and reserved prices are left alone, and so are GPUs
              that GRI does not cover. GRI covers H100, H200, B200, B300, A100
              and RTX 4090. The comparison is always against GRI, never against
              a market price.
            </p>
            <p className={styles.sub}>
              GRI is built from many sources, including some of these sites.
              Read how in the <Link href="/methodology">methodology</Link>.
            </p>
          </div>
        </div>
      </section>

      <section className={styles.band}>
        <div className={styles.wrap}>
          <p className="label">PRIVACY</p>
          <h2>It reads prices. It sends nothing about you.</h2>
          <p className={styles.sub}>
            Trutina reads the price table on those five pages and nothing else.
            It has no analytics and no tracking. Its only network requests go to
            the public Siliqua API to fetch GRI, and they carry no page address,
            no price you viewed and no identifier. The{" "}
            <Link href="/trutina/privacy">privacy policy</Link> lists every
            permission and why it is needed.
          </p>
        </div>
      </section>

      <div className={`${styles.wrap} ${styles.foot}`}>
        <p>GRI is signed hourly on Robinhood Chain. Not financial advice.</p>
      </div>
    </div>
  );
}
