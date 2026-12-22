import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import { verifyMessage } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import type { Funds } from "./agent.ts";
import { openHosted } from "./hosted.ts";
import { createApp } from "./http.ts";
import { openJobs } from "./jobs.ts";
import { openMcpHttp } from "./mcp-http.ts";
import { quote as priceQuote, quote } from "./quote.ts";
import { testStore } from "./testing.ts";
import { openWallets } from "./wallets.ts";

const SSH_KEY = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5 me@laptop";
const gri = () => ({
  valueMicroUsd: 2_000_000n,
  status: "LIVE",
  updatedAt: new Date(),
});
const market = async ({ gpu, hours }: { gpu: string; hours: bigint }) => ({
  gpu: gpu as "a100",
  gri: gri(),
  quoted: quote(
    gri(),
    [{ vendor: "texel" as const, microUsdPerHour: 1_800_000n }],
    12_000n,
    hours,
    new Date(),
  ),
  unavailable: [],
});

async function start(rent: (key: string, funds?: Funds) => Promise<unknown>) {
  const store = await testStore();
  const wallets = openWallets(store, randomBytes(32));
  const hosted = openHosted(
    store,
    wallets,
    market as never,
    (key, funds) => ({ rent: () => rent(key, funds) }),
    (_key, code) => ({ pull: async () => {}, state: async () => ({ code }) }),
  );
  let base = "";
  const mcp = openMcpHttp("", (url, init) => fetch(base + url, init));
  const server = createApp(
    store,
    market as never,
    verifyMessage,
    [],
    undefined,
    undefined,
    hosted,
    mcp,
  );
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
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
  const signIn = async () => {
    const wallet = privateKeyToAccount(generatePrivateKey());
    const challenge = await call("/auth/challenge", "POST", {
      address: wallet.address,
    });
    const session = await call("/auth/session", "POST", {
      nonce: challenge.data.nonce,
      signature: await wallet.signMessage({ message: challenge.data.message }),
      kind: "person",
    });
    return { wallet, token: session.data.token as string };
  };
  return { call, signIn, store, wallets, server };
}

const code = (owner: string) =>
  Buffer.from(
    JSON.stringify({
      owner,
      account: "0x2222222222222222222222222222222222222222",
      sessionId: "0xab",
      authorization: "0xcd",
    }),
  ).toString("base64url");

test("the owner creates the wallet, saves a session and gets a token that can route", async () => {
  const seen: { key?: string; funds?: Funds } = {};
  const { store, call, signIn, wallets, server } = await start(
    async (key, funds) => {
      Object.assign(seen, { key, funds });
      return { vendor: "texel" };
    },
  );
  const owner = await signIn();
  assert.equal(
    (await call("/agent-wallet", "GET", undefined, owner.token)).data.address,
    null,
  );
  const made = await call("/agent-wallet", "POST", {}, owner.token);
  assert.equal(made.status, 200);
  assert.match(made.data.address, /^0x[0-9a-fA-F]{40}$/);
  assert.deepEqual(
    made.data,
    (await call("/agent-wallet", "POST", {}, owner.token)).data,
  );

  const saved = await call(
    "/agent-wallet/session",
    "POST",
    { code: code(owner.wallet.address) },
    owner.token,
  );
  assert.equal(saved.status, 200);
  await call(
    "/agent-wallet/rules",
    "PUT",
    {
      budgetUsdg: "50",
      perJobUsdg: "10",
      ceiling: "1.5",
      vendors: ["texel"],
      gpus: ["a100"],
    },
    owner.token,
  );
  const info = await call("/agent-wallet", "GET", undefined, owner.token);
  assert.equal(info.data.hasSession, true);
  assert.equal(info.data.rules.budgetUsdg, "50");

  const { token } = (await call("/agent-wallet/token", "POST", {}, owner.token))
    .data;
  const routed = await call(
    "/route",
    "POST",
    { gpu: "a100", hours: 1, sshKey: SSH_KEY },
    token,
  );
  assert.deepEqual(routed.data, { routed: true, vendor: "texel" });
  const logged = await store.run(
    "server",
    "SELECT offered, filled, failovers FROM routes",
  );
  assert.deepEqual(logged, [{ offered: true, filled: true, failovers: 0 }]);
  const agentId = (await wallets.accountOf(owner.wallet.address)) as number;
  assert.equal(seen.key, await wallets.key(agentId));
  assert.ok(seen.funds);
  server.close();
});

