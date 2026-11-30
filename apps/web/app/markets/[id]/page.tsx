import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChartPanel } from "../../../components/ChartPanel";
import { ContractTable } from "../../../components/ContractTable";
import { LivePosition } from "../../../components/LivePosition";
import { LiveTicket } from "../../../components/LiveTicket";
import { MarketTicket } from "../../../components/MarketTicket";
import { MarketTimeline } from "../../../components/MarketTimeline";
import { PoolTanks } from "../../../components/PoolTanks";
import { PositionCards } from "../../../components/PositionCards";
import {
  Notice,
  ProbabilityBar,
  SampleTag,
  yesPercent,
} from "../../../components/primitives";
import { SceneFigure } from "../../../components/SceneFigure";
import hero from "../../../components/SceneHero.module.css";
import { ScrollReveal } from "../../../components/ScrollReveal";
import { StatusChip } from "../../../components/StatusChip";
import ui from "../../../components/ui.module.css";
import { getMarketDetail, getMarkets } from "../../../lib/api/client";
import { marketChainConfig } from "../../../lib/chain";
import { formatInt, formatUsd, formatUtc } from "../../../lib/format";
import styles from "./page.module.css";

type Params = { id: string };

const TIMELINE = [
  ["Mon 00:00", "Opens"],
  ["Wed 00:00", "Closes"],
  ["Thu 00:00", "TWAP starts"],
  ["Fri 00:00", "TWAP ends"],
  ["Fri 03:00", "Settle callable"],
] as const;

