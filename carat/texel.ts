// Texel over x402: each rental is paid by one signature of the user's own wallet, with no API key.
// Source: https://texel.run/docs, tried with real money on 14 Dec 2026.
// What Carat does not use of the paid minutes stays Texel credit of the user's wallet, and a
// wallet with older credit keeps running past them, so the job monitor must stop every rental.
// The instance id works as the key to the machine: never show it to anyone but its renter.
import { randomBytes } from "node:crypto";
import { NotStarted, type Vendor } from "./jobs.ts";
import { isGpuClass, TEXEL_CREDIT_MICRO_USDG, TEXEL_ID } from "./quote.ts";

const BASE_URL = "https://texel.run/api/v1";

// Seen in Texel's 402 answer and in a deposit and a rental on 14 Dec 2026.
export const PAYMENT = {
  network: "eip155:4663",
  chainId: 4663,
  asset: "0x5fc5360d0400a0fd4f2af552add042d716f1d168",
  payTo: "0x0f9ca8534fe3e2282d3e483861319381219445f0",
};

export type Price = {
  scheme: string;
  network: string;
  amount: string;
  asset: string;
  payTo: string;
  extra: { name: string; version: string };
};

// The vendor asked a price Carat will not sign. That is the rules at work, not a vendor fault.
export class PriceRefused extends Error {}

export function checkPrice(
  price: Price,
  maxAmount: bigint,
  payTo = PAYMENT.payTo,
): Price {
  if (
    price.scheme !== "exact" ||
    price.network !== PAYMENT.network ||
    price.asset.toLowerCase() !== PAYMENT.asset ||
    price.payTo.toLowerCase() !== payTo ||
    !/^\d+$/.test(price.amount) ||
    BigInt(price.amount) > maxAmount
  ) {
    throw new PriceRefused(
      `refusing to sign this price: ${JSON.stringify(price)}`,
    );
  }
  return price;
}

// EIP-3009 transfer of exactly the asked amount, usable once and for a limited time.
export function typedData(
  price: Price,
  from: string,
  nowSeconds: number,
  nonce = `0x${randomBytes(32).toString("hex")}`,
  validSeconds = 120,
) {
  return {
    domain: {
      name: price.extra.name,
      version: price.extra.version,
      chainId: PAYMENT.chainId,
      verifyingContract: price.asset,
    },
    primaryType: "TransferWithAuthorization",
    types: {
      EIP712Domain: [
        { name: "name", type: "string" },
        { name: "version", type: "string" },
        { name: "chainId", type: "uint256" },
        { name: "verifyingContract", type: "address" },
      ],
      TransferWithAuthorization: [
        { name: "from", type: "address" },
        { name: "to", type: "address" },
        { name: "value", type: "uint256" },
        { name: "validAfter", type: "uint256" },
        { name: "validBefore", type: "uint256" },
        { name: "nonce", type: "bytes32" },
      ],
    },
    message: {
      from,
      to: price.payTo,
      value: price.amount,
      validAfter: String(nowSeconds - 60),
      validBefore: String(nowSeconds + validSeconds),
      nonce,
    },
  };
}

export type TexelWallet = {
  address: string;
  sign: (data: ReturnType<typeof typedData>) => Promise<string>;
};

export type TexelRental = {
  wallet: TexelWallet;
  sshKey: string;
  minutes: number; // 10 to 1440 per payment
  maxAmount: bigint; // USDG base units; nothing above this is signed
};

export type TexelOrder = {
  gpu: string;
  from: string;
  sshKey: string;
  minutes: number;
  maxAmount: bigint;
};

const call = (send: typeof fetch, path: string, init: RequestInit = {}) =>
  send(BASE_URL + path, {
    ...init,
    headers: { "content-type": "application/json", ...init.headers },
    signal: AbortSignal.timeout(90_000),
  });