test("the wallet reports when its token ends, and revoking clears it", async () => {
  const { call, signIn, server } = await start(async () => ({}));
  const owner = await signIn();
  await call("/agent-wallet", "POST", {}, owner.token);
  assert.equal(
    (await call("/agent-wallet", "GET", undefined, owner.token)).data
      .tokenExpiresAt,
    null,
  );
  await call("/agent-wallet/token", "POST", {}, owner.token);
  const ends = (await call("/agent-wallet", "GET", undefined, owner.token)).data
    .tokenExpiresAt;
  const days = (ends - Date.now()) / 86_400_000;
  assert.ok(days > 29.9 && days <= 30);
  await call("/agent-wallet/revoke", "POST", {}, owner.token);
  assert.equal(
    (await call("/agent-wallet", "GET", undefined, owner.token)).data
      .tokenExpiresAt,
    null,
  );
  server.close();
});

test("the owner reads the receipts of the agent wallet, nobody else does", async () => {
  const { call, signIn, store, wallets, server } = await start(
    async () => ({}),
  );
  const owner = await signIn();
  const other = await signIn();
  assert.deepEqual(
    (await call("/agent-wallet/receipts", "GET", undefined, owner.token)).data,
    { receipts: [] },
  );
  await call("/agent-wallet", "POST", {}, owner.token);
  const agentId = (await wallets.accountOf(owner.wallet.address)) as number;
  const t0 = Date.parse("2026-12-13T14:00:00Z");
  const gri = 2_000_000n;
  const jobs = openJobs(store);
  const vendor = {
    name: "texel" as const,
    start: async () => ({ instanceId: "i1" }),
    stop: async () => {},
  };
  await store.savePolicy(agentId, {
    budgetUsdg: "10",
    perJobUsdg: "5",
    ceiling: "1.2",
    vendors: ["texel"],
    gpus: ["a100"],
  });
  const offer = priceQuote(
    { valueMicroUsd: gri, status: "LIVE", updatedAt: new Date(t0) },
    [{ vendor: "texel", microUsdPerHour: 1_800_000n }],
    12_000n,
    1n,
    new Date(t0),
  );
  await jobs.start(agentId, "a100", 1n, offer, gri, vendor, t0);
  await jobs.tick([vendor], t0 + 3_540_000);
  const mine = (
    await call("/agent-wallet/receipts", "GET", undefined, owner.token)
  ).data.receipts;
  assert.equal(mine.length, 1);
  assert.equal(mine[0].vendor, "texel");
  assert.deepEqual(
    (await call("/agent-wallet/receipts", "GET", undefined, other.token)).data,
    { receipts: [] },
  );
  assert.equal((await call("/agent-wallet/receipts", "GET")).status, 401);
  server.close();
});

test("a session made by another wallet is refused", async () => {
  const { call, signIn, server } = await start(async () => ({}));
  const owner = await signIn();
  await call("/agent-wallet", "POST", {}, owner.token);
  const other = privateKeyToAccount(generatePrivateKey()).address;
  const refused = await call(
    "/agent-wallet/session",
    "POST",
    { code: code(other) },
    owner.token,
  );
  assert.equal(refused.status, 400);
  server.close();
});

test("a person's own token cannot route, and nobody can without signing in", async () => {
  const { call, signIn, server } = await start(async () => ({}));
  const owner = await signIn();
  const body = { gpu: "a100", hours: 1, sshKey: SSH_KEY };
  assert.equal((await call("/route", "POST", body, owner.token)).status, 403);
  assert.equal((await call("/route", "POST", body)).status, 401);
  server.close();
});

