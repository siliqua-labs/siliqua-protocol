import type { Metadata } from "next";
import { HeroFacts } from "../../components/HeroFacts";
import { MarketList } from "../../components/MarketList";
import { Notice } from "../../components/primitives";
import { SceneFigure } from "../../components/SceneFigure";
import styles from "../../components/SceneHero.module.css";
import ui from "../../components/ui.module.css";
import { getMarkets } from "../../lib/api/client";

export const metadata: Metadata = { title: "Markets" };

// How one market runs, from the first stake to the result.
const RULES: [string, string][] = [
  [
    "Bet",
    "Pick YES or NO until betting closes, 24 hours before the measured window.",
  ],
  ["Measure", "The index is averaged over the 24 hours of the window (TWAP)."],
  ["Resolve", "Above the threshold is YES. Equal or below is NO."],
  [
    "Void",
    "More than 6 stale hours in the window voids the market and refunds every stake.",
  ],
];

export default async function MarketsPage() {
  const { markets, isSample } = await getMarkets();
  return (
    <div className={`${ui.page} ${styles.top}`}>
      <div className={styles.hero}>
        <div>
          <h1>
            Markets<span style={{ color: "var(--em)" }}>.</span>
          </h1>
          <p className={styles.lead}>
            Predict whether GPU rent finishes above its threshold.
          </p>
          <HeroFacts items={RULES} />
        </div>
        <SceneFigure
          kind="market"
          label="Schematic: a layered prediction panel with two GPU dies, a TWAP line that is burgundy above its threshold and white below it, and a gauge that follows the line"
          legend={[
            ["main", "Above threshold"],
            ["ink", "Below threshold"],
          ]}
        />
      </div>
      <div style={{ marginTop: 24 }}>
        {isSample ? (
          <Notice>
            <h2 style={{ fontSize: "clamp(28px, 5vw, 44px)" }}>
              Markets are unavailable
              <span style={{ color: "var(--em)" }}>.</span>
            </h2>
            <p style={{ margin: "12px 0 0", color: "var(--tx)" }}>
              The live markets could not be loaded. Everything below is sample
              data.
            </p>
          </Notice>
        ) : null}
      </div>
      <MarketList markets={markets} isSample={isSample} />
    </div>
  );
}
