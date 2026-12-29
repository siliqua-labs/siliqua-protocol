import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { encodeFunctionData, parseAbi, verifyMessage } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import {
  openAgent,
  parseSession,
  runCli,
  saveSession,
  sessionFunds,
  withdraw,
} from "./agent.ts";
import type { Fee } from "./fee.ts";
import { createApp } from "./http.ts";
import { quote } from "./quote.ts";
import { type Prepared, usdgTransfer } from "./session-call.ts";
import { testStore } from "./testing.ts";

const SSH_KEY = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5 me@laptop";
const price = {
  scheme: "exact",
  network: "eip155:4663",
  amount: "600000",
  asset: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168",
  payTo: "0x0F9Ca8534Fe3E2282d3E483861319381219445f0",
  extra: { name: "Global Dollar", version: "1" },
};
const rules = {
  budgetUsdg: "100",
  perJobUsdg: "20",
  ceiling: "1.2",
  vendors: ["texel"],
  gpus: ["4090"],
};

async function start() {
  const sent: string[] = [];
  const fees: Fee[] = [];
  let status = "running";
  let payStatus = 201;
  const texel = (async (url: string, init: RequestInit = {}) => {
    const headers = (init.headers ?? {}) as Record<string, string>;
    if (url.endsWith("/instances")) {
      if (!headers["payment-signature"])
        return new Response("{}", {
          status: 402,
          headers: {
            "payment-required": Buffer.from(
              JSON.stringify({ resource: {}, accepts: [price] }),
            ).toString("base64"),
          },
        });
      sent.push(headers["payment-signature"]);
      return Response.json({ id: "ins_secret" }, { status: payStatus });
    }
    if (url.endsWith("/terminate")) status = "ended";
    return Response.json({
      status,
      ssh: { user: "root", host: "ssh.texel.run", port: 2222 },
      jupyter: "token",
    });
  }) as typeof fetch;

  const gri = () => ({
    valueMicroUsd: 600_000n,
    status: "LIVE",
    updatedAt: new Date(),
  });
  const server = createApp(
    await testStore(),
    async ({ gpu, hours }) => ({
      gpu,
      gri: gri(),
      quoted: quote(
        gri(),
        [{ vendor: "texel", microUsdPerHour: 600_000n }],
        12_000n,
        hours,
        new Date(),
      ),
      unavailable: [],
    }),
    verifyMessage,
    [],
    {
      fees: {
        isUsed: async () => false,
        transfer: async (fee) => {
          fees.push(fee);
          return "0xhash";
        },
      },
      send: texel,
    },
  );
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  let token = "";
  const call = async (path: string, method = "GET", body?: object) => {
    const headers: Record<string, string> = {};
    if (body) headers["content-type"] = "application/json";
    if (token) headers.authorization = `Bearer ${token}`;
    const response = await fetch(base + path, {
      method,
      headers,
      body: body && JSON.stringify(body),
    });
    // biome-ignore lint/suspicious/noExplicitAny: each route answers its own shape, asserted below.
    return { status: response.status, data: await response.json() } as any;
  };
  const wallet = privateKeyToAccount(generatePrivateKey());
  const challenge = await call("/auth/challenge", "POST", {
    address: wallet.address,
  });
  const session = await call("/auth/session", "POST", {
    nonce: challenge.data.nonce,
    signature: await wallet.signMessage({ message: challenge.data.message }),
    kind: "person",
  });
  token = session.data.token;
  await call("/policy", "PUT", rules);
  const sign = (data: unknown) => wallet.signTypedData(data as never);
  const prepare = () =>
    call("/jobs/prepare", "POST", {
      vendor: "texel",
      gpu: "4090",
      hours: 1,
      sshKey: SSH_KEY,
    });
  const forget = () => {
    token = "";
  };
  const use = (next: string) => {
    token = next;
  };
  const address = wallet.address;
  const breakPayments = () => {
    payStatus = 500;
  };
  const refusePayments = () => {
    payStatus = 402;
  };
  return {
    refusePayments,
    server,
    base,
    call,
    sign,
    prepare,
    sent,
    fees,
    forget,
    use,
    address,
    breakPayments,
  };
}

