// Public numbers about fills: Proof of Fill, the executed-price feed GRI-X and the KPI totals.
// Nothing that leaves this file names a wallet, an agent, a job, a budget or a time finer than the
// hour. An hour is published only after it has ended, so a value cannot be watched changing.
// The fee transaction shows the paying account, so it appears only for a user who turned it on.
import { getAddress } from "viem";
import type { Store } from "./store.ts";

const HOUR_MS = 3_600_000;
// Fewer fills than this in a class and hour give no value: one buyer could be told apart.
const MIN_FILLS = 3;

export type Fill = {
  gpu: string;
  vendor: string;
  startedAt: number;
  priceMicro: bigint;
  griMicro: bigint;
  team: boolean;
  // Known once the rental has ended.
  paidMicro: bigint | null;
  seconds: number | null;
  feeCollectedMicro: bigint;
  agentId: number | null;
  // Set only when the user chose to show it.
  feeTx: string | null;
};

export type Route = {
  offered: boolean;
  filled: boolean;
  failovers: number;
  team: boolean;
};

export function parseTeam(value: string): Set<string> {
  return new Set(
    value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
      .map((item) => getAddress(item).toLowerCase()),
  );
}

// Same formula as the private receipts.
const vsGriBps = (price: bigint, gri: bigint) =>
  ((price - gri) * 10_000n) / gri;
const hourOf = (ms: number) => ms - (ms % HOUR_MS);
const iso = (ms: number) => new Date(ms).toISOString().replace(".000Z", "Z");

// The middle value; of two, their mean with halves away from zero.
function median(values: bigint[]): bigint | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const high = sorted[Math.floor(sorted.length / 2)] as bigint;
  if (sorted.length % 2 === 1) return high;
  const sum = high + (sorted[sorted.length / 2 - 1] as bigint);
  return (sum + (sum < 0n ? -1n : 1n)) / 2n;
}

const closed = (fills: Fill[], now: number) =>
  fills.filter((fill) => hourOf(fill.startedAt) + HOUR_MS <= now);

export function proofs(fills: Fill[], now: number) {
  const record = (fill: Fill) => ({
    hour: iso(hourOf(fill.startedAt)),
    gpu: fill.gpu,
    vendor: fill.vendor,
    priceMicroPerHour: fill.priceMicro,
    griMicroPerHour: fill.griMicro,
    vsGriBps: vsGriBps(fill.priceMicro, fill.griMicro),
    ...(fill.feeTx && { feeTx: fill.feeTx }),
  });
  // Sorted by what is shown, so the order says nothing about who came first within an hour.
  const listed = (team: boolean) =>
    closed(fills, now)
      .filter((fill) => fill.team === team)
      .map(record)
      .sort((a, b) =>
        `${b.hour} ${a.gpu} ${a.vendor} ${a.priceMicroPerHour}`.localeCompare(
          `${a.hour} ${b.gpu} ${b.vendor} ${b.priceMicroPerHour}`,
        ),
      );
  return { fills: listed(false), teamFills: listed(true) };
}

export function grix(fills: Fill[], now: number) {
  const groups = new Map<string, Fill[]>();
  for (const fill of closed(fills, now)) {
    if (fill.team) continue;
    const key = `${iso(hourOf(fill.startedAt))} ${fill.gpu}`;
    groups.set(key, [...(groups.get(key) ?? []), fill]);
  }
  return {
    series: "GRI-X",
    minFillsPerHour: MIN_FILLS,
    points: [...groups]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, group]) => {
        const [hour, gpu] = key.split(" ") as [string, string];
        const enough = group.length >= MIN_FILLS;
        const price = enough ? median(group.map((f) => f.priceMicro)) : null;
        const gri = enough ? median(group.map((f) => f.griMicro)) : null;
        return {
          hour,
          gpu,
          priceMicroPerHour: price,
          griMicroPerHour: gri,
          vsGriBps:
            price === null || gri === null ? null : vsGriBps(price, gri),
        };
      }),
  };
}

