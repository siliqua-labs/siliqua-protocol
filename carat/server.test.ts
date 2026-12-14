import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { test } from "node:test";
import { verifyMessage } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { demoVendors } from "./demo.ts";
import { createApp } from "./http.ts";
import { applyPolicy } from "./policy.ts";
import { quote } from "./quote.ts";
import { testStore } from "./testing.ts";

async function start(vendors = demoVendors) {
  const server = createApp(
    await testStore(),
    async ({ gpu, hours }, policy) => ({
      gpu,
      gri: { valueMicroUsd: 2_000_000n, status: "LIVE", updatedAt: new Date() },
      quoted: quote(
        { valueMicroUsd: 2_000_000n, status: "LIVE", updatedAt: new Date() },
        [{ vendor: "texel" as const, microUsdPerHour: 1_800_000n }],
        policy ? 12_000n : 10_000n,
        hours,
        new Date(),
      ),
      unavailable: [],
    }),
    // Plain keys only, so the test needs no RPC.
    verifyMessage,
    vendors,
  );
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const call = async (
    path: string,
    method = "GET",
    body?: object,
    token?: string,
  ) => {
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
  const signIn = async (
    wallet = privateKeyToAccount(generatePrivateKey()),
    kind = "person",
  ) => {
    const { data } = await call("/auth/challenge", "POST", {
      address: wallet.address,
    });
    const signature = await wallet.signMessage({ message: data.message });
    return call("/auth/session", "POST", {
      nonce: data.nonce,
      signature,
      kind,
    });
  };
  return { server, call, signIn };
}

const rules = {
  budgetUsdg: "100",
  perJobUsdg: "20",
  ceiling: "1.2",
  vendors: ["texel"],
  gpus: ["h100"],
};

test("bad input is refused", async () => {
  const { server, call } = await start();
  for (const query of ["gpu=tpu", "gpu=h100&ceiling=-1", "gpu=h100&hours=0"]) {
    assert.equal((await call(`/quotes?${query}`)).status, 400, query);
  }
  assert.equal(
    (await call("/waitlist", "POST", { contact: "nope", kind: "person" }))
      .status,
    400,
  );
  assert.equal((await call("/other")).status, 404);
  server.close();
});

test("each account sees only its own rules, and its quotes use them", async () => {
  const { server, call, signIn } = await start();
  const mine = (await signIn()).data.token;
  const other = (await signIn(undefined, "agent")).data.token;
  assert.equal((await call("/policy", "PUT", rules, mine)).status, 200);
  assert.deepEqual(
    (await call("/policy", "GET", undefined, mine)).data.policy,
    rules,
  );
  assert.equal(
    (await call("/policy", "GET", undefined, other)).data.policy,
    null,
  );
  assert.equal((await call("/policy")).status, 401);
  assert.equal(
    (await call("/policy", "GET", undefined, "qt_wrong")).status,
    401,
  );
  assert.equal(
    (await call("/policy", "PUT", { ...rules, perJobUsdg: "21" }, mine)).status,
    400,
  );
  assert.equal(
    (await call("/quotes?gpu=h100", "GET", undefined, mine)).data.offers[0]
      .allowed,
    true,
  );
  assert.equal(
    (await call("/quotes?gpu=h100", "GET", undefined, other)).data.offers[0]
      .allowed,
    undefined,
  );
  server.close();
});

test("the waitlist counts people and agents apart, once each, and sign-ups are limited", async () => {
  const { server, call } = await start();
  for (const contact of ["a@b.co", "A@b.co"])
    await call("/waitlist", "POST", { contact, kind: "person" });
  await call("/waitlist", "POST", { contact: "@robot", kind: "agent" });
  assert.deepEqual((await call("/waitlist/counts")).data, {
    person: 1,
    agent: 1,
  });
  const statuses = [];
  for (let i = 0; i < 4; i++)
    statuses.push(
      (await call("/waitlist", "POST", { contact: "@x_y", kind: "agent" }))
        .status,
    );
  assert.deepEqual(statuses, [200, 200, 429, 429]);
  server.close();
});

test("only the wallet that was asked can finish a sign-in, and only once", async () => {
  const { server, call, signIn } = await start();
  const owner = privateKeyToAccount(generatePrivateKey());
  const thief = privateKeyToAccount(generatePrivateKey());
  const { data } = await call("/auth/challenge", "POST", {
    address: owner.address,
  });
  const forged = await thief.signMessage({ message: data.message });
  const body = { nonce: data.nonce, signature: forged, kind: "person" };
  assert.equal((await call("/auth/session", "POST", body)).status, 401);
  const genuine = await owner.signMessage({ message: data.message });
  assert.equal(
    (await call("/auth/session", "POST", { ...body, signature: genuine }))
      .status,
    401,
  );
  assert.equal(
    (await call("/auth/challenge", "POST", { address: "0x12" })).status,
    400,
  );

  const { token } = (await signIn(owner)).data;
  assert.equal((await call("/policy", "GET", undefined, token)).status, 200);
  await call("/auth/session", "DELETE", undefined, token);
  assert.equal((await call("/policy", "GET", undefined, token)).status, 401);
  server.close();
});

test("renting over HTTP: start, stop, receipt, block, and never another account's job", async () => {
  const { server, call, signIn } = await start();
  const mine = (await signIn()).data.token;
  const other = (await signIn()).data.token;
  await call("/policy", "PUT", rules, mine);
  const rent = { gpu: "h100", hours: 1, vendor: "texel" };
  assert.equal((await call("/jobs", "POST", rent)).status, 401);
  assert.equal(
    (await call("/jobs", "POST", { ...rent, hours: 0 }, mine)).status,
    400,
  );
  const { data } = await call("/jobs", "POST", rent, mine);
  assert.equal(data.jobs.length, 1);
  assert.equal(data.leftMicro, "98164000");
  assert.equal(
    (await call(`/jobs/${data.jobs[0].id}/stop`, "POST", undefined, other))
      .status,
    409,
  );
  assert.equal(
    (await call(`/jobs/${data.jobs[0].id}/stop`, "POST", undefined, mine)).data
      .jobs.length,
    0,
  );
  assert.equal(
    (await call("/receipts", "GET", undefined, mine)).data.receipts.length,
    1,
  );
  assert.equal(
    (await call("/receipts", "GET", undefined, other)).data.receipts.length,
    0,
  );
  await call("/jobs/stop-all", "POST", undefined, mine);
  assert.equal((await call("/jobs", "POST", rent, mine)).status, 409);
  await call("/jobs/resume", "POST", undefined, mine);
  assert.equal((await call("/jobs", "POST", rent, mine)).status, 200);
  server.close();
});

test("with no vendor, renting is off", async () => {
  const { server, call, signIn } = await start([]);
  const { token } = (await signIn()).data;
  assert.equal((await call("/config")).data.renting, "off");
  assert.equal(
    (
      await call(
        "/jobs",
        "POST",
        { gpu: "h100", hours: 1, vendor: "texel" },
        token,
      )
    ).status,
    503,
  );
  server.close();
});

test("a rule that refuses an offer says why", () => {
  const now = new Date("2026-12-13T14:00:00Z");
  const gri = { valueMicroUsd: 2_000_000n, status: "LIVE", updatedAt: now };
  const offers = [
    { vendor: "tensorgrid" as const, microUsdPerHour: 3_000_000n },
  ];
  const [offer] = applyPolicy(
    "h100",
    quote(gri, offers, 12_000n, 10n, now),
    rules,
  ).offers;
  assert.equal(offer?.allowed, false);
  assert.deepEqual(offer?.refused, [
    "vendor not allowed",
    "above your ceiling",
    "above your per-job cap",
  ]);
});

test("the MCP server lists the quote tool", async () => {
  const child = spawn(process.execPath, ["mcp.ts"], {
    cwd: import.meta.dirname,
    stdio: ["pipe", "pipe", "inherit"],
    // Set but empty, so the test never picks up the agent wallet of the person running it.
    env: { ...process.env, CARAT_AGENT_KEY: "" },
  });
  const lines = createInterface({ input: child.stdout })[
    Symbol.asyncIterator
  ]();
  const send = (message: object) =>
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
  send({
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "test", version: "0" },
    },
  });
  await lines.next();
  send({ method: "notifications/initialized" });
  send({ id: 2, method: "tools/list" });
  const reply = JSON.parse((await lines.next()).value as string);
  assert.deepEqual(
    reply.result.tools.map((tool: { name: string }) => tool.name),
    ["get_quotes"],
  );
  child.kill();
});

test("each visitor behind the proxy has their own rate limit", async () => {
  const { server } = await start();
  const { port } = server.address() as { port: number };
  const ask = async (visitor: string) =>
    (
      await fetch(`http://127.0.0.1:${port}/config`, {
        headers: { "x-vercel-forwarded-for": visitor },
      })
    ).status;
  for (let i = 0; i < 60; i++) await ask("198.51.100.1");
  assert.equal(await ask("198.51.100.1"), 429);
  assert.equal(await ask("198.51.100.2"), 200);
  server.close();
});