test("a connected wallet rents without signing in, and the payment signs it in", async () => {
  const { server, call, sign, forget, use, address, sent } = await start();
  forget();
  const { data: asked } = await call("/jobs/prepare", "POST", {
    address,
    vendor: "texel",
    gpu: "4090",
    hours: 1,
    sshKey: SSH_KEY,
  });
  assert.equal((await call("/jobs")).status, 401);
  // Without saved rules the ceiling typed on the page applies.
  const low = await call("/jobs/prepare", "POST", {
    address: privateKeyToAccount(generatePrivateKey()).address,
    vendor: "texel",
    gpu: "4090",
    hours: 1,
    sshKey: SSH_KEY,
    ceiling: "0.5",
  });
  assert.equal(low.status, 409);
  const other = privateKeyToAccount(generatePrivateKey());
  const stolen = await call("/jobs", "POST", {
    id: asked.id,
    paymentSignature: await other.signTypedData(asked.payment),
    feeSignature: await other.signTypedData(asked.fee),
  });
  assert.equal(stolen.status, 400);
  assert.equal(stolen.data.token, undefined);
  assert.equal(sent.length, 0);

  const { data: again } = await call("/jobs/prepare", "POST", {
    address,
    vendor: "texel",
    gpu: "4090",
    hours: 1,
    sshKey: SSH_KEY,
  });
  const started = await call("/jobs", "POST", {
    id: again.id,
    paymentSignature: await sign(again.payment),
    feeSignature: await sign(again.fee),
  });
  assert.equal(started.status, 200);
  assert.equal(started.data.jobs[0].status, "running");
  use(started.data.token);
  assert.equal(
    (await call(`/jobs/${started.data.jobs[0].id}/ssh`)).status,
    200,
  );
  server.close();
});

test("two signatures rent a machine and the fee goes to the fee wallet", async () => {
  const { server, call, sign, prepare, sent, fees } = await start();
  const { data: asked } = await prepare();
  assert.equal(asked.priceMicro, "600000");
  assert.equal(asked.feeMicro, "12000");
  assert.equal(sent.length, 0);

  const body = {
    id: asked.id,
    paymentSignature: await sign(asked.payment),
    feeSignature: await sign(asked.fee),
  };
  const started = await call("/jobs", "POST", body);
  assert.equal(started.status, 200);
  assert.equal(started.data.jobs[0].status, "running");
  await setImmediate();
  assert.deepEqual(
    fees.map((f) => f.value),
    ["12000"],
  );
  // The same price cannot be paid twice.
  assert.equal((await call("/jobs", "POST", body)).status, 409);
  assert.equal(sent.length, 1);

  const id = started.data.jobs[0].id;
  const access = await call(`/jobs/${id}/ssh`);
  assert.deepEqual(access.data, {
    ssh: { user: "root", host: "ssh.texel.run", port: 2222 },
  });

  await call(`/jobs/${id}/stop`, "POST");
  const { data } = await call("/receipts");
  assert.equal(data.receipts[0].paidMicro, "600000");
  assert.equal(data.receipts[0].feeMicro, "12000");
  server.close();
});

test("a signature from someone else rents nothing", async () => {
  const { server, call, sign, prepare, sent, fees } = await start();
  const { data: asked } = await prepare();
  const other = privateKeyToAccount(generatePrivateKey());
  const refused = await call("/jobs", "POST", {
    id: asked.id,
    paymentSignature: await sign(asked.payment),
    feeSignature: await other.signTypedData(asked.fee),
  });
  assert.equal(refused.status, 400);
  assert.equal(sent.length, 0);
  assert.equal(fees.length, 0);
  server.close();
});

test("a price above the rules is never offered for signing", async () => {
  const { server, call, prepare } = await start();
  await call("/policy", "PUT", { ...rules, perJobUsdg: "0.6" });
  assert.equal((await prepare()).status, 409);
  const bad = await call("/jobs/prepare", "POST", {
    vendor: "texel",
    gpu: "4090",
    hours: 1,
    sshKey: "-----BEGIN OPENSSH PRIVATE KEY-----",
  });
  assert.equal(bad.status, 400);
  server.close();
});

