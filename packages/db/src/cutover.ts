import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Pool } from "pg";

// Everything the api, relayer and indexer write about one chain (migrations 0002 to 0004). Price,
// index and CMI tables are off-chain and survive the cutover.
export const CHAIN_TABLES = [
  "oracle_reports",
  "indexer_state",
  "chain_blocks",
  "oracle_operator_values",
  "oracle_rejections",
  "oracle_slots",
  "oracle_operator_changes",
  "markets",
  "market_bets",
  "market_outcomes",
  "market_payouts",
] as const;

const TESTNET_CHAIN_ID = "46630";

export type CutoverResult = {
  rows: Record<string, number>;
  cleared: boolean;
};

/**
 * Counts the chain tables and, when `exportDir` is given, writes each one as JSON lines and then
 * empties it, all in one transaction. Without `exportDir` nothing changes.
 */
export async function cutover(
  pool: Pool,
  exportDir: string | null,
): Promise<CutoverResult> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    // A service still running would otherwise add rows between the export and the truncate.
    if (exportDir) {
      await client.query(
        `lock table ${CHAIN_TABLES.join(", ")} in access exclusive mode nowait`,
      );
    }

    // The indexer cursor is the only record of which chain these rows came from. Once mainnet is
    // indexed this must refuse, or a second run would delete mainnet data.
    const cursors = await client.query<{ name: string }>(
      "select name from indexer_state",
    );
    const foreign = cursors.rows.filter(
      (row) => row.name.split(":")[1] !== TESTNET_CHAIN_ID,
    );
    if (foreign.length > 0) {
      throw new Error(
        `refusing: indexer cursor is not for testnet ${TESTNET_CHAIN_ID}: ${foreign.map((row) => row.name).join(", ")}`,
      );
    }

    const rows: Record<string, number> = {};
    const exports: [table: string, lines: string][] = [];
    for (const table of CHAIN_TABLES) {
      // Postgres renders the JSON, so numeric(78,0) values never pass through a float.
      const result = await client.query<{ line: string }>(
        `select row_to_json(t)::text as line from ${table} t`,
      );
      rows[table] = result.rows.length;
      exports.push([table, result.rows.map((row) => `${row.line}\n`).join("")]);
    }

    const total = Object.values(rows).reduce((sum, count) => sum + count, 0);
    if (total > 0 && cursors.rows.length === 0) {
      throw new Error(
        "refusing: chain rows exist but there is no indexer cursor to tell which chain they are from",
      );
    }
    if (exportDir) {
      mkdirSync(exportDir, { recursive: true });
      for (const [table, lines] of exports) {
        // An earlier export is never overwritten.
        writeFileSync(join(exportDir, `${table}.jsonl`), lines, { flag: "wx" });
      }
      await client.query(
        `truncate table ${CHAIN_TABLES.join(", ")} restart identity`,
      );
    }
    await client.query("commit");
    return { rows, cleared: exportDir !== null };
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}
