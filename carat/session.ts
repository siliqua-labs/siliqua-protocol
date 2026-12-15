// Session keys on the user's own smart account, through Alchemy. The server holds only the Alchemy
// key, which must not reach users, so it offers these few operations instead of a raw proxy. Every
// one still needs the owner's or the session key's signature, and the account pays its own gas.
import { type Address, type Hex, toHex } from "viem";
import { BadRequest, parseAddress, parseAmount } from "./input.ts";
import { toMicro } from "./quote.ts";
import { CHAIN_ID, usdgTransfer } from "./session-call.ts";
import { PAYMENT } from "./texel.ts";

// Beta limits, the same total as the default rules.
const MOST_USDG = 100n;
const MOST_DAYS = 30;

const hex = (value: unknown, name: string, most = 4000): Hex => {
  if (
    typeof value !== "string" ||
    value.length > most ||
    !/^0x[0-9a-fA-F]+$/.test(value)
  )
    throw new BadRequest(`${name} must be hex`);
  return value as Hex;
};

function permissions(value: unknown) {
  if (value === undefined) return undefined;
  const session = value as { id?: unknown; authorization?: unknown };
  return {
    permissions: {
      sessionId: hex(session?.id, "session.id", 80),
      signature: hex(session?.authorization, "session.authorization"),
    },
  };
}

export function openSessions(apiKey: string, send = fetch) {
  async function rpc<T>(method: string, params: unknown): Promise<T> {
    const response = await send(`https://api.g.alchemy.com/v2/${apiKey}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: [params] }),
      signal: AbortSignal.timeout(60_000),
    });
    const { result, error } = (await response.json()) as {
      result?: T;
      error?: { message: string };
    };
    if (error || result === undefined) {
      // The key is in the URL, never in what is shown or logged.
      const why = String(error?.message ?? response.status).replaceAll(
        apiKey,
        "[key]",
      );
      console.error(`${method} failed: ${why}`);
      throw new BadRequest(`the account service refused: ${why}`);
    }
    return result;
  }

  async function accountOf(owner: Address): Promise<Address> {
    const { accountAddress } = await rpc<{ accountAddress: Address }>(
      "wallet_requestAccount",
      { signerAddress: owner },
    );
    return accountAddress;
  }

  return {
    async account(body: Record<string, unknown> | null) {
      return { account: await accountOf(parseAddress(body?.owner)) };
    },

    // The owner signs what comes back; until then nothing exists.
    async grant(body: Record<string, unknown> | null) {
      const owner = parseAddress(body?.owner);
      const agent = parseAddress(body?.agent);
      const limit = toMicro(parseAmount(body?.limitUsdg, "limit"));
      const days = Number(body?.days);
      if (limit > MOST_USDG * 1_000_000n)
        throw new BadRequest(`limit must be at most ${MOST_USDG} USDG`);
      if (!Number.isInteger(days) || days < 1 || days > MOST_DAYS)
        throw new BadRequest(`days must be 1 to ${MOST_DAYS}`);
      const account = await accountOf(owner);
      const expiresAt = Math.floor(Date.now() / 1000) + days * 86_400;
      const made = await rpc<{
        sessionId: string;
        signatureRequest: { data: object };
      }>("wallet_createSession", {
        account,
        chainId: toHex(CHAIN_ID),
        expirySec: expiresAt,
        key: { publicKey: agent, type: "secp256k1" },
        permissions: [
          {
            type: "erc20-token-transfer",
            data: { address: PAYMENT.asset, allowance: toHex(limit) },
          },
        ],
      });
      return {
        account,
        sessionId: made.sessionId,
        request: made.signatureRequest.data,
        expiresAt,
      };
    },

    async prepare(body: Record<string, unknown> | null) {
      const owner = parseAddress(body?.owner);
      const to = parseAddress(body?.to);
      // USDG in base units, or ETH in wei. A session key may only move USDG.
      const eth = body?.amountWei !== undefined;
      const name = eth ? "amountWei" : "amountMicro";
      const amount = body?.[name];
      if (typeof amount !== "string" || !/^[1-9]\d{0,20}$/.test(amount))
        throw new BadRequest(`${name} must be a positive whole number`);
      if (eth && body?.session !== undefined)
        throw new BadRequest("only the owner can move ETH");
      return rpc("wallet_prepareCalls", {
        from: await accountOf(owner),
        chainId: toHex(CHAIN_ID),
        calls: [
          eth
            ? { to, data: "0x", value: toHex(BigInt(amount)) }
            : usdgTransfer(to, BigInt(amount)),
        ],
        capabilities: permissions(body?.session),
      });
    },

    async submit(body: Record<string, unknown> | null) {
      const prepared = body?.prepared as { type?: unknown; data?: unknown };
      if (
        prepared?.type !== "user-operation-v070" ||
        typeof prepared.data !== "object"
      )
        throw new BadRequest("prepared must be the operation from prepare");
      const sent = await rpc<{ preparedCallIds?: string[]; id?: string }>(
        "wallet_sendPreparedCalls",
        {
          type: prepared.type,
          data: prepared.data,
          chainId: toHex(CHAIN_ID),
          signature: {
            type: "secp256k1",
            data: hex(body?.signature, "signature", 200),
          },
          capabilities: permissions(body?.session),
        },
      );
      return { id: sent.preparedCallIds?.[0] ?? sent.id };
    },

    async status(id: string | null) {
      const { status, receipts } = await rpc<{
        status: number;
        receipts?: { transactionHash: string }[];
      }>("wallet_getCallsStatus", hex(id, "id", 200));
      return {
        state: status === 100 ? "pending" : status === 200 ? "done" : "failed",
        transaction: receipts?.[0]?.transactionHash,
      };
    },
  };
}
