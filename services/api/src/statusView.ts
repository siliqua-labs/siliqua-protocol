import type { Pool } from "pg";
import type { Hex } from "viem";

const HOUR = 3600;
// A slot is named by the start of its hour and lands about an hour later, so a healthy newest
// value is already one to two hours old. Same limit as the watchdog.
const MAX_AGE_SECONDS = 3 * HOUR;

export type IndexRow = { indexId: Hex; first: number; latest: number };
/** Two consecutive published hours with at least one hour missing between them. */
export type GapRow = { indexId: Hex; before: number; after: number };

export type StatusIndex = {
  indexLabel: string;
  fresh: boolean;
  latestSlot: string;
  /** First published hour of the current run without a missing hour. */
  unbrokenSince: string;
  unbrokenHours: number;
  recordedSince: string;
};

export type StatusIncident = {
  firstMissing: string;
  /** null while no new value has arrived. */
  lastMissing: string | null;
  missingHours: number;
  indexLabels: string[];
};

export type StatusView = {
  indexes: StatusIndex[];
  incidents: StatusIncident[];
};

const iso = (unixSeconds: number) =>
  new Date(unixSeconds * 1000).toISOString().replace(".000Z", "Z");

export function buildStatus(
  rows: IndexRow[],
  gaps: GapRow[],
  labels: Map<string, string>,
  now: number,
): StatusView {
  const label = (indexId: string) =>
    labels.get(indexId) ?? `${indexId.slice(0, 10)}...`;
  const incidents = new Map<string, StatusIncident>();
  const addIncident = (
    indexId: Hex,
    firstMissing: number,
    lastMissing: number | null,
    missingHours: number,
  ) => {
    // Indexes that missed the same hours are one incident.
    const key = `${firstMissing}:${lastMissing}`;
    const incident = incidents.get(key) ?? {
      firstMissing: iso(firstMissing),
      lastMissing: lastMissing === null ? null : iso(lastMissing),
      missingHours,
      indexLabels: [],
    };
    incident.indexLabels.push(label(indexId));
    incidents.set(key, incident);
  };

  for (const gap of gaps) {
    addIncident(
      gap.indexId,
      gap.before + HOUR,
      gap.after - HOUR,
      (gap.after - gap.before) / HOUR - 1,
    );
  }

  const indexes = rows.map((row) => {
    const fresh = now - row.latest <= MAX_AGE_SECONDS;
    const since = gaps
      .filter((gap) => gap.indexId === row.indexId)
      .reduce((latest, gap) => Math.max(latest, gap.after), row.first);
    if (!fresh) {
      const missing = Math.floor((now - row.latest) / HOUR) - 1;
      addIncident(row.indexId, row.latest + HOUR, null, missing);
    }
    return {
      indexLabel: label(row.indexId),
      fresh,
      latestSlot: iso(row.latest),
      unbrokenSince: iso(since),
      unbrokenHours: fresh ? (row.latest - since) / HOUR + 1 : 0,
      recordedSince: iso(row.first),
    };
  });

  return {
    indexes: indexes.sort((a, b) => a.indexLabel.localeCompare(b.indexLabel)),
    incidents: [...incidents.values()]
      .sort((a, b) => b.firstMissing.localeCompare(a.firstMissing))
      .map((i) => ({ ...i, indexLabels: i.indexLabels.sort() })),
  };
}

export async function loadStatus(
  pool: Pool,
  labels: Map<string, string>,
  now: number,
): Promise<StatusView> {
  // Both queries aggregate in the database: the table grows every hour and egress is limited.
  const rows = await pool.query<{
    index_id: Hex;
    first: string;
    latest: string;
  }>(
    `select index_id, min(slot_ts)::text as first, max(slot_ts)::text as latest
       from oracle_slots group by index_id`,
  );
  const gaps = await pool.query<{
    index_id: Hex;
    prev_ts: string;
    next_ts: string;
  }>(
    `select index_id, prev_ts::text, slot_ts::text as next_ts
       from (select index_id, slot_ts,
                    lag(slot_ts) over (partition by index_id order by slot_ts) as prev_ts
               from oracle_slots) s
      where slot_ts - prev_ts > $1`,
    [HOUR],
  );
  return buildStatus(
    rows.rows.map((r) => ({
      indexId: r.index_id,
      first: Number(r.first),
      latest: Number(r.latest),
    })),
    gaps.rows.map((r) => ({
      indexId: r.index_id,
      before: Number(r.prev_ts),
      after: Number(r.next_ts),
    })),
    labels,
    now,
  );
}