test("an agent rents with its own wallet, inside the rules its owner saved", async () => {
  const { server, base, sent, fees } = await start();
  const agent = openAgent(generatePrivateKey(), base);
  const wanted = { gpu: "4090", hours: 1, sshKey: SSH_KEY };
  await agent.saveRules({ ...rules, perJobUsdg: "0.6" });
  // The price with the fee is above the cap, so nothing is signed.
  await assert.rejects(agent.rent(wanted), /nothing rented: texel/);
  const routed = await agent.route(wanted);
  assert.equal(routed.routed, false);
  assert.ok("quote" in routed && routed.quote);
  assert.equal(sent.length, 0);

  await agent.saveRules(rules);
  const rented = await agent.rent(wanted);
  assert.equal(rented.priceMicro, "600000");
  await setImmediate();
  assert.deepEqual(
    fees.map((f) => f.value),
    ["12000"],
  );
  const { jobs } = await agent.status();
  assert.equal(jobs[0].ssh.host, "ssh.texel.run");
  await agent.stop(jobs[0].id);
  assert.equal((await agent.status()).receipts.length, 1);
  server.close();
});

test("limits for one rental are kept before anything is signed", async () => {
  const { server, base, sent } = await start();
  const agent = openAgent(generatePrivateKey(), base);
  const wanted = { gpu: "4090", hours: 1, sshKey: SSH_KEY };
  await agent.saveRules(rules);
  // The rental is 0.6 USDG plus a 0.012 fee, at exactly 1x GRI.
  const exact = { maxMicro: 612_000n, ceilingBps: 10_000n };
  await assert.rejects(
    agent.rent(wanted, { ...exact, maxMicro: 611_999n }),
    /0\.612 USDG with the fee is above your budget/,
  );
  await assert.rejects(
    agent.rent(wanted, { ...exact, ceilingBps: 9_999n }),
    /1x GRI is above your ceiling/,
  );
  assert.equal(sent.length, 0);
  assert.equal((await agent.rent(wanted, exact)).ratioBps, 10_000);
  server.close();
});

test("an agent does not pay again while an earlier start is unclear", async () => {
  const { server, base, sent, breakPayments } = await start();
  const agent = openAgent(generatePrivateKey(), base);
  const wanted = { gpu: "4090", hours: 1, sshKey: SSH_KEY };
  await agent.saveRules(rules);
  breakPayments();
  await assert.rejects(agent.rent(wanted), /may still have started/);
  await assert.rejects(agent.rent(wanted), /may be running/);
  assert.equal(sent.length, 1);
  server.close();
});

test("a clear refusal is reported as it is, without a warning to check", async () => {
  const { server, base, refusePayments } = await start();
  const agent = openAgent(generatePrivateKey(), base);
  await agent.saveRules(rules);
  refusePayments();
  await assert.rejects(
    agent.rent({ gpu: "4090", hours: 1, sshKey: SSH_KEY }),
    (error: Error) =>
      /did not start it/.test(error.message) &&
      !/may still have started/.test(error.message),
  );
  server.close();
});

test("withdraw sends the whole balance, and only to a sound address", async () => {
  const owner = privateKeyToAccount(generatePrivateKey()).address;
  const to = privateKeyToAccount(generatePrivateKey()).address;
  const paid: unknown[] = [];
  let eth = 1n;
  const reader = {
    readContract: async ({ functionName }: { functionName: string }) =>
      functionName === "decimals" ? 6 : 2_500_000n,
    getBalance: async () => eth,
    waitForTransactionReceipt: async () => ({ status: "success" }),
  } as never;
  const send = async (recipient: string, value: bigint) => {
    paid.push([recipient, value]);
    return "0xhash" as const;
  };
  // One letter with the wrong case breaks the checksum.
  const typo = to.replace(/[a-f]/i, (c) =>
    c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase(),
  );
  for (const bad of ["", "0x123", typo, owner])
    await assert.rejects(
      withdraw(owner, bad, reader, send),
      /give the address/,
    );
  eth = 0n;
  await assert.rejects(withdraw(owner, to, reader, send), /little ETH/);
  assert.equal(paid.length, 0);
  eth = 1n;
  assert.equal((await withdraw(owner, to, reader, send)).sent, "2.5 USDG");
  assert.deepEqual(paid, [[to, 2_500_000n]]);
});

