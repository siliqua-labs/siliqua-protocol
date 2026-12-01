import type { Metadata } from "next";
import { HeroFacts } from "../../components/HeroFacts";
import { LivePortfolio } from "../../components/LivePortfolio";
import { PortfolioView } from "../../components/PortfolioView";
import { SceneFigure } from "../../components/SceneFigure";
import hero from "../../components/SceneHero.module.css";
import ui from "../../components/ui.module.css";
import { getPortfolioData } from "../../lib/api/client";
import styles from "./page.module.css";

export const metadata: Metadata = { title: "Portfolio" };
export const revalidate = 60;

// What can happen to a stake, in the words of the market states.
const OUTCOMES: [string, string][] = [
  ["Open", "Your stake sits in the YES or NO pool until betting closes."],
  [
    "Settled",
    "Winners claim their stake and a share of the losing pool, after the fee.",
  ],
  ["Void", "Every stake is refunded in full."],
];

export default async function PortfolioPage() {
  const data = await getPortfolioData();
  return (
    <div className={`${ui.page} ${hero.top}`}>
      <div className={`${hero.hero} ${styles.layout}`}>
        <div className={styles.intro}>
          <h1>
            Portfolio<span style={{ color: "var(--em)" }}>.</span>
          </h1>
          <p className={hero.lead}>
            Every stake you hold in the GPU rent markets, and what you can
            collect from it.
          </p>
          <HeroFacts items={OUTCOMES} />
        </div>
        <SceneFigure
          kind="portfolio"
          label="Schematic: a layered portfolio panel with a moving burgundy screen, two rows of burgundy and black dots for the YES and NO sides, and a note that a void market refunds every stake"
          legend={[
            ["main", "YES position"],
            ["ink", "NO position"],
          ]}
        />
        <div className={styles.content}>
          {data.isSample ? (
            <PortfolioView />
          ) : (
            <LivePortfolio
              markets={data.markets}
              config={data.config}
              apiUrl={data.apiUrl}
            />
          )}
        </div>
      </div>
    </div>
  );
}
