// Postgres with row level security; the tables are in db/migrations/0008_carat.sql.
import { createHash, randomBytes } from "node:crypto";
import pg from "pg";

export type Kind = "person" | "agent";
export type Policy = {
  budgetUsdg: string;
  perJobUsdg: string;
  ceiling: string;
  vendors: string[];
  gpus: string[];
};

// Whose rows a transaction may touch: one account's, or all of them for sign-in and the monitor.
export type Scope = number | "server";
export type Query = <Row extends pg.QueryResultRow = pg.QueryResultRow>(
  sql: string,
  values?: unknown[],
) => Promise<Row[]>;

const SESSION_MS = 7 * 24 * 60 * 60_000;

const hash = (token: string) =>
  createHash("sha256").update(token).digest("hex");

export async function policyIn(
  query: Query,
  accountId: number,
): Promise<Policy | undefined> {
  const [row] = await query<{ policy: Policy }>(
    "SELECT policy FROM policies WHERE account_id = $1",
    [accountId],
  );
  return row?.policy;
}

// `options` and `schema` are changed by the tests only.
export function openStore(url: string, schema = "carat", options?: string) {
  const pool = new pg.Pool({ connectionString: url, options, max: 4 });
  // A dropped idle connection is replaced by the pool; without a listener it ends the process.
  pool.on("error", (error) =>
    console.error("idle database connection lost", error),
  );

  async function tx<Result>(
    scope: Scope,
    run: (query: Query) => Promise<Result>,
  ): Promise<Result> {
    const client = await pool.connect();
    let broken: Error | undefined;
    // The pool listens only while a connection is idle. One that drops between two queries of a
    // transaction would otherwise end the process.
    const dropped = (error: Error) => {
      console.error("database connection lost in a transaction", error);
      broken = error;
    };
    client.on("error", dropped);
    try {
      await client.query("BEGIN");
      await client.query(
        "SELECT set_config('search_path', $1, true), set_config('carat.account', $2, true)",
        [schema, String(scope)],
      );
      const result = await run(
        async (sql, values) => (await client.query(sql, values)).rows,
      );
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK").catch((failed: Error) => {
        console.error("rollback failed", failed);
        broken = failed;
      });
      throw error;
    } finally {
      // A connection that could not roll back is closed, never reused.
      client.release(broken);
      client.off("error", dropped);
    }
  }

  const run = <Row extends pg.QueryResultRow = pg.QueryResultRow>(
    scope: Scope,
    sql: string,
    values?: unknown[],
  ) => tx(scope, (query) => query<Row>(sql, values));

  const idOf = async (address: string): Promise<number | undefined> => {
    const [row] = await run<{ id: number }>(
      "server",
      "SELECT id FROM accounts WHERE address = $1",
      [address],
    );
    return row?.id;
  };
  // Call only for an address that has proven itself with a signature.
  const account = async (address: string, kind: Kind): Promise<number> => {
    await run(
      "server",
      "INSERT INTO accounts (address, kind) VALUES ($1, $2) ON CONFLICT (address) DO NOTHING",
      [address, kind],
    );
    return (await idOf(address)) as number;
  };
  return {
    tx,
    run,
    idOf,
    account,
    // The session token is returned once; only its hash is kept. The kind is fixed at the first sign-in.
    async openSession(
      address: string,
      kind: Kind,
      ttlMs = SESSION_MS,
    ): Promise<string> {
      const id = await account(address, kind);
      const token = `qt_${randomBytes(32).toString("base64url")}`;
      await tx("server", async (query) => {
        await query("DELETE FROM sessions WHERE expires_at < now()");
        await query(
          "INSERT INTO sessions (token_hash, account_id, expires_at) VALUES ($1, $2, $3)",
          [hash(token), id, new Date(Date.now() + ttlMs)],
        );
      });
      return token;
    },
    async accountId(token: string): Promise<number | undefined> {
      const [row] = await run<{ account_id: number }>(
        "server",
        "SELECT account_id FROM sessions WHERE token_hash = $1 AND expires_at > now()",
        [hash(token)],
      );
      return row?.account_id;
    },
    async address(accountId: number): Promise<string> {
      const [row] = await run<{ address: string }>(
        accountId,
        "SELECT address FROM accounts WHERE id = $1",
        [accountId],
      );
      if (!row) throw new Error(`account ${accountId} not found`);
      return row.address;
    },
    // When the longest-lived open session of the account ends, in ms; undefined with none.
    async sessionExpiry(accountId: number): Promise<number | undefined> {
      const [row] = await run<{ ends: Date | null }>(
        "server",
        "SELECT max(expires_at) AS ends FROM sessions WHERE account_id = $1 AND expires_at > now()",
        [accountId],
      );
      return row?.ends ? new Date(row.ends).getTime() : undefined;
    },
    async closeAccountSessions(accountId: number): Promise<void> {
      await run("server", "DELETE FROM sessions WHERE account_id = $1", [
        accountId,
      ]);
    },
    async closeSession(token: string): Promise<void> {
      await run("server", "DELETE FROM sessions WHERE token_hash = $1", [
        hash(token),
      ]);
    },
    async savePolicy(accountId: number, policy: Policy): Promise<void> {
      await run(
        accountId,
        "INSERT INTO policies (account_id, policy) VALUES ($1, $2) ON CONFLICT (account_id) DO UPDATE SET policy = excluded.policy",
        [accountId, JSON.stringify(policy)],
      );
    },
    policy: (accountId: number) =>
      tx(accountId, (query) => policyIn(query, accountId)),
    async joinWaitlist(contact: string, kind: Kind): Promise<void> {
      await run(
        "server",
        "INSERT INTO waitlist (contact, kind) VALUES ($1, $2) ON CONFLICT (contact) DO NOTHING",
        [contact.toLowerCase(), kind],
      );
    },
    async waitlistCounts(): Promise<Record<Kind, number>> {
      const counts = { person: 0, agent: 0 };
      for (const row of await run<{ kind: Kind; n: number }>(
        "server",
        "SELECT kind, COUNT(*)::int AS n FROM waitlist GROUP BY kind",
      )) {
        counts[row.kind] = row.n;
      }
      return counts;
    },
    close: () => pool.end(),
  };
}

export type Store = ReturnType<typeof openStore>;
