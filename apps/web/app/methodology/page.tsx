import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { AttentionArt } from "../../components/AttentionArt";
import { MethodArt } from "../../components/MethodArt";
import { ReportArt, TwapArt } from "../../components/MethodologyArt";
import board from "../../components/NarrativeBoard.module.css";
import { DataTable, Notice } from "../../components/primitives";
import { ScrollReveal } from "../../components/ScrollReveal";
import { StatusChip } from "../../components/StatusChip";
import { ThreeScene } from "../../components/three/ThreeScene";
import ui from "../../components/ui.module.css";
import { getIndexes, getNarratives } from "../../lib/api/client";
import { METHODOLOGY_VERSION } from "../../lib/api/mock";
import { narrativeNames } from "../../lib/narrativeNames";
import styles from "./page.module.css";

export const metadata: Metadata = { title: "Methodology" };

// What each part of the 3D schematic stands for.
const GUIDE = [
  {
    key: "source",
    title: "Source prices",
    text: "Each burgundy stud on the upper left rim is one GPU price source that passes. The index is the median of those prices.",
  },
  {
    key: "outlier",
    title: "Filtered outliers",
    text: "A black stud is a price farther from the median than the outlier bound. It is dropped and not counted.",
  },
  {
    key: "operator",
    title: "Operators",
    text: "The buttons on the lower rim. Each operator signs its own value, and the contract stores the median.",
  },
  {
    key: "narrative",
    title: "Narrative ring (CMI)",
    text: "The segmented arc on the lower right is a separate index: five narratives plus OTHER, always 10,000 bps in total.",
  },
];

function Formula({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      className={ui.card}
      style={{ margin: "12px 0" }}
      data-block
      data-reveal="zoom"
    >
      <p className="label" style={{ margin: "0 0 8px" }}>
        {label}
      </p>
      <div style={{ overflowX: "auto" }}>
        <math display="block">{children}</math>
      </div>
    </div>
  );
}