test("revoking the agent tokens ends them", async () => {
  const { call, signIn, server } = await start(async () => ({}));
  const owner = await signIn();
  await call("/agent-wallet", "POST", {}, owner.token);
  const { token } = (await call("/agent-wallet/token", "POST", {}, owner.token))
    .data;
  const body = { gpu: "a100", hours: 1, sshKey: SSH_KEY };
  assert.equal((await call("/route", "POST", body, token)).status, 200);
  await call("/agent-wallet/revoke", "POST", {}, owner.token);
  assert.equal((await call("/route", "POST", body, token)).status, 401);
  server.close();
});

test("with no offer left the best quote comes back and nothing is rented", async () => {
  const { store, call, signIn, server } = await start(async () => {
    throw new Error("nothing rented: texel: above your ceiling");
  });
  const owner = await signIn();
  await call("/agent-wallet", "POST", {}, owner.token);
  const { token } = (await call("/agent-wallet/token", "POST", {}, owner.token))
    .data;
  // A cap under the price of every offer.
  await call(
    "/agent-wallet/rules",
    "PUT",
    {
      budgetUsdg: "10",
      perJobUsdg: "0.5",
      ceiling: "1.2",
      vendors: ["texel"],
      gpus: ["a100"],
    },
    owner.token,
  );
  const routed = await call(
    "/route",
    "POST",
    { gpu: "a100", hours: 1, sshKey: SSH_KEY },
    token,
  );
  assert.equal(routed.status, 200);
  assert.equal(routed.data.routed, false);
  assert.match(routed.data.reason, /above your ceiling/);
  assert.equal(routed.data.quote.offers[0].vendor, "texel");
  const logged = await store.run(
    "server",
    "SELECT offered, filled, failovers FROM routes",
  );
  assert.deepEqual(logged, [{ offered: false, filled: false, failovers: 0 }]);
  server.close();
});

test("any other failure of the agent is not hidden as a quote", async () => {
  const { call, signIn, server } = await start(async () => {
    throw new Error("the vendor did not start it: down");
  });
  const owner = await signIn();
  await call("/agent-wallet", "POST", {}, owner.token);
  const { token } = (await call("/agent-wallet/token", "POST", {}, owner.token))
    .data;
  const routed = await call(
    "/route",
    "POST",
    { gpu: "a100", hours: 1, sshKey: SSH_KEY },
    token,
  );
  assert.ok(routed.status >= 400);
  server.close();
});

async function mcpCall(
  base: string,
  token: string | undefined,
  message: object,
) {
  const response = await fetch(`${base}/mcp`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...(token && { authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, ...message }),
  });
  const text = await response.text();
  const json = text.startsWith("event:") ? text.split("data: ")[1] : text;
  return { status: response.status, body: JSON.parse(json as string) };
}

test("hosted MCP offers quotes to anyone and route only with an agent token", async () => {
  const { call, signIn, server } = await start(async () => ({
    vendor: "texel",
  }));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const names = async (token?: string) =>
    (
      await mcpCall(base, token, { method: "tools/list", params: {} })
    ).body.result.tools.map((tool: { name: string }) => tool.name);
  assert.deepEqual(await names(), ["get_quotes"]);

  const owner = await signIn();
  await call("/agent-wallet", "POST", {}, owner.token);
  const { token } = (await call("/agent-wallet/token", "POST", {}, owner.token))
    .data;
  assert.deepEqual((await names(token)).sort(), [
    "get_quotes",
    "list_rentals",
    "receipt",
    "route",
    "stop_rental",
  ]);

  const routed = await mcpCall(base, token, {
    method: "tools/call",
    params: {
      name: "route",
      arguments: { gpu: "a100", hours: 1, sshKey: SSH_KEY },
    },
  });
  assert.deepEqual(JSON.parse(routed.body.result.content[0].text), {
    routed: true,
    vendor: "texel",
  });
  server.close();
});

test("hosted MCP refuses an unknown token and any method but POST", async () => {
  const { server } = await start(async () => ({}));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const bad = await mcpCall(base, "qt_nope", {
    method: "tools/list",
    params: {},
  });
  assert.equal(bad.status, 401);
  assert.equal((await fetch(`${base}/mcp`)).status, 405);
  server.close();
});
