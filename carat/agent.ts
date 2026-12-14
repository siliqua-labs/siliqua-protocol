// An agent that rents with its own wallet, on the user's computer. The key never leaves it, so the
// most an agent can ever spend is what the user sent to that wallet. The rules (budget, per job,
// vendors, GPUs, ceiling) are enforced by the Carat server, not by the chain.
// Usage: node agent.ts new
//        node --env-file=agent.env agent.ts address
//        node --env-file=agent.env agent.ts rules <budget> <per job> [ceiling] [gpus] [vendors]
//        node --env-file=agent.env agent.ts status|stop-all|resume
import { writeFileSync } from "node:fs";
import type { Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { FEE_RECIPIENT } from "./fee.ts";
import { feeOn } from "./jobs.ts";
import { BETA_PER_JOB_USDG, DEFAULT_RULES } from "./policy.ts";
import { PAY_TO as TENSORGRID_PAY_TO } from "./tensorgrid.ts";
import { PAYMENT, typedData } from "./texel.ts";

const DEFAULT_API = "https://carat-production.up.railway.app";
// The longest the server lets a vendor payment stay usable, and the time it takes to collect a fee.
const PAYMENT_SECONDS = 900;
const FEE_SECONDS = 24 * 3600;
const CLOCK_SLACK = 300;

type Message = ReturnType<typeof typedData>["message"];
type Offer = { vendor: string; allowed: boolean; refused: string[] };

export type RentRequest = { gpu: string; hours: number; sshKey: string };

export function openAgent(key: string, api = DEFAULT_API, send = fetch) {
  if (!/^0x[0-9a-fA-F]{64}$/.test(key))
    throw new Error("CARAT_AGENT_KEY must be a private key");
  const account = privateKeyToAccount(key as Hex);
  let token: string | undefined;

  async function request(path: string, method = "GET", body?: object) {
    const headers: Record<string, string> = {};
    if (body) headers["content-type"] = "application/json";
    if (token) headers.authorization = `Bearer ${token}`;
    const response = await send(api + path, {
      method,
      headers,
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(120_000),
    });
    const data = await response.json();
    return { status: response.status, data };
  }

  async function ok(path: string, method = "GET", body?: object) {
    const { status, data } = await request(path, method, body);
    if (status >= 300)
      throw new Error(`${method} ${path}: ${data.error ?? status}`);
    return data;
  }

  async function signIn() {
    if (token) {
      // The server drops old sessions; a dead one is replaced, never sent with a payment.
      if ((await request("/policy")).status !== 401) return;
      token = undefined;
    }
    const { nonce, message } = await ok("/auth/challenge", "POST", {
      address: account.address,
    });
    const signature = await account.signMessage({ message });
    ({ token } = await ok("/auth/session", "POST", {
      nonce,
      signature,
      kind: "agent",
    }));
  }

  // The typed data is built here, so the server only chooses the payee, amount, window and nonce,
  // and each of them is checked: the key signs nothing but a bounded USDG transfer.
  function signTransfer(
    asked: Message,
    payees: string[],
    most: bigint,
    validSeconds: number,
  ) {
    const now = Math.floor(Date.now() / 1000);
    if (
      asked.from.toLowerCase() !== account.address.toLowerCase() ||
      !payees.includes(asked.to.toLowerCase()) ||
      !/^\d+$/.test(asked.value) ||
      BigInt(asked.value) > most ||
      !/^\d+$/.test(asked.validBefore) ||
      Number(asked.validBefore) > now + validSeconds + CLOCK_SLACK
    )
      throw new Error(`refusing to sign: ${JSON.stringify(asked)}`);
    const data = typedData(
      {
        scheme: "exact",
        network: PAYMENT.network,
        asset: PAYMENT.asset,
        payTo: asked.to,
        amount: asked.value,
        extra: { name: "Global Dollar", version: "1" },
      },
      asked.from,
      now,
      asked.nonce,
    );
    data.message.validAfter = asked.validAfter;
    data.message.validBefore = asked.validBefore;
    return account.signTypedData(data as never);
  }

  // Cheapest allowed vendor first. Another one is tried only while nothing has been signed.
  async function rent({ gpu, hours, sshKey }: RentRequest) {
    await signIn();
    // A start with no clear answer may have a machine running and paid for. Nothing new is rented
    // until its paid time has passed, whatever the agent decides to retry.
    const { jobs } = (await ok("/jobs")) as {
      jobs: { id: number; status: string; secondsLeft: number }[];
    };
    const unclear = jobs.find(
      (job) => job.status === "unknown" && job.secondsLeft > 0,
    );
    if (unclear)
      throw new Error(
        `rental ${unclear.id} may be running: check it with the vendor, or wait ${unclear.secondsLeft} seconds`,
      );
    const { offers } = (await ok(
      `/quotes?${new URLSearchParams({ gpu, hours: String(hours) })}`,
    )) as { offers: Offer[] };
    const refused: string[] = [];
    for (const offer of offers) {
      if (!offer.allowed) {
        refused.push(`${offer.vendor}: ${offer.refused.join(", ")}`);
        continue;
      }
      const { status, data } = await request("/jobs/prepare", "POST", {
        vendor: offer.vendor,
        gpu,
        hours,
        sshKey,
      });
      if (status !== 200) {
        refused.push(`${offer.vendor}: ${data.error ?? status}`);
        continue;
      }
      const paymentSignature = await signTransfer(
        data.payment.message,
        [PAYMENT.payTo, TENSORGRID_PAY_TO],
        BETA_PER_JOB_USDG * 1_000_000n,
        PAYMENT_SECONDS,
      );
      const feeSignature = await signTransfer(
        data.fee.message,
        [FEE_RECIPIENT.toLowerCase()],
        feeOn(BigInt(data.payment.message.value)),
        hours * 3600 + FEE_SECONDS,
      );
      const started = await ok("/jobs", "POST", {
        id: data.id,
        paymentSignature,
        feeSignature,
      }).catch((error: Error) => {
        // The server says this only when nothing can be running.
        if (error.message.includes("the vendor did not start it")) throw error;
        throw new Error(
          `${error.message}. The rental may still have started: check the rentals before trying again`,
        );
      });
      return {
        vendor: offer.vendor,
        priceMicro: data.priceMicro as string,
        feeMicro: data.feeMicro as string,
        jobs: started.jobs as unknown[],
        leftMicro: started.leftMicro as string,
        skipped: refused,
      };
    }
    throw new Error(
      `nothing rented: ${refused.join("; ") || "no vendor has an offer"}`,
    );
  }

  return {
    address: account.address,
    rent,

    async status() {
      await signIn();
      const { jobs, leftMicro, stopped } = await ok("/jobs");
      for (const job of jobs as { id: number; status: string; ssh?: unknown }[])
        if (job.status === "running")
          job.ssh = (await ok(`/jobs/${job.id}/ssh`)).ssh;
      const { receipts } = await ok("/receipts");
      const { policy } = await ok("/policy");
      return { rules: policy, leftMicro, stopped, jobs, receipts };
    },

    async stop(jobId: number) {
      await signIn();
      return ok(`/jobs/${jobId}/stop`, "POST");
    },

    // For the user, never offered to the agent: it must not be able to widen its own limits.
    async saveRules(rules: typeof DEFAULT_RULES) {
      await signIn();
      return ok("/policy", "PUT", rules);
    },
    async stopAll() {
      await signIn();
      return ok("/jobs/stop-all", "POST");
    },
    async resume() {
      await signIn();
      return ok("/jobs/resume", "POST");
    },
  };
}

export const agentFromEnv = () => {
  const key = process.env.CARAT_AGENT_KEY;
  return key ? openAgent(key, process.env.CARAT_API) : undefined;
};

if (import.meta.main) {
  const [command, ...args] = process.argv.slice(2);
  if (command === "new") {
    const key = generatePrivateKey();
    // Fails if the file exists, so a funded key is never overwritten. The key is not printed.
    writeFileSync("agent.env", `CARAT_AGENT_KEY=${key}\n`, {
      flag: "wx",
      mode: 0o600,
    });
    console.log(
      `agent wallet ${privateKeyToAccount(key).address}\nkey saved in agent.env: keep it private and back it up`,
    );
  } else {
    const agent = agentFromEnv();
    if (!agent) throw new Error("run with --env-file=agent.env");
    const [budget, perJob, ceiling, gpus, vendors] = args;
    const run = {
      address: async () => agent.address,
      status: () => agent.status(),
      "stop-all": () => agent.stopAll(),
      resume: () => agent.resume(),
      rules: () => {
        if (!budget || !perJob)
          throw new Error("rules needs a budget and a per job cap in USDG");
        return agent.saveRules({
          budgetUsdg: budget,
          perJobUsdg: perJob,
          ceiling: ceiling ?? DEFAULT_RULES.ceiling,
          gpus: gpus?.split(",") ?? DEFAULT_RULES.gpus,
          vendors: vendors?.split(",") ?? DEFAULT_RULES.vendors,
        });
      },
    }[command ?? ""];
    if (!run)
      throw new Error("commands: new address rules status stop-all resume");
    console.log(JSON.stringify(await run(), null, 2));
  }
}
