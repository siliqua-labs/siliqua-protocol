// shortcut: SQLite in one local file. Before deploying, move to Postgres with row level security.
import { createHash, randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

export type Kind = "person" | "agent";
export type Policy = {
  budgetUsdg: string;
  perJobUsdg: string;
  ceiling: string;
  vendors: string[];
  gpus: string[];
};

const SESSION_MS = 7 * 24 * 60 * 60_000;

const hash = (token: string) =>
  createHash("sha256").update(token).digest("hex");

export function openStore(path: string) {
  const db = new DatabaseSync(path);
  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id INTEGER PRIMARY KEY, address TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id), expires_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS policies (account_id INTEGER PRIMARY KEY REFERENCES accounts(id), policy TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS waitlist (contact TEXT PRIMARY KEY, kind TEXT NOT NULL, created_at TEXT NOT NULL);
  `);
  const idOf = (address: string): number | undefined =>
    db.prepare("SELECT id FROM accounts WHERE address = ?").get(address)?.id as
      | number
      | undefined;
  // Call only for an address that has proven itself with a signature.
  const account = (address: string, kind: Kind): number => {
    db.prepare(
      "INSERT OR IGNORE INTO accounts (address, kind, created_at) VALUES (?, ?, ?)",
    ).run(address, kind, new Date().toISOString());
    return idOf(address) as number;
  };
  return {
    idOf,
    account,
    // The session token is returned once; only its hash is kept. The kind is fixed at the first sign-in.
    openSession(address: string, kind: Kind): string {
      const id = account(address, kind);
      const token = `qt_${randomBytes(32).toString("base64url")}`;
      db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(Date.now());
      db.prepare(
        "INSERT INTO sessions (token_hash, account_id, expires_at) VALUES (?, ?, ?)",
      ).run(hash(token), id, Date.now() + SESSION_MS);
      return token;
    },
    accountId(token: string): number | undefined {
      const row = db
        .prepare(
          "SELECT account_id FROM sessions WHERE token_hash = ? AND expires_at > ?",
        )
        .get(hash(token), Date.now());
      return row?.account_id as number | undefined;
    },
    address(accountId: number): string {
      const row = db
        .prepare("SELECT address FROM accounts WHERE id = ?")
        .get(accountId) as { address: string };
      return row.address;
    },
    closeSession(token: string): void {
      db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hash(token));
    },
    savePolicy(accountId: number, policy: Policy): void {
      db.prepare(
        "INSERT OR REPLACE INTO policies (account_id, policy) VALUES (?, ?)",
      ).run(accountId, JSON.stringify(policy));
    },
    policy(accountId: number): Policy | undefined {
      const row = db
        .prepare("SELECT policy FROM policies WHERE account_id = ?")
        .get(accountId);
      return row && (JSON.parse(row.policy as string) as Policy);
    },
    joinWaitlist(contact: string, kind: Kind): void {
      db.prepare(
        "INSERT OR IGNORE INTO waitlist (contact, kind, created_at) VALUES (?, ?, ?)",
      ).run(contact.toLowerCase(), kind, new Date().toISOString());
    },
    waitlistCounts(): Record<Kind, number> {
      const counts = { person: 0, agent: 0 };
      for (const row of db
        .prepare("SELECT kind, COUNT(*) AS n FROM waitlist GROUP BY kind")
        .all()) {
        counts[row.kind as Kind] = row.n as number;
      }
      return counts;
    },
    db,
    close: () => db.close(),
  };
}

export type Store = ReturnType<typeof openStore>;
