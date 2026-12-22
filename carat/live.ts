// A real rental asked for from the page: the server takes the price, the user's wallet signs
// the payment and Carat's fee, and only then is anything sent. Keys never reach this server.
import { randomBytes } from "node:crypto";
import { type FeeChain, feeData, isSignedByPayer, openFees } from "./fee.ts";
import { openHealth } from "./health.ts";
import { BadRequest } from "./input.ts";
import { NotStarted, type openJobs, Refused, type Vendor } from "./jobs.ts";
import { applyPolicy, perJobCap, startingRules } from "./policy.ts";
import { quote, toMicro } from "./quote.ts";
import type { fetchQuote } from "./service.ts";
import type { Policy, Store } from "./store.ts";
import {
  tensorgridBill,
  tensorgridOrder,
  tensorgridSsh,
  tensorgridVendor,
} from "./tensorgrid.ts";
import {
  PriceRefused,
  type Ssh,
  texelBill,
  texelOrder,
  texelReadyAt,
  texelSsh,
  texelStop,
} from "./texel.ts";

// Under the two minutes the payment signature stays valid.
const SIGN_MS = 100_000;

export function parseSshKey(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length > 800 ||
    !/^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp256) [A-Za-z0-9+/]+={0,3}( [^\r\n]*)?$/.test(
      value.trim(),
    )
  )
    throw new BadRequest("paste your public SSH key, the .pub file");
  return value.trim();
}

type Market = Awaited<ReturnType<typeof fetchQuote>>;
type Order = Awaited<ReturnType<typeof texelOrder>>;
type Seller = {
  // Stops and follows rentals from before a restart; a new one gets its start from the order.
  vendor: Vendor;
  // shortcut: whole hours, up to the most the vendor takes in one payment.
  maxHours: bigint;
  order(order: Parameters<typeof texelOrder>[0]): Promise<Order>;
  ssh(instanceId: string): Promise<Ssh | null>;
};

const signedOnly = async (): Promise<never> => {
  throw new Error("a live rental starts from a signed order only");
};

const sellers = (send: typeof fetch): Seller[] => [
  {
    vendor: {
      name: "texel",
      prepaid: true,
      start: signedOnly,
      stop: (instanceId) => texelStop(instanceId, send),
      readyAt: (instanceId) => texelReadyAt(instanceId, send),
      bill: (instanceId) => texelBill(instanceId, send),
    },
    maxHours: 24n,
    order: (order) => texelOrder(order, send),
    ssh: (instanceId) => texelSsh(instanceId, send),
  },
  {
    vendor: {
      ...tensorgridVendor(send),
      start: signedOnly,
      bill: (instanceId) => tensorgridBill(instanceId, send),
    },
    // TensorGrid allows two hours a rental.
    maxHours: 2n,
    order: (order) => tensorgridOrder(order, send),
    ssh: (instanceId) => tensorgridSsh(instanceId, send),
  },
];

// Switched by hand: Texel publishes no status, and a price is still quoted during a pause.
export const texelPaused = () => process.env.TEXEL_PAUSED === "1";

// Brief, failover rule 1: a vendor that gives no price in this time is skipped.
const READY_MS = 10_000;

class NoAnswer extends Error {}

function within<T>(ms: number, work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new NoAnswer()), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