// Asks for the price. Until pay() is called, no money can move and nothing can be running.
export async function texelOrder(order: TexelOrder, send = fetch) {
  const { gpu, from, minutes, sshKey, maxAmount } = order;
  if (!isGpuClass(gpu)) throw new Error(`unknown GPU ${gpu}`);
  if (!Number.isInteger(minutes) || minutes < 10 || minutes > 1440)
    throw new Error("minutes must be a whole number from 10 to 1440");
  const body = JSON.stringify({ gpu: TEXEL_ID[gpu], minutes, sshKey });
  const asked = await call(send, "/instances", { method: "POST", body });
  const header = asked.headers.get("payment-required");
  if (asked.status !== 402 || !header)
    throw new Error(`texel gave no price (${asked.status})`);
  const offer = JSON.parse(Buffer.from(header, "base64").toString()) as {
    resource: unknown;
    accepts: Price[];
  };
  if (!offer.accepts[0]) throw new Error("texel gave no price");
  const price = checkPrice(offer.accepts[0], maxAmount);
  const data = typedData(price, from, Math.floor(Date.now() / 1000));

  return {
    amountMicro: BigInt(price.amount),
    data,
    // Throws NotStarted only when nothing can be running.
    async pay(signature: string): Promise<{ instanceId: string }> {
      const payment = {
        x402Version: 2,
        resource: offer.resource,
        accepted: price,
        payload: { signature, authorization: data.message },
      };
      const response = await call(send, "/instances", {
        method: "POST",
        body,
        headers: {
          "payment-signature": Buffer.from(JSON.stringify(payment)).toString(
            "base64",
          ),
        },
      });
      const { status } = response;
      // Texel's own words, or the reason for a refusal is lost.
      const why = response.ok ? "" : (await response.text()).slice(0, 300);
      // 503 is documented as "GPU not free, no money moves". A 4xx rejected the payment. A
      // timeout or another 5xx may have left a machine running.
      if (status === 503 || (status >= 400 && status < 500 && status !== 408))
        throw new NotStarted(`texel refused the rental (${status}): ${why}`);
      if (!response.ok)
        throw new Error(`texel rent answered ${status}: ${why}`);
      const { id } = (await response.json()) as { id?: unknown };
      if (typeof id !== "string") throw new Error("texel gave no instance id");
      return { instanceId: id };
    },
  };
}

const instancePath = (instanceId: string) =>
  `/instances/${encodeURIComponent(instanceId)}`;

export async function texelStop(instanceId: string, send = fetch) {
  const isEnded = async (response: Response) =>
    response.ok &&
    ((await response.json()) as { status?: string }).status === "ended";
  const path = instancePath(instanceId);
  const response = await call(send, `${path}/terminate`, { method: "POST" });
  if (await isEnded(response)) return;
  // Texel may have ended it first, for example when the credit ran out.
  if (await isEnded(await call(send, path))) return;
  throw new Error(`texel did not end the rental (${response.status})`);
}

export type Ssh = { user: string; host: string; port: number };

// The page shows these inside a shell command, so nothing but plain names goes through.
export function readSsh(ssh: unknown, vendor: string): Ssh | null {
  if (!ssh) return null;
  const { user, host, port } = ssh as Record<string, unknown>;
  const plain = (value: unknown) =>
    typeof value === "string" && /^[A-Za-z0-9._-]+$/.test(value);
  if (!plain(user) || !plain(host) || !Number.isInteger(port))
    throw new Error(`${vendor} gave unreadable SSH details`);
  return { user, host, port } as Ssh;
}

// Texel bills from here. Read with no key, like the rest of an x402 rental.
export async function texelReadyAt(instanceId: string, send = fetch) {
  const response = await call(send, instancePath(instanceId));
  if (!response.ok) throw new Error(`texel answered ${response.status}`);
  const { runningAt } = (await response.json()) as { runningAt?: unknown };
  if (runningAt === null || runningAt === undefined) return null;
  const at = typeof runningAt === "string" ? Date.parse(runningAt) : Number.NaN;
  if (Number.isNaN(at)) throw new Error("texel gave an unreadable start time");
  return at;
}

// What Texel took from the wallet's credits, at the current price of a credit.
export async function texelBill(instanceId: string, send = fetch) {
  const response = await call(send, instancePath(instanceId));
  if (!response.ok) throw new Error(`texel answered ${response.status}`);
  const { status, paidSeconds, creditsMicros } = (await response.json()) as {
    status?: unknown;
    paidSeconds?: unknown;
    creditsMicros?: unknown;
  };
  if (status !== "ended") return null;
  if (!Number.isInteger(paidSeconds) || !Number.isInteger(creditsMicros))
    throw new Error("texel gave an unreadable bill");
  return {
    seconds: paidSeconds as number,
    micro:
      (BigInt(creditsMicros as number) * TEXEL_CREDIT_MICRO_USDG + 500_000n) /
      1_000_000n,
  };
}

// How to reach a running machine, or null while it is not ready. The answer also holds the
// Jupyter token, which is deliberately not passed on.
export async function texelSsh(instanceId: string, send = fetch) {
  const response = await call(send, instancePath(instanceId));
  if (!response.ok) throw new Error(`texel answered ${response.status}`);
  const { ssh } = (await response.json()) as { ssh?: unknown };
  return readSsh(ssh, "texel");
}

// For a caller that holds its own wallet, such as an agent.
export function texelVendor(rental: TexelRental, send = fetch): Vendor {
  return {
    name: "texel",
    prepaid: true,

    async start(gpu) {
      const { wallet, ...rest } = rental;
      const prepare = async () => {
        const order = await texelOrder(
          { ...rest, gpu, from: wallet.address },
          send,
        );
        return { order, signature: await wallet.sign(order.data) };
      };
      const { order, signature } = await prepare().catch((error: Error) => {
        throw new NotStarted(error.message);
      });
      return order.pay(signature);
    },

    stop: (instanceId) => texelStop(instanceId, send),
    readyAt: (instanceId) => texelReadyAt(instanceId, send),
  };
}
