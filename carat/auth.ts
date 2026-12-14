// Wallet sign-in: the server writes the message, the wallet signs it, nothing goes on chain.
import {
  type Address,
  createPublicClient,
  defineChain,
  getAddress,
  type Hex,
  http,
  isAddress,
} from "viem";
import { createSiweMessage, generateSiweNonce } from "viem/siwe";
import { BadRequest } from "./input.ts";

const CHALLENGE_MS = 5 * 60_000;

// Chain id and public RPC from docs.robinhood.com/chain/connecting. The public RPC is rate limited.
export const chain = defineChain({
  id: 4663,
  name: "Robinhood Chain",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: {
    default: {
      http: [process.env.RPC_URL ?? "https://rpc.mainnet.chain.robinhood.com"],
    },
  },
});

export type Verify = (args: {
  address: Address;
  message: string;
  signature: Hex;
}) => Promise<boolean>;

// Through the chain, so a smart account (ERC-1271, ERC-6492) can sign as well as a plain key.
export const verifyOnChain: Verify = (args) =>
  createPublicClient({ chain, transport: http() }).verifyMessage(args);

export function walletAuth(origin: string, verify: Verify) {
  const pending = new Map<
    string,
    { address: Address; message: string; until: number }
  >();
  return {
    challenge(address: unknown) {
      if (
        typeof address !== "string" ||
        !isAddress(address, { strict: false })
      ) {
        throw new BadRequest("address must be a wallet address");
      }
      for (const [nonce, entry] of pending)
        if (entry.until < Date.now()) pending.delete(nonce);
      const nonce = generateSiweNonce();
      const message = createSiweMessage({
        address: getAddress(address),
        chainId: chain.id,
        domain: new URL(origin).host,
        uri: origin,
        nonce,
        version: "1",
        statement:
          "Sign in to Carat. This does not move funds or approve any spending.",
        expirationTime: new Date(Date.now() + CHALLENGE_MS),
      });
      pending.set(nonce, {
        address: getAddress(address),
        message,
        until: Date.now() + CHALLENGE_MS,
      });
      return { nonce, message };
    },
    // Returns the proven address. A challenge works once, whether the signature was right or not.
    async prove(
      nonce: unknown,
      signature: unknown,
    ): Promise<Address | undefined> {
      if (
        typeof nonce !== "string" ||
        typeof signature !== "string" ||
        !/^0x[0-9a-fA-F]+$/.test(signature)
      ) {
        throw new BadRequest("nonce and signature are required");
      }
      const entry = pending.get(nonce);
      pending.delete(nonce);
      if (!entry || entry.until < Date.now()) return undefined;
      const valid = await verify({
        address: entry.address,
        message: entry.message,
        signature: signature as Hex,
      });
      return valid ? entry.address : undefined;
    },
  };
}