test("the rent command sends a public key, never a private one", async () => {
  const { server, base, sent } = await start();
  const folder = mkdtempSync(join(tmpdir(), "carat-"));
  const file = (name: string, text: string) => {
    writeFileSync(join(folder, name), text);
    return join(folder, name);
  };
  const key = generatePrivateKey();
  await openAgent(key, base).saveRules(rules);
  Object.assign(process.env, { CARAT_AGENT_KEY: key, CARAT_API: base });
  try {
    const secret = file("id", "-----BEGIN OPENSSH PRIVATE KEY-----");
    await assert.rejects(
      runCli(["rent", "4090", "1", secret]),
      /not a public key/,
    );
    assert.equal(sent.length, 0);
    await runCli(["rent", "4090", "1", file("id.pub", `${SSH_KEY}\n`)]);
    assert.equal(sent.length, 1);
  } finally {
    delete process.env.CARAT_AGENT_KEY;
    delete process.env.CARAT_API;
    rmSync(folder, { recursive: true });
    server.close();
  }
});

test("a page from a proxy is reported by its status, not as broken JSON", async () => {
  const send = (async () =>
    new Response("<!DOCTYPE html>", { status: 502 })) as typeof fetch;
  const agent = openAgent(generatePrivateKey(), "http://127.0.0.1:1", send);
  await assert.rejects(agent.status(), /answered 502 without a reason/);
});

test("an agent signs nothing when the server names another payee", async () => {
  const { server, base, sent } = await start();
  const send = (async (url: string, init?: RequestInit) => {
    const response = await fetch(url, init);
    if (!url.endsWith("/jobs/prepare")) return response;
    const body = (await response.json()) as {
      payment: { message: { to: string } };
    };
    body.payment.message.to = privateKeyToAccount(generatePrivateKey()).address;
    return Response.json(body);
  }) as typeof fetch;
  const agent = openAgent(generatePrivateKey(), base, send);
  await agent.saveRules(rules);
  await assert.rejects(
    agent.rent({ gpu: "4090", hours: 1, sshKey: SSH_KEY }),
    /refusing to sign/,
  );
  assert.equal(sent.length, 0);
  server.close();
});

test("Texel is refused before signing while it is paused", async () => {
  const { server, call, prepare, sent } = await start();
  process.env.TEXEL_PAUSED = "1";
  try {
    assert.equal((await call("/config")).data.texelPaused, true);
    const refused = await prepare();
    assert.equal(refused.status, 409);
    assert.equal(refused.data.error, "Texel payments are paused");
    assert.equal(sent.length, 0);
  } finally {
    delete process.env.TEXEL_PAUSED;
    server.close();
  }
});

const code = (session: object) =>
  Buffer.from(JSON.stringify(session)).toString("base64url");

