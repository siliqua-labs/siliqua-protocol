import type { Metadata } from "next";
import { ContractTable } from "../../components/ContractTable";
import { DataTable, Notice, SampleTag } from "../../components/primitives";
import { SceneFigure } from "../../components/SceneFigure";
import hero from "../../components/SceneHero.module.css";
import { StatusChip } from "../../components/StatusChip";
import ui from "../../components/ui.module.css";
import { getOracle } from "../../lib/api/client";
import type { OracleResponse } from "../../lib/api/types";
import { factoryOracle, marketChainConfig } from "../../lib/chain";
import { formatBpsPercent, formatUsd, formatUtc } from "../../lib/format";
import {
  isTeamOperator,
  operatorRunBy,
  sortOperators,
} from "../../lib/operators";

export const metadata: Metadata = { title: "Oracle" };

const W = 800;
const H = 220;
// Team lines share one grey, so a partner line stands out against them.
const TEAM_COLOR = "#8A8A8A";
const PARTNER_COLORS = ["#6D001A", "#111111"];

const short = (address: string) =>
  `${address.slice(0, 6)}...${address.slice(-4)}`;

const nameOf = (address: string) => operatorRunBy(address) ?? "Not named";

function RunBy({ address }: { address: string }) {
  const team = isTeamOperator(address);
  return (
    <span
      style={{
        display: "inline-block",
        padding: "2px 8px",
        border: `1px solid ${team ? "#111111" : "#6D001A"}`,
        background: team ? "#111111" : "transparent",
        color: team ? "#FFFFFF" : "#6D001A",
        fontWeight: 600,
        whiteSpace: "nowrap",
      }}
    >
      {nameOf(address)}
    </span>
  );
}

export default async function OraclePage() {
  const o = await getOracle();
  const chain = marketChainConfig();
  const oracleAddress = chain ? await factoryOracle(chain) : null;
  return (
    <div className={`${ui.page} ${hero.top}`}>
      <div className={hero.hero}>
        <div>
          <p className="label" style={{ marginTop: 0 }}>
            <b style={{ color: "var(--em)" }}>■</b> ORACLE
          </p>
          <h1>
            Who signs the print<span style={{ color: "var(--em)" }}>.</span>
          </h1>
          <p className={hero.lead}>
            Five operators sign each value. Anything more than the tolerance
            from the median is dropped.
          </p>
          <p style={{ marginTop: 20 }}>
            <StatusChip status={o ? "LIVE" : "NOT_LIVE"} />{" "}
            {o?.isSample ? <SampleTag /> : null}
          </p>
        </div>
        <SceneFigure
          kind="oracle"
          label="Schematic: five operator wedges circle a domed core on a layered instrument panel; a wedge pushed onto the dark ring turns white and is dropped"
          legend={[
            ["main", "Kept"],
            ["hollow", "Dropped"],
          ]}
        >
          <b data-when="5">5 kept</b>
          <b data-when="4">4 kept · 1 dropped</b>
        </SceneFigure>
      </div>
      <Notice>
        <span className="label">v1 trust model</span>
        <ul>
          <li>
            Five operators: three run by the Siliqua team, one by Bell and one
            by HEPH. The team still holds the majority, so this is not
            independent yet.
          </li>
          <li>
            Bell and HEPH collect prices and compute GRI on their own servers.
            Bell also runs a GPU perps venue that uses GRI.
          </li>
          <li>
            Bell provides the liquidity for that venue, so its vault takes the
            other side of trades in GRI-H100, GRI-B200 and GRI-4090. Bell
            reported a vault of about 6 USDG and no open trades of its own on 28
            December 2026.
          </li>
          <li>
            Each operator signs its own value. Values more than the tolerance
            from the median are dropped, and at least 2 must remain.
          </li>
          <li>No stake and no slashing in v1.</li>
          <li>
            A timelock with a 1 hour delay manages the operator allowlist. A 2
            of 3 Safe is its only proposer and executor, and can pause buying or
            remove an operator without the delay.
          </li>
          <li>
            Operators may not bet in markets they report on, and their wallets
            are announced.
          </li>
        </ul>
      </Notice>
      {o ? <OracleData o={o} /> : <NotConfigured />}
      <ContractTable
        caption="Contract"
        chainEnv={chain?.chainEnv ?? null}
        rows={[{ name: "SiliquaOracle", address: oracleAddress }]}
      />
      <p style={{ marginTop: 16 }}>
        Reports are signed with EIP-712 typed data. Each report carries the
        index, timestamp, value, sources, methodology version and a nonce. The
        contract rejects reused nonces and reports older than 3 hours.
      </p>
    </div>
  );
}

function NotConfigured() {
  return (
    <p style={{ marginTop: 24 }}>
      The oracle is not connected to this deployment yet, so there are no
      reports to show.
    </p>
  );
}

