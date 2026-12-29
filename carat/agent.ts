// An agent that rents with its own wallet, on the user's computer. The key never leaves it, so the
// most an agent can ever spend is what the user sent to that wallet, plus the total limit of a
// session on the user's smart account, which the account enforces on chain until it expires.
// The rules (budget, per job, vendors, GPUs, ceiling) are enforced by the Carat server.
// Usage: node agent.ts new|address|status|stop-all|resume
//        node agent.ts session <code>                         the code the Carat page gave
//        node agent.ts rules <budget> <per job> [ceiling] [gpus] [vendors]
//        node agent.ts withdraw <address>
//        node agent.ts route <gpu> <hours> <public key file>   spends money; "rent" fails where route quotes
//        node agent.ts receipt | stop <rental>
//        node agent.ts uncia up|status|down                    see uncia.ts; "up" spends money
// The key is read from CARAT_AGENT_KEY, or else from the file that "new" wrote.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  type Address,
  createPublicClient,
  createWalletClient,
  formatUnits,
  type Hex,
  http,
  isAddress,
  parseAbi,
  zeroAddress,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { chain } from "./auth.ts";
import { FEE_RECIPIENT } from "./fee.ts";
import { feeOn } from "./jobs.ts";
import { BETA_PER_JOB_USDG, DEFAULT_RULES } from "./policy.ts";
import { hashOfTransfer } from "./session-call.ts";
import { PAY_TO as TENSORGRID_PAY_TO } from "./tensorgrid.ts";
import { PAYMENT, typedData } from "./texel.ts";
import { runUncia } from "./uncia.ts";

const DEFAULT_API = "https://siliqua.tech/carat-api";
// The longest the server lets a vendor payment stay usable, and the time it takes to collect a fee.
const PAYMENT_SECONDS = 900;
const FEE_SECONDS = 24 * 3600;
const CLOCK_SLACK = 300;

type Message = ReturnType<typeof typedData>["message"];
type Offer = {
  vendor: string;
  allowed: boolean;
  refused: string[];
  ratioBps: string;
};
// Tighter than the saved rules, for one rental. They can never widen them.
type Limits = { maxMicro: bigint; ceilingBps: bigint };

export type RentRequest = { gpu: string; hours: number; sshKey: string };

// Money the agent may take from its owner when a rental needs more than its wallet holds.
export type Funds = {
  pull(needMicro: bigint): Promise<void>;
  state(): Promise<object>;
};

