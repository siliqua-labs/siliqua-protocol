// A fresh Carat schema in the local Postgres for each store, read as carat_app so that row level
// security applies. `docker compose up -d` first; the schemas are dropped when the file is done.
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { after } from "node:test";
import pg from "pg";
import { openStore, type Store } from "./store.ts";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("set DATABASE_URL to a local Postgres");
if (!["127.0.0.1", "localhost"].includes(new URL(url).hostname))
  throw new Error(
    "the tests create and drop schemas: DATABASE_URL must be local",
  );

const migration = [
  "0008_carat.sql",
  "0009_carat_vendor_failures.sql",
  "0010_carat_agent_wallets.sql",
  "0011_carat_route_log.sql",
]
  .map((file) =>
    readFileSync(new URL(`../db/migrations/${file}`, import.meta.url), "utf8"),
  )
  .join("\n");
const made: { store: Store; schema: string }[] = [];

async function admin(sql: string): Promise<void> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    // Test files run at the same time and roles are shared by the whole server.
    await client.query("SELECT pg_advisory_lock(7424003)");
    await client.query(sql);
  } finally {
    await client.end();
  }
}

export async function testStore(): Promise<Store> {
  const schema = `carat_test_${randomBytes(6).toString("hex")}`;
  await admin(
    migration.replace(/(schema |search_path to )carat\b/g, `$1${schema}`),
  );
  const store = openStore(url as string, schema, "-c role=carat_app");
  made.push({ store, schema });
  return store;
}

after(async () => {
  for (const { store, schema } of made) {
    await store.close();
    await admin(`DROP SCHEMA ${schema} CASCADE`);
  }
});