export function openLive(
  store: Store,
  jobs: ReturnType<typeof openJobs>,
  chain: FeeChain,
  send = fetch,
  readyMs = READY_MS,
) {
  const fees = openFees(store);
  const health = openHealth(store);
  const all = sellers(send);
  const sellerOf = (name: unknown) => {
    const seller = all.find((s) => s.vendor.name === name);
    if (!seller) throw new BadRequest("unknown vendor");
    return seller;
  };

  // By order id, so nobody can replace another wallet's price. Kept in memory: an unsigned price
  // is worth nothing after a restart.
  const pending = new Map<
    string,
    {
      address: string;
      rules: Policy;
      until: number;
      gpu: string;
      hours: bigint;
      gri: Market["gri"];
      seller: Seller;
      order: Order;
      fee: ReturnType<typeof feeData>;
    }
  >();

  // The rules are judged on the price Texel asks, not on the one listed earlier.
  function judged(
    gri: Market["gri"],
    hours: bigint,
    amountMicro: bigint,
    vendor: Vendor["name"],
    rules: Policy,
  ) {
    const perHour = (amountMicro + hours - 1n) / hours;
    return quote(
      gri,
      [{ vendor, microUsdPerHour: perHour }],
      toMicro(rules.ceiling) / 100n,
      hours,
      new Date(),
    );
  }

  const collect = () => fees.collect(chain);

  // The vendor's price request is the check that it can take a payment now. Nothing is signed
  // yet, so a vendor that fails here costs the user nothing and the next offer is tried.
  async function orderWithin(
    seller: Seller,
    order: Parameters<Seller["order"]>[0],
  ) {
    const { name } = seller.vendor;
    try {
      return await within(readyMs, seller.order(order));
    } catch (error) {
      if (error instanceof PriceRefused) throw error;
      await health.record(name, "not_ready");
      console.error(`live: ${name} cannot take a rental now`, error);
      throw new Refused(
        error instanceof NoAnswer
          ? `${name} gave no price in ${readyMs / 1000} seconds`
          : `${name} gave no usable price`,
      );
    }
  }

  // Switched by hand, or paused after repeated failures.
  async function pausedVendors() {
    const paused: string[] = [];
    for (const { vendor } of all)
      if (
        (vendor.name === "texel" && texelPaused()) ||
        (await health.pausedUntil(vendor.name, Date.now())) !== null
      )
        paused.push(vendor.name);
    return paused;
  }

  return {
    vendors: all.map((s) => s.vendor),
    collect,
    pausedVendors,
    // What the status page shows: the last day of each vendor, and whether it is skipped now.
    async vendorHealth() {
      const paused = await pausedVendors();
      return (await health.summary(all.map((s) => s.vendor.name))).map(
        (entry) => ({ ...entry, paused: paused.includes(entry.vendor) }),
      );
    },

    async prepare(
      address: string,
      vendorName: unknown,
      gpu: string,
      hours: bigint,
      sshKey: string,
      market: () => Promise<Market>,
      ceiling?: string,
    ) {
      // No proof of the wallet is needed to ask a price: nothing happens until it signs. No
      // account has the id 0, so a new wallet starts with nothing spent.
      const accountId = (await store.idOf(address)) ?? 0;
      const policy = (await store.policy(accountId)) ?? startingRules(ceiling);
      const seller = sellerOf(vendorName);
      const { name } = seller.vendor;
      // Refused before anything is signed. Set while Texel itself turns x402 payments down.
      if (name === "texel" && texelPaused())
        throw new Refused("Texel payments are paused");
      if ((await health.pausedUntil(name, Date.now())) !== null)
        throw new Refused(`${name} is paused after repeated failures`);
      if (hours > seller.maxHours)
        throw new BadRequest(
          `${name} rents at most ${seller.maxHours} hours at a time`,
        );
      const { gri, quoted } = await market();
      // The listed price is judged first, so a refused rental never reaches Texel.
      const listed = applyPolicy(gpu, quoted, policy).offers.find(
        (o) => o.vendor === name,
      );
      if (!listed) throw new Refused("no offer from this vendor");
      if (!listed.allowed) throw new Refused(listed.refused.join(", "));

      const from = address;
      const order = await orderWithin(seller, {
        gpu,
        from,
        sshKey,
        minutes: Number(hours) * 60,
        // The hard limit; the check below also counts the fee and the budget.
        maxAmount: perJobCap(policy),
      });
      const { reserved } = await jobs.check(
        accountId,
        gpu,
        hours,
        judged(gri, hours, order.amountMicro, name, policy),
        name,
        policy,
      );
      const fee = feeData(from, order.amountMicro, Number(hours) * 3600);
      const id = randomBytes(16).toString("hex");
      for (const [key, entry] of pending)
        if (entry.until < Date.now()) pending.delete(key);
      pending.set(id, {
        address,
        rules: policy,
        until: Date.now() + SIGN_MS,
        gpu,
        hours,
        gri,
        seller,
        order,
        fee,
      });
      return {
        id,
        payment: order.data,
        fee,
        priceMicro: order.amountMicro,
        feeMicro: reserved - ((order.amountMicro + hours - 1n) / hours) * hours,
      };
    },

    // Returns the wallet, proven by its two signatures: the fee one is over a nonce this server
    // chose for this order, so an old signature cannot be replayed.
    async confirm(
      id: unknown,
      paymentSignature: unknown,
      feeSignature: unknown,
      signedIn?: string,
    ): Promise<string> {
      const asked = typeof id === "string" ? pending.get(id) : undefined;
      // Removed before the first await, so one price is paid once.
      if (asked) pending.delete(id as string);
      if (
        !asked ||
        asked.until < Date.now() ||
        (signedIn !== undefined && signedIn !== asked.address)
      )
        throw new Refused("this price has expired, ask again");
      const { seller, order, fee, gpu, hours, gri } = asked;
      if (
        typeof paymentSignature !== "string" ||
        typeof feeSignature !== "string" ||
        !(await isSignedByPayer(order.data, paymentSignature)) ||
        !(await isSignedByPayer(fee, feeSignature))
      )
        throw new BadRequest("both signatures must come from your wallet");
      const accountId = await store.account(asked.address, "person");
      const saved = await store.policy(accountId);
      if (!saved) await store.savePolicy(accountId, asked.rules);
      const job = await jobs
        .start(
          accountId,
          gpu,
          hours,
          judged(
            gri,
            hours,
            order.amountMicro,
            seller.vendor.name,
            saved ?? asked.rules,
          ),
          gri.valueMicroUsd,
          { ...seller.vendor, start: () => order.pay(paymentSignature) },
        )
        .catch(async (error: unknown) => {
          if (error instanceof NotStarted)
            await health.record(seller.vendor.name, "not_started");
          throw error;
        });
      await fees.add(job.id, { ...fee.message, signature: feeSignature });
      // Not awaited: the answer must not wait for the chain. The monitor retries.
      collect().catch((error) => console.error("fee collection failed", error));
      return asked.address;
    },

    async ssh(accountId: number, jobId: number) {
      const job = (await jobs.byAccount(accountId)).find(
        (j) => j.id === jobId && j.status === "running",
      );
      if (!job?.instanceId) throw new Refused("no running rental with this id");
      return sellerOf(job.vendor).ssh(job.instanceId);
    },
  };
}