function OracleData({ o }: { o: OracleResponse }) {
  const tol = formatBpsPercent(o.toleranceBps).replace(".00", "");
  const listed = sortOperators(o.operators);
  const operators = listed.map((op) => op.address);
  const sample = o.isSample ? <SampleTag /> : null;
  return (
    <>
      <div style={{ marginTop: 24 }}>
        <DataTable caption={<>Operators {sample}</>}>
          <thead>
            <tr>
              <th scope="col">Run by</th>
              <th scope="col">Wallet</th>
              <th scope="col">Status</th>
              <th scope="col">Last signed report</th>
              <th scope="col">Reports, 24h</th>
            </tr>
          </thead>
          <tbody>
            {listed.map((op) => (
              <tr key={op.address}>
                <td>
                  <RunBy address={op.address} />
                </td>
                <td>{short(op.address)}</td>
                <td>{op.active ? "● on the allowlist" : "■ removed"}</td>
                <td>{formatUtc(op.lastSignedAt)}</td>
                <td>{op.reports24h}</td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      </div>

      <div style={{ marginTop: 24 }}>
        <DataTable caption={<>Recent slots {sample}</>}>
          <thead>
            <tr>
              <th scope="col">Index</th>
              <th scope="col">Slot</th>
              {operators.map((address) => (
                <th scope="col" key={address}>
                  <RunBy address={address} />
                  <br />
                  {short(address)}
                </th>
              ))}
              <th scope="col">Max gap vs median</th>
              <th scope="col">Result</th>
            </tr>
          </thead>
          <tbody>
            {o.slots.map((slot) => (
              <tr key={`${slot.indexId}-${slot.slot}`}>
                <td>{slot.indexLabel}</td>
                <td>{formatUtc(slot.slot)}</td>
                {operators.map((address) => {
                  const v = slot.values.find((x) => x.operator === address);
                  return (
                    <td key={`${slot.slot}-${address}`}>
                      {v
                        ? `${formatUsd(v.valueMicroUsd, 4)}${v.kept ? "" : " ■"}`
                        : "none"}
                    </td>
                  );
                })}
                <td>{formatBpsPercent(slot.maxGapBps)}</td>
                <td>
                  {slot.finalizedValueMicroUsd === null
                    ? "■ not finalized"
                    : `● ${formatUsd(slot.finalizedValueMicroUsd, 4)} · ${slot.keptCount} kept`}
                </td>
              </tr>
            ))}
          </tbody>
        </DataTable>
        <p style={{ fontSize: 13 }}>
          ■ next to a value: dropped for being more than {tol} from the median.
          Every operator value is on chain, dropped or not.
        </p>
      </div>

      {o.rejections.length > 0 ? (
        <div style={{ marginTop: 24 }}>
          <DataTable caption={<>Rejected reports {sample}</>}>
            <thead>
              <tr>
                <th scope="col">Index</th>
                <th scope="col">Slot</th>
                <th scope="col">Signer</th>
                <th scope="col">Reason</th>
                <th scope="col">Seen</th>
              </tr>
            </thead>
            <tbody>
              {o.rejections.map((r) => (
                <tr key={`${r.slot}-${r.operator}-${r.at}-${r.reason}`}>
                  <td>{r.indexLabel}</td>
                  <td>{formatUtc(r.slot)}</td>
                  <td>
                    {short(r.operator)}
                    {operatorRunBy(r.operator)
                      ? ` (${operatorRunBy(r.operator)})`
                      : ""}
                  </td>
                  <td>{r.reason}</td>
                  <td>{formatUtc(r.at)}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
      ) : null}

      <Spread o={o} operators={operators} tol={tol} />
    </>
  );
}

function Spread({
  o,
  operators,
  tol,
}: {
  o: OracleResponse;
  operators: string[];
  tol: string;
}) {
  // Oldest slot on the left; the axis spans +/-1.6x the tolerance.
  const slots = [...o.slots].reverse();
  const span = o.toleranceBps * 1.6;
  const y = (bps: number) =>
    H / 2 - (Math.max(-span, Math.min(span, bps)) / span) * (H / 2);
  const last = Math.max(slots.length - 1, 1);
  const partners = operators.filter((address) => !isTeamOperator(address));
  const colorOf = (address: string) =>
    isTeamOperator(address)
      ? TEAM_COLOR
      : PARTNER_COLORS[partners.indexOf(address) % PARTNER_COLORS.length];
  return (
    <>
      <h3 className={ui.h3}>Operator spread, latest {slots.length} slots</h3>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        role="img"
        aria-label={`Each operator deviation from the slot median. Contract tolerance is ${tol}.`}
        style={{ fontFamily: "var(--font-mono), monospace" }}
      >
        {[o.toleranceBps, -o.toleranceBps].map((t) => (
          <g key={t}>
            <line
              x1={40}
              x2={780}
              y1={y(t)}
              y2={y(t)}
              stroke="#6D001A"
              strokeDasharray="3 4"
            />
            <text x={4} y={y(t) + 4} fill="#6D001A" fontSize={11}>
              {t > 0 ? "+" : "-"}
              {tol}
            </text>
          </g>
        ))}
        <line x1={40} x2={780} y1={y(0)} y2={y(0)} stroke="#E8E8E8" />
        {operators.map((address) => (
          <polyline
            key={address}
            fill="none"
            stroke={colorOf(address)}
            strokeWidth={1.5}
            points={slots
              .flatMap((slot, i) => {
                const v = slot.values.find((x) => x.operator === address);
                if (!v) return [];
                const x = (40 + (i / last) * 740).toFixed(0);
                return [`${x},${y(v.deviationBps).toFixed(1)}`];
              })
              .join(" ")}
          />
        ))}
      </svg>
      <p style={{ fontSize: 13 }}>
        <b style={{ color: TEAM_COLOR }}>■</b> Siliqua{" "}
        {partners.map((address) => (
          <span key={address}>
            <b style={{ color: colorOf(address) }}>■</b> {nameOf(address)}{" "}
          </span>
        ))}
        One line per operator; team lines often overlap. Dotted lines mark the
        contract tolerance ({tol}, a parameter).
      </p>
    </>
  );
}
