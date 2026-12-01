import Link from "next/link";
import type { Market } from "../lib/api/types";
import { formatUsd, formatUtc } from "../lib/format";
import {
  collectable,
  type Holding,
  hasStake,
  idleCollectText,
  stage,
  totals,
} from "../lib/holding";
import type { Payout } from "../lib/payouts";
import { formatUnitsText } from "../lib/tradeMath";
import { GpuChip } from "./GpuChip";
import styles from "./PortfolioBoard.module.css";
import { DataTable, ProbabilityBar } from "./primitives";
import { StatusChip } from "./StatusChip";
import ui from "./ui.module.css";

export type Position = {
  market: Market;
  holding: Holding;
  payout: Payout | undefined;
};

function nextEvent({ market, holding }: Position): string {
  if (holding.expired) return "Expired without settlement";
  if (market.status === "OPEN")
    return `Betting closes ${formatUtc(market.closesAt)}`;
  if (market.status === "CLOSED" || market.status === "SETTLING")
    return `Can settle from ${formatUtc(market.settleableFrom ?? null)}`;
  if (market.winner) return `Resolved ${market.winner}`;
  return "Market void";
}

export function PortfolioBoard({
  positions,
  decimals,
  symbol,
  busy,
  onSend,
}: {
  positions: Position[];
  decimals: number;
  symbol: string;
  busy: boolean;
  onSend: (market: Market, functionName: "claim" | "refundIfVoid") => void;
}) {
  const amount = (v: bigint) => formatUnitsText(v, decimals);
  const fmt = (v: bigint) => `${amount(v)} ${symbol}`;
  const sum = totals(positions.map((p) => p.holding));
  const inPlay = sum.yesInPlay + sum.noInPlay;
  // Newest market first, by close time: the chain read has no time of purchase. ISO strings in one
  // zone sort as text.
  const sorted = [...positions].sort((a, b) =>
    b.market.closesAt.localeCompare(a.market.closesAt),
  );

  return (
    <>
      <dl className={styles.summary}>
        <div className={styles.lead}>
          <dt className="label">In play</dt>
          <dd className={styles.figure}>
            {amount(inPlay)} <small>{symbol}</small>
          </dd>
          {inPlay > 0n ? (
            <dd className={styles.split}>
              <ProbabilityBar yes={sum.yesInPlay} no={sum.noInPlay} />
              <span>YES {fmt(sum.yesInPlay)}</span>
              <span>NO {fmt(sum.noInPlay)}</span>
            </dd>
          ) : null}
        </div>
        {(
          [
            ["Claimable", sum.claim],
            ["Refundable", sum.refund],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className={value > 0n ? styles.due : undefined}>
            <dt className="label">{label}</dt>
            <dd className={styles.figure}>
              {amount(value)} <small>{symbol}</small>
            </dd>
          </div>
        ))}
      </dl>

      <div className={styles.positions}>
        <DataTable caption={`Your positions (${positions.length})`}>
          <thead>
            <tr>
              <th scope="col">Market</th>
              <th scope="col">Position</th>
              <th scope="col">Status</th>
              <th scope="col">Collect</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((p) => {
              const { market, holding, payout } = p;
              const can = collectable(holding);
              const label = market.indexLabel ?? "Market";
              return (
                <tr
                  key={market.id}
                  className={
                    stage(holding) === "collect" ? styles.ready : undefined
                  }
                >
                  <td>
                    <div className={styles.market}>
                      <GpuChip
                        name={label.replace(/^GRI-/, "")}
                        running={
                          !holding.expired &&
                          ["OPEN", "CLOSED", "SETTLING"].includes(market.status)
                        }
                      />
                      <div>
                        <Link href={`/markets/${market.id}`}>
                          {label} &gt; {formatUsd(market.thresholdMicroUsd, 2)}
                        </Link>
                        <small>{nextEvent(p)}</small>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div className={styles.stakes}>
                      {holding.yes > 0n ? (
                        <span className={styles.yes}>
                          <b>YES</b> {fmt(holding.yes)}
                        </span>
                      ) : null}
                      {holding.no > 0n ? (
                        <span>
                          <b>NO</b> {fmt(holding.no)}
                        </span>
                      ) : null}
                      {hasStake(holding) ? null : (
                        <small className={styles.idle}>No stake left</small>
                      )}
                    </div>
                  </td>
                  <td>
                    <StatusChip status={market.status} />
                  </td>
                  <td>
                    {can.claim ? (
                      <button
                        type="button"
                        className={`${ui.btn} ${ui.primary} ${ui.small}`}
                        disabled={busy}
                        onClick={() => onSend(market, "claim")}
                      >
                        Claim {fmt(holding.claimable)}
                      </button>
                    ) : can.refund ? (
                      <button
                        type="button"
                        className={`${ui.btn} ${ui.primary} ${ui.small}`}
                        disabled={busy}
                        onClick={() => onSend(market, "refundIfVoid")}
                      >
                        Refund {fmt(holding.yes + holding.no)}
                      </button>
                    ) : payout ? (
                      <span className={styles.paid}>
                        {payout.kind === "claimed" ? "Claimed" : "Refunded"}{" "}
                        {fmt(BigInt(payout.amount))}
                      </span>
                    ) : (
                      <span className={styles.idle}>
                        {idleCollectText(holding)}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </DataTable>
      </div>
    </>
  );
}