export async function generateStaticParams(): Promise<Params[]> {
  const { markets } = await getMarkets();
  return markets.map((m) => ({ id: m.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { id } = await params;
  const d = await getMarketDetail(id);
  return { title: d ? d.market.question : "Market not found" };
}

export default async function MarketPage({
  params,
}: {
  params: Promise<Params>;
}) {
  const { id } = await params;
  const d = await getMarketDetail(id);
  const chainEnv = marketChainConfig()?.chainEnv ?? null;
  if (!d) notFound();
  const { market: m } = d;
  // Base units where the market is real: whole tokens would skew the shares of small pools.
  const yes = BigInt(d.live?.yesPoolBase ?? m.yesPool);
  const no = BigInt(d.live?.noPoolBase ?? m.noPool);
  const pct = yesPercent(yes, no);
  const steps = d.timeline
    ? d.timeline.map(({ when, what }) => {
        // "2026-12-06 12:00 UTC" split at its first space.
        const [date = "", ...time] = formatUtc(when).split(" ");
        return { what, date, time: time.join(" "), at: when };
      })
    : TIMELINE.map(([when, what]) => {
        const [date = "", time = ""] = when.split(" ");
        return { what, date, time: `${time} UTC`, at: null };
      });
  return (
    <ScrollReveal>
      <div className={ui.page}>
        <Link className={ui.back} href="/markets">
          <span aria-hidden="true">←</span>
          Back to markets
        </Link>
        <div data-block data-reveal="left">
          <p className="label" style={{ marginTop: 20 }}>
            <StatusChip status={d.isSample ? "NOT_LIVE" : m.status} />{" "}
            {d.isSample ? <SampleTag /> : null}
          </p>
          <h1
            style={{ fontSize: "clamp(28px, 3.4vw, 44px)", lineHeight: 1.15 }}
          >
            {/* Odd parts are dates, which must not break at their hyphens. */}
            {m.question.split(/(\d{4}-\d{2}-\d{2})/).map((part, i) =>
              i % 2 ? (
                <span key={part} style={{ whiteSpace: "nowrap" }}>
                  {part}
                </span>
              ) : (
                part
              ),
            )}
          </h1>
        </div>
        <div data-block data-reveal style={{ marginTop: 24 }}>
          <Notice>
            <span className="label">Resolution criteria</span>
            <ul>
              <li>
                Source: 24-hour TWAP of {m.indexLabel ?? "the index"} from
                SiliquaOracle.
              </li>
              <li>
                Above the threshold is YES. Equal to the threshold falls to NO.
              </li>
              <li>
                Void with full refund if the oracle is stale for more than 6
                cumulative hours in the TWAP window.
              </li>
              <li>
                If the winning side is empty, the market is void. If the losing
                side is empty, winners get their stake back with no fee.
              </li>
            </ul>
          </Notice>
        </div>

        <h3 className={ui.h3}>Timeline (UTC)</h3>
        <MarketTimeline
          steps={steps}
          ended={m.status === "SETTLED" || m.status === "VOID"}
        />

        <div className={ui.grid2} style={{ marginTop: 32 }}>
          <div className={styles.slot} data-block data-reveal="left">
            <div
              className={ui.card}
              style={{ display: "flex", flexDirection: "column" }}
            >
              <p className="label">Pool</p>
              <ProbabilityBar yes={yes} no={no} />
              <p style={{ margin: 0 }}>
                YES {pct}% ({pct}¢) · NO {100 - pct}%
                <br />
                Pool{" "}
                {formatInt((BigInt(m.yesPool) + BigInt(m.noPool)).toString())}{" "}
                USDG · Threshold {formatUsd(m.thresholdMicroUsd)}
              </p>
              <PoolTanks
                yes={yes}
                no={no}
                feeBps={d.live?.config.feeBps ?? 200}
                symbol={d.live?.config.tokenSymbol ?? "USDG"}
                voided={m.status === "VOID"}
                winner={m.status === "SETTLED" ? m.winner : undefined}
              />
            </div>
          </div>
          <div className={styles.slot} data-block data-reveal="right">
            {d.live && m.status !== "OPEN" ? (
              <div className={ui.card}>
                <p className="label">Ticket</p>
                <p style={{ margin: 0 }}>Betting is closed for this market.</p>
              </div>
            ) : d.live ? (
              <LiveTicket
                market={m.id as `0x${string}`}
                config={d.live.config}
                cap={d.live.capBase}
                yesPool={d.live.yesPoolBase}
                noPool={d.live.noPoolBase}
              />
            ) : (
              <MarketTicket
                yesPool={m.yesPool}
                noPool={m.noPool}
                capTokens={d.perAddressCapTokens}
              />
            )}
          </div>
        </div>

        <section data-block data-reveal="zoom">
          <h3 className={ui.h3}>TWAP window</h3>
          <ChartPanel
            points={d.windowPoints}
            endAt={d.windowEndAt}
            thresholdMicroUsd={m.thresholdMicroUsd}
            caption={
              d.isSample
                ? "GRI-H100 hourly prints, TWAP window sample"
                : "Hourly prints in the TWAP window"
            }
            summary={
              d.isSample
                ? "Sample hourly prints inside a TWAP window, with the threshold."
                : "Hourly prints inside the TWAP window, with the threshold."
            }
            isSample={d.isSample}
          />
        </section>

        <section data-block data-reveal>
          <h3 className={ui.h3}>Your position</h3>
          {d.live ? (
            <LivePosition
              market={m.id as `0x${string}`}
              config={d.live.config}
            />
          ) : (
            <PositionCards />
          )}
        </section>

        <div className={hero.hero}>
          <div data-block data-reveal="left">
            <h3 className={ui.h3}>Rules and fees</h3>
            <p>
              Fee: 2% of the losing pool, taken at settlement and accrued in the
              market. Anyone can sweep it to the fee router, which splits it 50%
              buyback and burn of $SILQ, 30% treasury, 20% oracle operators. The
              router only splits. The buyback is manual. On testnet its wallet
              has a single key. On mainnet an announced multisig will execute
              it.
            </p>
            <p>
              The per-address cap and region restrictions are partial
              mitigations, not guarantees. Multiple wallets can bypass the cap,
              and region restriction is enforced in the frontend and API only.
            </p>
          </div>
          <div data-block data-reveal="right">
            <SceneFigure
              kind="fees"
              label="Fee tokens fall into a router that splits them into three stacks: 50 percent buyback and burn, 30 percent treasury, 20 percent oracle operators."
              legend={[
                ["warn", "2% fee"],
                ["main", "Buyback and burn"],
                ["ink", "Treasury"],
                ["muted", "Operators"],
              ]}
            />
          </div>
        </div>
        <div data-block data-reveal>
          <ContractTable
            caption="On-chain"
            chainEnv={chainEnv}
            rows={
              d.factory
                ? [
                    { name: "RangeMarket", address: m.id },
                    { name: "MarketFactory", address: d.factory },
                  ]
                : [
                    "RangeMarket",
                    "SiliquaOracle",
                    "MarketFactory",
                    "FeeRouter",
                  ].map((name) => ({ name, address: null }))
            }
          />
        </div>
      </div>
    </ScrollReveal>
  );
}