// Totals only. The route numbers cover the hosted route, from the day it was first logged.
export function kpi(fills: Fill[], routes: Route[]) {
  const sum = (value: (fill: Fill) => bigint) =>
    fills.reduce((total, fill) => total + value(fill), 0n);
  const outside = fills.filter((fill) => !fill.team);
  const offered = routes.filter((route) => route.offered);
  const filled = offered.filter((route) => route.filled);
  return {
    agentRoutes: routes.length,
    teamRoutes: routes.filter((route) => route.team).length,
    // Fills divided by routes that had an offer under the rules, in basis points.
    fillRateBps:
      offered.length === 0
        ? null
        : Math.round((filled.length * 10_000) / offered.length),
    failoversSaved: filled.filter((route) => route.failovers > 0).length,
    fills: fills.length,
    teamFills: fills.length - outside.length,
    gpuSeconds: sum((f) => BigInt(f.seconds ?? 0)),
    usdgPaidMicro: sum((f) => f.paidMicro ?? 0n),
    feeCollectedMicro: sum((f) => f.feeCollectedMicro),
    // From the executed prices, so team fills are not in it.
    medianVsGriBps: median(
      outside.map((f) => vsGriBps(f.priceMicro, f.griMicro)),
    ),
    agents: new Set(
      fills.flatMap((f) => (f.agentId === null ? [] : [f.agentId])),
    ).size,
  };
}

const inTeam = (team: Set<string>, ...addresses: (string | null)[]) =>
  addresses.some(
    (address) => address !== null && team.has(address.toLowerCase()),
  );

// Every paid and started rental. A hosted agent's fill is a team fill when its owner is in the team.
// shortcut: reads every job on each request; add a rollup table when this is seen to be slow.
export async function loadFills(
  store: Store,
  team: Set<string>,
): Promise<Fill[]> {
  const rows = await store.run<{
    account_id: number;
    kind: string;
    address: string;
    owner_address: string | null;
    gpu: string;
    vendor: string;
    started_at: string;
    price_micro: string;
    gri_micro: string;
    paid_micro: string | null;
    vendor_seconds: number | null;
    seconds: number | null;
    collected_micro: string;
    fee_tx: string | null;
  }>(
    "server",
    `SELECT jobs.account_id, accounts.kind, accounts.address, agent_wallets.owner_address,
            jobs.gpu, jobs.vendor, jobs.started_at, jobs.price_micro, jobs.gri_micro,
            jobs.paid_micro, jobs.vendor_seconds, jobs.seconds,
            CASE WHEN fees.status = 'collected' THEN jobs.fee_micro ELSE 0 END AS collected_micro,
            CASE WHEN accounts.publish_tx OR EXISTS (
                   SELECT 1 FROM accounts owner
                    WHERE owner.address = agent_wallets.owner_address AND owner.publish_tx
                 ) THEN fees.tx END AS fee_tx
       FROM jobs
       JOIN accounts ON accounts.id = jobs.account_id
       LEFT JOIN agent_wallets ON agent_wallets.account_id = jobs.account_id
       LEFT JOIN fees ON fees.job_id = jobs.id
      WHERE jobs.status IN ('running', 'done')`,
  );
  return rows.map((row) => ({
    gpu: row.gpu,
    vendor: row.vendor,
    startedAt: Number(row.started_at),
    priceMicro: BigInt(row.price_micro),
    griMicro: BigInt(row.gri_micro),
    team: inTeam(team, row.address, row.owner_address),
    paidMicro: row.paid_micro === null ? null : BigInt(row.paid_micro),
    // The vendor's bill when it gave one, else the time until the stop.
    seconds: row.vendor_seconds ?? row.seconds,
    feeCollectedMicro: BigInt(row.collected_micro ?? 0),
    agentId: row.kind === "agent" ? row.account_id : null,
    feeTx: row.fee_tx,
  }));
}

export async function loadRoutes(
  store: Store,
  team: Set<string>,
): Promise<Route[]> {
  const rows = await store.run<{
    offered: boolean;
    filled: boolean;
    failovers: number;
    address: string;
    owner_address: string | null;
  }>(
    "server",
    `SELECT routes.offered, routes.filled, routes.failovers, accounts.address, agent_wallets.owner_address
       FROM routes
       JOIN accounts ON accounts.id = routes.account_id
       LEFT JOIN agent_wallets ON agent_wallets.account_id = routes.account_id`,
  );
  return rows.map(({ address, owner_address, ...route }) => ({
    ...route,
    team: inTeam(team, address, owner_address),
  }));
}
