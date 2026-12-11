import type { Pool } from "pg";
import { type Hex, keccak256, toHex } from "viem";

const HOUR = 3600;
const REFRESH_MS = 60_000;
// Each refresh rereads this tail: an hour can finalize 3 hours late, behind a newer one, and the
// indexer can unwind recent rows after a reorg.
const REREAD_SECONDS = 6 * HOUR;

export const DEFAULT_LIMIT = 168;
export const MAX_LIMIT = 1000;

export type HistoryPoint = {
  hour: string;
  valueMicroUsd: string;
  keptCount: number;
  submittedCount: number;
  methodologyVersion: number;
};

export type HistoryResponse = {
  index: string;
  indexId: Hex;
  points: HistoryPoint[];
  /** Pass as `from` to read the next page; null when there is no more. */
  next: string | null;
};

type Slot = { ts: number; point: HistoryPoint };
type Series = { slots: Slot[]; refreshedAt: number; loading?: Promise<void> };

export const indexIdOf = (label: string): Hex => keccak256(toHex(label));

const iso = (unixSeconds: number) =>
  new Date(unixSeconds * 1000).toISOString().replace(".000Z", "Z");

/** Accepts an ISO time with a zone or unix seconds; null for anything else. */
export function parseTime(raw: string): number | null {
  if (/^\d{1,12}$/.test(raw)) return Number(raw);
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(
      raw,
    )
  )
    return null;
  const ms = Date.parse(raw);
  return Number.isNaN(ms) ? null : Math.floor(ms / 1000);
}

/**
 * Finalized values per index, held in memory. Serving from memory keeps database egress
 * independent of how many requests arrive and which ranges they ask for.
 */
export function historyStore(pool: Pool, now: () => number = Date.now) {
  const series = new Map<Hex, Series>();

  async function refresh(indexId: Hex, entry: Series): Promise<void> {
    const last = entry.slots.at(-1)?.ts;
    const since = last === undefined ? 0 : last - REREAD_SECONDS;
    const result = await pool.query<{
      slot_ts: string;
      value: string;
      kept_count: number;
      submitted_count: number;
      methodology_version: string;
    }>(
      `select slot_ts::text, value::text, kept_count, submitted_count,
              methodology_version::text
         from oracle_slots where index_id = $1 and slot_ts >= $2 order by slot_ts`,
      [indexId, since],
    );
    const fresh = result.rows.map((row) => ({
      ts: Number(row.slot_ts),
      point: {
        hour: iso(Number(row.slot_ts)),
        valueMicroUsd: row.value,
        keptCount: row.kept_count,
        submittedCount: row.submitted_count,
        methodologyVersion: Number(row.methodology_version),
      },
    }));
    entry.slots = [...entry.slots.filter((slot) => slot.ts < since), ...fresh];
    entry.refreshedAt = now();
  }

  return async function history(
    label: string,
    from: number,
    to: number,
    limit: number,
  ): Promise<HistoryResponse> {
    const indexId = indexIdOf(label);
    const entry = series.get(indexId) ?? { slots: [], refreshedAt: -Infinity };
    series.set(indexId, entry);
    if (now() - entry.refreshedAt >= REFRESH_MS) {
      // Concurrent requests share one read.
      entry.loading ??= refresh(indexId, entry).finally(() => {
        entry.loading = undefined;
      });
      await entry.loading;
    }
    const matching = entry.slots.filter((s) => s.ts >= from && s.ts < to);
    return {
      index: label,
      indexId,
      points: matching.slice(0, limit).map((s) => s.point),
      next: matching[limit] ? matching[limit].point.hour : null,
    };
  };
}