test("the session takes only the shortfall, and signs only that transfer", async () => {
  const key = generatePrivateKey();
  const agent = privateKeyToAccount(key).address;
  const [owner, account, thief] = [1, 2, 3].map(
    () => privateKeyToAccount(generatePrivateKey()).address,
  );
  const session = parseSession(
    code({ owner, account, sessionId: "0x01", authorization: "0x02" }),
  );
  let wallet = 3_000_000n;
  const reader = {
    readContract: async ({ functionName, args }: any) =>
      functionName === "decimals"
        ? 6
        : args[0] === account
          ? 9_000_000n
          : wallet,
    getBalance: async () => 1n,
  } as any;

  let payee = agent;
  const asked: any[] = [];
  const send = (async (url: string, init: any) => {
    const body = init.body ? JSON.parse(init.body) : {};
    asked.push([new URL(url).pathname, body]);
    if (url.includes("/status")) return Response.json({ state: "done" });
    if (url.endsWith("/submit")) return Response.json({ id: "0x03" });
    const call = usdgTransfer(payee, BigInt(body.amountMicro));
    const execute = encodeFunctionData({
      abi: parseAbi([
        "function execute(address target, uint256 value, bytes data)",
      ]),
      functionName: "execute",
      args: [call.to, 0n, call.data],
    });
    const prepared: Prepared = {
      type: "user-operation-v070",
      data: {
        sender: account!,
        callData: `0x8dd7712f${execute.slice(2)}`,
        nonce: "0x1",
      },
    };
    return Response.json(prepared);
  }) as typeof fetch;
  const funds = sessionFunds(key, session, reader, "http://carat", send, 0);

  await funds.pull(2_000_000n);
  assert.equal(asked.length, 0);
  await funds.pull(4_000_000n);
  assert.equal(asked[0][1].amountMicro, "1000000");
  assert.equal(asked[1][0], "/session/submit");
  await assert.rejects(funds.pull(20_000_000n), /holds 9 USDG/);

  payee = thief!;
  asked.length = 0;
  wallet = 0n;
  await assert.rejects(funds.pull(1_000_000n), /refusing to sign/);
  assert.equal(asked.length, 1);
});

test("an agent takes from the limit after the checks and before anything is sent", async () => {
  const { server, base, sent } = await start();
  const pulled: [bigint, number][] = [];
  const agent = openAgent(generatePrivateKey(), base, fetch, {
    pull: async (need) => {
      pulled.push([need, sent.length]);
      throw new Error("no limit left");
    },
    state: async () => ({}),
  });
  await agent.saveRules(rules);
  await assert.rejects(
    agent.rent({ gpu: "4090", hours: 1, sshKey: SSH_KEY }),
    /no limit left/,
  );
  // Price plus the 2% fee, asked for before the vendor got any payment.
  assert.deepEqual(pulled, [[612_000n, 0]]);
  assert.equal(sent.length, 0);
  server.close();
});

test("the session is kept beside the key, one at a time", () => {
  const folder = mkdtempSync(join(tmpdir(), "carat-"));
  const file = join(folder, "agent.env");
  writeFileSync(file, "CARAT_AGENT_KEY=0xabc\n");
  const address = () => privateKeyToAccount(generatePrivateKey()).address;
  const make = () =>
    code({
      owner: address(),
      account: address(),
      sessionId: "0x01",
      authorization: "0x02",
    });
  const second = make();
  saveSession(file, make());
  saveSession(file, second);
  assert.equal(
    readFileSync(file, "utf8"),
    `CARAT_AGENT_KEY=0xabc\nCARAT_SESSION=${second}\n`,
  );
  assert.throws(() => saveSession(file, "nonsense"), /not a session code/);
  rmSync(folder, { recursive: true });
});

test("an agent asks again while the server restarts, but never repeats a payment", async () => {
  const { server, base, sent } = await start();
  const asked: string[] = [];
  let away = 2;
  let losePayment = false;
  // The page the proxy shows when nothing answers behind it.
  const page = () => new Response("<html>", { status: 502 });
  const send = (async (url: string, init: RequestInit) => {
    const call = `${init.method} ${new URL(url).pathname}`;
    asked.push(call);
    if (away > 0) {
      away--;
      return page();
    }
    const answer = await fetch(url, init);
    return losePayment && call === "POST /jobs" ? page() : answer;
  }) as typeof fetch;
  const agent = openAgent(generatePrivateKey(), base, send, undefined, 1);
  await agent.saveRules(rules);
  assert.equal(asked.filter((c) => c === "POST /auth/challenge").length, 3);

  losePayment = true;
  await assert.rejects(
    agent.rent({ gpu: "4090", hours: 1, sshKey: SSH_KEY }),
    /may still have started/,
  );
  assert.equal(asked.filter((c) => c === "POST /jobs").length, 1);
  assert.equal(sent.length, 1);
  server.close();
});