function Steps({ items }: { items: [string, string][] }) {
  return (
    <ol className={styles.steps}>
      {items.map(([title, text]) => (
        <li key={title} data-block data-reveal="left">
          <div>
            <b>{title}</b>
            <p>{text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export default async function MethodologyPage() {
  const [{ isSample }, { days }] = await Promise.all([
    getIndexes(),
    getNarratives(),
  ]);
  const names = narrativeNames(days.find((d) => d.bps)?.bps ?? {});
  return (
    <ScrollReveal>
      <div className={`${ui.page} ${styles.top}`}>
        <div className={styles.hero}>
          <div className={styles.intro}>
            <p className="label">
              <b style={{ color: "var(--em)" }}>■</b> METHODOLOGY
            </p>
            <h1>
              Built to be recomputed
              <span style={{ color: "var(--em)" }}>.</span>
            </h1>
            <p>
              <StatusChip status={isSample ? "NOT_LIVE" : "RUNNING"} /> &nbsp;{" "}
              <span className={ui.tag}>v{METHODOLOGY_VERSION} </span>{" "}
              &nbsp;Published rules, sources and weights. Raw inputs are
              published only where source terms allow it, so not every value can
              be recomputed from public data.
            </p>
          </div>
          <figure className={styles.panel}>
            <p>
              <b>INDEX CORE · v{METHODOLOGY_VERSION}</b>
              <span>SCHEMATIC</span>
            </p>
            <ThreeScene
              kind="method"
              label="Schematic: a layered circular instrument. Source studs on its rim mark valid prices and outliers, a stepped lens leads to the median, buttons stand for the operators and a segmented arc shows the narrative split"
              className={styles.scene}
              fallback={<MethodArt step="filter" />}
            />
          </figure>
        </div>
        <ul className={styles.guide} aria-label="How to read the 3D schematic">
          {GUIDE.map(({ key, title, text }, i) => (
            <li key={key} data-key={key} style={{ "--i": i } as CSSProperties}>
              <b>{title}</b>
              <p>{text}</p>
            </li>
          ))}
        </ul>
      </div>

      <div className={`${ui.page} ${styles.rulebook}`}>
        <h3
          data-block
          data-reveal
          className={ui.h3}
          id="versions"
          style={{ marginTop: 0 }}
        >
          Versions
        </h3>
        <div className={styles.versions} data-block data-reveal>
          <DataTable caption="Version history">
            <thead>
              <tr>
                <th scope="col">Version</th>
                <th scope="col">Date (UTC)</th>
                <th scope="col">Status</th>
                <th scope="col">Change</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td data-cell="Version">
                  <span>v{METHODOLOGY_VERSION} </span>
                </td>
                <td data-cell="Date">2026-11-21</td>
                <td data-cell="Status">
                  <span data-status="Published">Published</span>
                </td>
                <td data-cell="Change">
                  <p className={styles.change}>
                    First published rules for GRI and CMI.
                  </p>
                </td>
              </tr>
              <tr>
                <td data-cell="Version">
                  <span>v{METHODOLOGY_VERSION} </span>
                </td>
                <td data-cell="Date">2026-11-26</td>
                <td data-cell="Status">
                  <span data-status="Amendment">Amendment</span>
                </td>
                <td data-cell="Change">
                  <p className={styles.change}>
                    GRI combines the filtered sources by median instead of mean.
                    Applied before mainnet, without the 14-day notice.
                  </p>
                </td>
              </tr>
            </tbody>
          </DataTable>
        </div>
        <p data-block data-reveal style={{ marginTop: 16 }}>
          Changes are announced 14 days before they take effect.
        </p>
        <div data-block data-reveal="left">
          <Notice>
            Emergency procedure: if a source goes offline suddenly, it may be
            removed at once. The change is logged separately with the reason and
            the time, and the 14-day rule is skipped for that change only.
          </Notice>
        </div>

        <h3
          data-block
          data-reveal
          className={ui.h3}
          id="gri"
          style={{ marginTop: 48 }}
        >
          GRI · GPU Rent Index
        </h3>
        <div className={styles.split}>
          <Steps
            items={[
              [
                "Unit",
                "One GPU, in USD, on-demand. No spot or interruptible prices. No long-term contract discounts.",
              ],
              ["Sample", "Every 10 minutes, one price per source."],
              [
                "Hourly value",
                "Per source, the median of its 10-minute samples in that hour. The index is the median of the source values that pass the outlier filter, rounded half up.",
              ],
              [
                "Outlier filter",
                "A source is dropped when its distance from the median exceeds the bound below.",
              ],
              [
                "Minimum",
                "At least 5 valid sources per GPU class after the filter. Fewer means no value is published for that hour and the last one is marked stale.",
              ],
              [
                "Weights",
                "Every source has weight 1 in v1. The weight function is selected by methodology version.",
              ],
              [
                "Settlement",
                "TWAP over the hours in the 24-hour window that have a print, rounded half up. Hours with no print are skipped and counted as stale. More than 6 stale hours in the window voids the market.",
              ],
              ["Stale", "An hour with no published print."],
            ]}
          />
          <div className={styles.aside}>
            <Formula label="Outlier bound (m = median, MAD = median absolute deviation)">
              <mrow>
                <mo>|</mo>
                <msub>
                  <mi>p</mi>
                  <mi>s</mi>
                </msub>
                <mo>-</mo>
                <mi>m</mi>
                <mo>|</mo>
                <mo>&gt;</mo>
                <mn>3</mn>
                <mo>×</mo>
                <mo>max</mo>
                <mo>(</mo>
                <mn>1.4826</mn>
                <mo>×</mo>
                <mi>MAD</mi>
                <mo>,</mo>
                <mn>0.01</mn>
                <mo>×</mo>
                <mi>m</mi>
                <mo>)</mo>
              </mrow>
            </Formula>
            <Formula label="TWAP (P = hours in the window with a print)">
              <mrow>
                <mi>TWAP</mi>
                <mo>=</mo>
                <mfrac>
                  <mrow>
                    <msub>
                      <mo>∑</mo>
                      <mrow>
                        <mi>h</mi>
                        <mo>∈</mo>
                        <mi>P</mi>
                      </mrow>
                    </msub>
                    <msub>
                      <mi>I</mi>
                      <mi>h</mi>
                    </msub>
                  </mrow>
                  <mrow>
                    <mo>|</mo>
                    <mi>P</mi>
                    <mo>|</mo>
                  </mrow>
                </mfrac>
              </mrow>
            </Formula>
            <TwapArt />
          </div>
        </div>

        <h3
          data-block
          data-reveal
          className={ui.h3}
          id="cmi"
          style={{ marginTop: 48 }}
        >
          CMI · Compute Mindshare Index
        </h3>
        <div className={styles.split}>
          <div>
            <Formula label="Raw weight, narrative n, day d">
              <mrow>
                <msub>
                  <mi>raw</mi>
                  <mi>n</mi>
                </msub>
                <mo>=</mo>
                <mo>∑</mo>
                <msub>
                  <mi>c</mi>
                  <mi>k</mi>
                </msub>
                <mo>·</mo>
                <msup>
                  <mi>e</mi>
                  <mrow>
                    <mo>-</mo>
                    <mi>λ</mi>
                    <mi>Δt</mi>
                  </mrow>
                </msup>
              </mrow>
            </Formula>
            <Formula label="Normalisation">
              <mrow>
                <msub>
                  <mi>CMI</mi>
                  <mi>n</mi>
                </msub>
                <mo>=</mo>
                <mn>10000</mn>
                <mo>×</mo>
                <mfrac>
                  <msub>
                    <mi>raw</mi>
                    <mi>n</mi>
                  </msub>
                  <mrow>
                    <mo>∑</mo>
                    <msub>
                      <mi>raw</mi>
                      <mi>m</mi>
                    </msub>
                  </mrow>
                </mfrac>
              </mrow>
            </Formula>
            <Steps
              items={[
                [
                  "c",
                  "Credibility of the account, from 0 to 1, built from account age, bot score and an owner-maintained tier list.",
                ],
                [
                  "Decay",
                  "Half-life 48 hours, so lambda = ln(2) / 48 h. dt is measured from the end of the UTC day. Lookback is 7 days.",
                ],
                [
                  "Label",
                  "One post counts for one narrative, the highest-scoring one. Posts below the entry threshold go to OTHER.",
                ],
                [
                  "Rounding",
                  "Largest remainder, so the five narratives and OTHER sum to exactly 10,000 bps.",
                ],
                [
                  "Zero day",
                  "A day with zero raw weight is not published and is marked stale.",
                ],
              ]}
            />
            <p data-block data-reveal style={{ fontSize: 13 }}>
              Published per post: post ID, label, bot score and model hash. Post
              text is never published.
            </p>
          </div>
          {names.length > 0 && (
            <div className={`${board.art} ${styles.aside}`}>
              <div data-block data-reveal="zoom">
                <AttentionArt names={names} />
              </div>
            </div>
          )}
        </div>

        <h3
          data-block
          data-reveal
          className={ui.h3}
          id="oracle"
          style={{ marginTop: 48 }}
        >
          Oracle report
        </h3>
        <div className={styles.split}>
          <p data-block data-reveal="left">
            Each operator signs its own value (EIP-712: index, timestamp, value,
            sources, methodology version, nonce). The contract drops values that
            deviate from the median by more than the tolerance (1%, a
            parameter), needs at least 2 values left, and stores the median.
            With 2 values, it stores their mean, rounded half up. Every
            per-operator value is emitted in an event. Late reports are accepted
            for up to 3 hours.
          </p>
          <ReportArt />
        </div>

        <h3
          data-block
          data-reveal
          className={ui.h3}
          id="limits"
          style={{ marginTop: 48 }}
        >
          Limitations
        </h3>
        <ul className={styles.limits}>
          <li data-block data-reveal style={{ "--i": 0 } as CSSProperties}>
            GRI uses provider listing prices, not executed transaction prices.
          </li>
          <li data-block data-reveal style={{ "--i": 1 } as CSSProperties}>
            Data quality differs between providers.
          </li>
          <li data-block data-reveal style={{ "--i": 2 } as CSSProperties}>
            The oracle has five operators: three run by the Siliqua team, one by
            Bell and one by Heph. The team still holds the majority, so the
            oracle is not independent yet. There is no stake and no slashing.
          </li>
          <li data-block data-reveal style={{ "--i": 3 } as CSSProperties}>
            CMI labelling is not third-party reproducible.
          </li>
          <li data-block data-reveal style={{ "--i": 4 } as CSSProperties}>
            Social platforms can limit or remove access to their data.
          </li>
        </ul>
        <p data-block data-reveal style={{ marginTop: 16 }}>
          Operators: <Link href="/oracle">Oracle</Link>.
        </p>
      </div>
    </ScrollReveal>
  );
}