export function openAgent(
  key: string,
  api = DEFAULT_API,
  send = fetch,
  funds?: Funds,
  retryMs = 2_000,
) {
  if (!/^0x[0-9a-fA-F]{64}$/.test(key))
    throw new Error("CARAT_AGENT_KEY must be a private key");
  const account = privateKeyToAccount(key as Hex);
  let token: string | undefined;

  // The server is away for a few seconds when it restarts, and the proxy then answers with a page
  // of its own. Everything is asked again but the request that pays for a rental.
  async function request(path: string, method = "GET", body?: object) {
    for (let tries = 0; ; tries++) {
      try {
        return await requestOnce(path, method, body);
      } catch (error) {
        const pays = method === "POST" && path === "/jobs";
        if (pays || tries === 3) throw error;
        await new Promise((done) => setTimeout(done, retryMs * 2 ** tries));
      }
    }
  }

  async function requestOnce(path: string, method: string, body?: object) {
    const headers: Record<string, string> = {};
    if (body) headers["content-type"] = "application/json";
    if (token) headers.authorization = `Bearer ${token}`;
    const response = await send(api + path, {
      method,
      headers,
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(120_000),
    });
    const data = await response.json().catch(() => {
      throw new Error(
        `${method} ${path}: the server answered ${response.status} without a reason`,
      );
    });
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
  async function rent({ gpu, hours, sshKey }: RentRequest, limits?: Limits) {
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
    // Vendors that were asked and said no, as opposed to offers the rules left out.
    let failovers = 0;
    for (const offer of offers) {
      if (!offer.allowed) {
        refused.push(`${offer.vendor}: ${offer.refused.join(", ")}`);
        continue;
      }
      if (limits && BigInt(offer.ratioBps) > limits.ceilingBps) {
        refused.push(
          `${offer.vendor}: ${Number(offer.ratioBps) / 10_000}x GRI is above your ceiling`,
        );
        continue;
      }
      const { status, data } = await request("/jobs/prepare", "POST", {
        vendor: offer.vendor,
        gpu,
        hours,
        sshKey,
      });
      if (status !== 200) {
        failovers++;
        refused.push(`${offer.vendor}: ${data.error ?? status}`);
        continue;
      }
      const total =
        BigInt(data.payment.message.value) + BigInt(data.fee.message.value);
      if (limits && total > limits.maxMicro) {
        refused.push(
          `${offer.vendor}: ${formatUnits(total, 6)} USDG with the fee is above your budget`,
        );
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
      // Only after both amounts passed the checks above, so the server cannot choose what is pulled.
      await funds?.pull(total);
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
        ratioBps: Number(offer.ratioBps),
        priceMicro: data.priceMicro as string,
        feeMicro: data.feeMicro as string,
        jobs: started.jobs as unknown[],
        leftMicro: started.leftMicro as string,
        skipped: refused,
        failovers,
      };
    }
    throw new Error(
      `nothing rented: ${refused.join("; ") || "no vendor has an offer"}`,
    );
  }

  return {
    address: account.address,
    rent,

    // Like `rent`, but with no offer left the best quote comes back and nothing is bought.
    async route(wanted: RentRequest) {
      try {
        return { routed: true, ...(await rent(wanted)) };
      } catch (error) {
        if (
          !(
            error instanceof Error && error.message.startsWith("nothing rented")
          )
        )
          throw error;
        const query = new URLSearchParams({
          gpu: wanted.gpu,
          hours: String(wanted.hours),
        });
        return {
          routed: false,
          reason: error.message,
          quote: await ok(`/quotes?${query}`),
        };
      }
    },

    async receipts() {
      await signIn();
      return ok("/receipts");
    },

    async status() {
      await signIn();
      const { jobs, leftMicro, stopped } = await ok("/jobs");
      for (const job of jobs as { id: number; status: string; ssh?: unknown }[])
        if (job.status === "running")
          job.ssh = (await ok(`/jobs/${job.id}/ssh`)).ssh;
      const { receipts } = await ok("/receipts");
      const { policy } = await ok("/policy");
      return {
        rules: policy,
        leftMicro,
        stopped,
        jobs,
        receipts,
        funds: await funds?.state(),
      };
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

const TOKEN = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
  "function decimals() view returns (uint8)",
  "function transfer(address to, uint256 value) returns (bool)",
]);

type Reader = Pick<
  ReturnType<typeof createPublicClient>,
  "readContract" | "getBalance" | "waitForTransactionReceipt"
>;
type Send = (to: Address, value: bigint) => Promise<Hex>;

// Sends all USDG of the agent wallet back. A plain transfer, so the wallet needs a little ETH.
export async function withdraw(
  owner: Address,
  to: string,
  reader: Reader,
  send: Send,
) {
  // A mixed case address must have a correct checksum: a mistyped one cannot be taken back.
  if (!isAddress(to) || to === zeroAddress || to === owner)
    throw new Error("give the address that should receive the USDG");
  const token = { address: PAYMENT.asset as Address, abi: TOKEN } as const;
  const [value, decimals, eth] = await Promise.all([
    reader.readContract({
      ...token,
      functionName: "balanceOf",
      args: [owner],
    }),
    reader.readContract({ ...token, functionName: "decimals" }),
    reader.getBalance({ address: owner }),
  ]);
  if (value === 0n) throw new Error("this wallet holds no USDG");
  if (eth === 0n)
    throw new Error(
      `send a little ETH on Robinhood Chain to ${owner} to pay the gas, then try again`,
    );
  const hash = await send(to, value);
  const receipt = await reader.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success")
    throw new Error(`the transfer reverted: ${hash}`);
  return {
    sent: `${formatUnits(value, decimals)} USDG`,
    to,
    transaction: hash,
  };
}

export type Session = {
  owner: Address;
  account: Address;
  sessionId: Hex;
  authorization: Hex;
};

// The Carat page hands the session over as one string. It holds no key.
export function parseSession(code: string): Session {
  let session: Partial<Session> = {};
  try {
    session = JSON.parse(Buffer.from(code, "base64url").toString("utf8"));
  } catch {
    // Reported below with the same words as a code that lacks a field.
  }
  const { owner, account, sessionId, authorization } = session;
  if (
    !owner ||
    !isAddress(owner) ||
    !account ||
    !isAddress(account) ||
    !/^0x[0-9a-fA-F]+$/.test(sessionId ?? "") ||
    !/^0x[0-9a-fA-F]+$/.test(authorization ?? "")
  )
    throw new Error(
      "that is not a session code: copy it again from the Carat page",
    );
  return { owner, account, sessionId, authorization } as Session;
}

// Takes from the user's smart account only what the wallet is short of. The account refuses
// anything above the session limit, or after it expires.
export function sessionFunds(
  key: Hex,
  session: Session,
  reader: Reader,
  api = DEFAULT_API,
  send = fetch,
  wait = 2000,
): Funds {
  const signer = privateKeyToAccount(key);
  const token = { address: PAYMENT.asset as Address, abi: TOKEN } as const;
  const balanceOf = (who: Address) =>
    reader.readContract({ ...token, functionName: "balanceOf", args: [who] });
  const usdg = async (value: bigint) =>
    `${formatUnits(value, await reader.readContract({ ...token, functionName: "decimals" }))} USDG`;

  async function ask(path: string, body?: object) {
    const response = await send(api + path, {
      method: body ? "POST" : "GET",
      headers: { "content-type": "application/json" },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(120_000),
    });
    const data = await response.json().catch(() => {
      throw new Error(
        `${path}: the server answered ${response.status} without a reason`,
      );
    });
    if (!response.ok) throw new Error(`${path}: ${data.error}`);
    return data;
  }

  return {
    async pull(need) {
      // shortcut: a fee signed earlier but not yet collected still counts as money here, so that
      // fee can fail to collect. Reserve pending fees if the collector is seen to lag.
      const short = need - (await balanceOf(signer.address));
      if (short <= 0n) return;
      const [held, eth] = await Promise.all([
        balanceOf(session.account),
        reader.getBalance({ address: session.account }),
      ]);
      if (held < short)
        throw new Error(
          `your smart account ${session.account} holds ${await usdg(held)}, this rental needs ${await usdg(short)} more`,
        );
      if (eth === 0n)
        throw new Error(
          `send a little ETH on Robinhood Chain to ${session.account} to pay the gas, then try again`,
        );
      const permission = {
        id: session.sessionId,
        authorization: session.authorization,
      };
      const prepared = await ask("/session/prepare", {
        owner: session.owner,
        to: signer.address,
        amountMicro: String(short),
        session: permission,
      });
      const hash = hashOfTransfer(prepared, {
        account: session.account,
        to: signer.address,
        amount: short,
        session: true,
      });
      const { id } = await ask("/session/submit", {
        prepared: { type: prepared.type, data: prepared.data },
        signature: await signer.signMessage({ message: { raw: hash } }),
        session: permission,
      });
      for (let tries = 0; tries < 45; tries++) {
        await new Promise((done) => setTimeout(done, wait));
        const { state, transaction } = await ask(`/session/status?id=${id}`);
        if (state === "done") return;
        if (state === "failed")
          throw new Error(
            `taking USDG with the session failed: ${transaction}`,
          );
      }
      throw new Error(`no result yet for taking USDG with the session: ${id}`);
    },
    async state() {
      return {
        smartAccount: session.account,
        smartAccountHolds: await usdg(await balanceOf(session.account)),
        wallet: await usdg(await balanceOf(signer.address)),
      };
    },
  };
}

function fundsFromEnv(key: Hex): Funds | undefined {
  const code = process.env.CARAT_SESSION;
  if (!code) return undefined;
  return sessionFunds(
    key,
    parseSession(code),
    createPublicClient({ chain, transport: http() }),
    process.env.CARAT_API,
  );
}

// Kept beside the key, replacing any earlier session.
export function saveSession(file: string, code: string) {
  const { account } = parseSession(code);
  const kept = readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => line && !line.startsWith("CARAT_SESSION="));
  writeFileSync(file, `${[...kept, `CARAT_SESSION=${code}`].join("\n")}\n`);
  return { smartAccount: account, file };
}

function withdrawOnChain(key: Hex, to: string) {
  const account = privateKeyToAccount(key);
  const wallet = createWalletClient({ account, chain, transport: http() });
  return withdraw(
    account.address,
    to,
    createPublicClient({ chain, transport: http() }),
    (recipient, value) =>
      wallet.writeContract({
        address: PAYMENT.asset as Address,
        abi: TOKEN,
        functionName: "transfer",
        args: [recipient, value],
      }),
  );
}

// In the home folder, so a package run with npx finds it from any directory.
const keyFile = () => join(homedir(), ".carat", "agent.env");

export const agentFromEnv = () => {
  if (!process.env.CARAT_AGENT_KEY && existsSync(keyFile()))
    process.loadEnvFile(keyFile());
  const key = process.env.CARAT_AGENT_KEY;
  return key
    ? openAgent(key, process.env.CARAT_API, fetch, fundsFromEnv(key as Hex))
    : undefined;
};

export async function runCli([command, ...args]: string[]) {
  if (command === "new") {
    const key = generatePrivateKey();
    mkdirSync(join(homedir(), ".carat"), { recursive: true, mode: 0o700 });
    // Fails if the file exists, so a funded key is never overwritten. The key is not printed.
    writeFileSync(keyFile(), `CARAT_AGENT_KEY=${key}\n`, {
      flag: "wx",
      mode: 0o600,
    });
    console.log(
      `agent wallet ${privateKeyToAccount(key).address}\nkey saved in ${keyFile()}: keep it private and back it up`,
    );
  } else {
    const agent = agentFromEnv();
    if (!agent) throw new Error('no agent wallet yet: run "new" first');
    const [budget, perJob, ceiling, gpus, vendors] = args;
    const wanted = (name: string): RentRequest => {
      const [gpu, hours, file] = args;
      if (!gpu || !hours || !file)
        throw new Error(`${name} needs a GPU, hours and a public key file`);
      const sshKey = readFileSync(file, "utf8").trim();
      // Checked here so that a private key named by mistake never leaves this computer.
      if (!/^(ssh-|ecdsa-)/.test(sshKey))
        throw new Error("that is not a public key: give the .pub file");
      return { gpu, hours: Number(hours), sshKey };
    };
    const run = {
      address: async () => agent.address,
      status: () => agent.status(),
      "stop-all": () => agent.stopAll(),
      resume: () => agent.resume(),
      // For the user only: the agent has no tool for it.
      session: async () => saveSession(keyFile(), budget ?? ""),
      rent: () => agent.rent(wanted("rent")),
      route: () => agent.route(wanted("route")),
      receipt: () => agent.receipts(),
      uncia: () => runUncia(agent, args),
      stop: () => {
        if (!/^[1-9]\d*$/.test(budget ?? ""))
          throw new Error("stop needs a rental number");
        return agent.stop(Number(budget));
      },
      // For the user only, like the rules: the agent has no tool for it.
      withdraw: () =>
        withdrawOnChain(process.env.CARAT_AGENT_KEY as Hex, budget ?? ""),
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
      throw new Error(
        "commands: new address session rules route rent status receipt stop stop-all resume withdraw uncia",
      );
    console.log(JSON.stringify(await run(), null, 2));
  }
}

if (import.meta.main) await runCli(process.argv.slice(2));
