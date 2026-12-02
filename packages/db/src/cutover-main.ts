import { fileURLToPath } from "node:url";
import pg from "pg";
import { cutover } from "./cutover.ts";

// Usage: pnpm --filter @siliqua/db cutover [--apply] [ENV_VAR_NAME]
// Without --apply it only counts. Stop the api service first (docs/mainnet-cutover.md).
// Only the variable name is ever printed, never its value.
const args = process.argv.slice(2).filter((arg) => arg !== "--");
const apply = args.includes("--apply");
const names = args.filter((arg) => arg !== "--apply");
if (names.length > 1 || names.some((name) => name.startsWith("-")))
  throw new Error("usage: cutover [--apply] [ENV_VAR_NAME]");
const variable = names[0] ?? "SUPABASE_DATABASE_URL";
const url = process.env[variable];
if (!url) throw new Error(`${variable} is not set`);

const exportDir = apply
  ? fileURLToPath(
      new URL(
        `../../../backups/testnet-chain-${new Date().toISOString().replaceAll(":", "-")}`,
        import.meta.url,
      ),
    )
  : null;

const pool = new pg.Pool({ connectionString: url, max: 1 });
try {
  const result = await cutover(pool, exportDir);
  console.info(
    JSON.stringify({
      message: result.cleared
        ? "exported and cleared"
        : "dry run, nothing changed",
      variable,
      exportDir,
      rows: result.rows,
    }),
  );
} finally {
  await pool.end();
}
