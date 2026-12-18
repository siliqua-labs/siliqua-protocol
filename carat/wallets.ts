// Agent wallets held by this server, for hosted `route`. The key and the saved session grant are
// sealed with AES-256-GCM under a master key from the environment, bound to the account they
// belong to, so a row copied to another account does not open. A key is opened only for the
// moment it signs and is never logged or cached.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import type { Store } from "./store.ts";

const PREFIX = "v1";

export function parseMasterKey(value: string | undefined): Buffer {
  const key = value ? Buffer.from(value, "base64") : Buffer.alloc(0);
  if (key.length !== 32)
    throw new Error("CARAT_WALLET_KEY must be 32 bytes, base64 encoded");
  return key;
}

export function openWallets(store: Store, master: Buffer) {
  const aad = (accountId: number, field: string) =>
    Buffer.from(`carat-wallet:${accountId}:${field}`);

  function seal(plain: string, accountId: number, field: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", master, iv);
    cipher.setAAD(aad(accountId, field));
    const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
    return [PREFIX, iv, cipher.getAuthTag(), body]
      .map((part) =>
        typeof part === "string" ? part : part.toString("base64url"),
      )
      .join(".");
  }

  function open(sealed: string, accountId: number, field: string): string {
    const [prefix, iv, tag, body] = sealed.split(".");
    if (prefix !== PREFIX || !iv || !tag || !body)
      throw new Error(`wallet ${field} for account ${accountId} is malformed`);
    const decipher = createDecipheriv(
      "aes-256-gcm",
      master,
      Buffer.from(iv, "base64url"),
    );
    decipher.setAAD(aad(accountId, field));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(body, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  }

  const rowOf = async (accountId: number) => {
    const [row] = await store.run<{
      key_enc: string;
      session_enc: string | null;
      owner_address: string;
    }>("server", "SELECT * FROM agent_wallets WHERE account_id = $1", [
      accountId,
    ]);
    return row;
  };

  return {
    // One wallet per owner address. Returns the public address only.
    async create(ownerAddress: string): Promise<string> {
      const owner = ownerAddress.toLowerCase();
      const [existing] = await store.run<{ address: string }>(
        "server",
        "SELECT accounts.address FROM agent_wallets JOIN accounts ON accounts.id = agent_wallets.account_id WHERE owner_address = $1",
        [owner],
      );
      if (existing) return existing.address;
      const key = generatePrivateKey();
      const { address } = privateKeyToAccount(key);
      const accountId = await store.account(address, "agent");
      await store.run(
        "server",
        "INSERT INTO agent_wallets (account_id, owner_address, key_enc) VALUES ($1, $2, $3)",
        [accountId, owner, seal(key, accountId, "key")],
      );
      return address;
    },

    async accountOf(ownerAddress: string): Promise<number | undefined> {
      const [row] = await store.run<{ account_id: number }>(
        "server",
        "SELECT account_id FROM agent_wallets WHERE owner_address = $1",
        [ownerAddress.toLowerCase()],
      );
      return row?.account_id;
    },

    async key(accountId: number): Promise<Hex> {
      const row = await rowOf(accountId);
      if (!row) throw new Error(`account ${accountId} has no hosted wallet`);
      return open(row.key_enc, accountId, "key") as Hex;
    },

    async saveSession(accountId: number, session: string): Promise<void> {
      await store.run(
        "server",
        "UPDATE agent_wallets SET session_enc = $1 WHERE account_id = $2",
        [seal(session, accountId, "session"), accountId],
      );
    },

    async session(accountId: number): Promise<string | undefined> {
      const row = await rowOf(accountId);
      return row?.session_enc
        ? open(row.session_enc, accountId, "session")
        : undefined;
    },
  };
}
