import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { createApp } from "./http.ts";
import { type Fill, grix, kpi, parseTeam, proofs } from "./proof.ts";
import { testStore } from "./testing.ts";

const HOUR = Date.UTC(2027, 0, 1, 10);
const NOW = HOUR + 3_600_000;
const fill = (priceMicro: bigint, over: Partial<Fill> = {}): Fill => ({
  gpu: "4090",
  vendor: "texel",
  startedAt: HOUR + 1234,
  priceMicro,
  griMicro: 500_000n,
  team: false,
  paidMicro: priceMicro,
  seconds: 3600,
  feeCollectedMicro: 10n,
  agentId: null,
  feeTx: null,
  ...over,
});

test("an hour needs three outside fills to have a value", () => {
  const two = [fill(600_000n), fill(700_000n), fill(900_000n, { team: true })];
  assert.equal(grix(two, NOW).points[0]?.priceMicroPerHour, null);
  const [point] = grix([...two, fill(650_000n)], NOW).points;
  assert.equal(point?.priceMicroPerHour, 650_000n);
  assert.equal(point?.vsGriBps, 3000n);
});

test("an hour that has not ended is not published", () => {
  const fills = [fill(600_000n), fill(600_000n), fill(600_000n)];
  assert.equal(grix(fills, NOW - 1).points.length, 0);
  assert.equal(proofs(fills, NOW - 1).fills.length, 0);
});

test("a record holds only public fields, team fills apart", () => {
  const out = proofs(
    [fill(600_000n, { agentId: 7 }), fill(700_000n, { team: true })],
    NOW,
  );
  assert.equal(out.fills.length, 1);
  assert.equal(out.teamFills.length, 1);
  assert.deepEqual(Object.keys(out.fills[0] as object).sort(), [
    "gpu",
    "griMicroPerHour",
    "hour",
    "priceMicroPerHour",
    "vendor",
    "vsGriBps",
  ]);
  assert.equal(out.fills[0]?.hour, "2027-01-01T10:00:00Z");
});

test("totals count team fills but keep them out of the price against GRI", () => {
  const route = (offered: boolean, filled: boolean, failovers = 0) => ({
    offered,
    filled,
    failovers,
    team: false,
  });
  const out = kpi(
    [
      fill(600_000n, { agentId: 1 }),
      fill(505_000n, { agentId: 1 }),
      fill(900_000n, { team: true }),
    ],
    [route(true, true, 1), route(true, false), route(false, false)],
  );
  assert.equal(out.agentRoutes, 3);
  assert.equal(out.fillRateBps, 5000);
  assert.equal(out.failoversSaved, 1);
  assert.equal(out.fills, 3);
  assert.equal(out.teamFills, 1);
  assert.equal(out.agents, 1);
  assert.equal(out.feeCollectedMicro, 30n);
  // 2000 and 100 basis points: their mean.
  assert.equal(out.medianVsGriBps, 1050n);
});

test("the server publishes only when the team is configured, and marks a hosted agent's owner", async () => {
  const store = await testStore();
  const owner = "0x1111111111111111111111111111111111111111";
  const agent = await store.account(
    "0x2222222222222222222222222222222222222222",
    "agent",
  );
  await store.run(
    "server",
    "INSERT INTO agent_wallets (account_id, owner_address, key_enc) VALUES ($1, $2, 'x')",
    [agent, owner],
  );
  await store.run(
    "server",
    "INSERT INTO jobs (account_id, vendor, gpu, status, price_micro, gri_micro, reserved_micro, max_seconds, started_at) VALUES ($1, 'texel', '4090', 'running', 600000, 500000, 612000, 3600, $2), ($1, 'texel', '4090', 'failed', 1, 1, 1, 3600, $2)",
    [agent, Date.now() - 2 * 3_600_000],
  );
  const read = async (team: Set<string> | undefined, path: string) => {
    const server = createApp(
      store,
      undefined,
      undefined,
      [],
      undefined,
      undefined,
      undefined,
      undefined,
      team,
    );
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const port = (server.address() as { port: number }).port;
    const response = await fetch(`http://127.0.0.1:${port}${path}`);
    const data = await response.json();
    server.close();
    return { status: response.status, data };
  };
  assert.equal((await read(undefined, "/proofs")).status, 404);
  const { data } = await read(parseTeam(owner), "/proofs");
  assert.equal(data.fills.length, 0);
  assert.equal(data.teamFills.length, 1);
  assert.equal((await read(parseTeam(owner), "/kpi")).data.fills, 1);
  assert.deepEqual((await read(parseTeam(owner), "/grix")).data.points, []);

  // The fee transaction shows only after the user turns it on; the hosted agent follows its owner.
  const [job] = await store.run<{ id: number }>(
    "server",
    "SELECT id FROM jobs WHERE status = 'running'",
  );
  await store.run(
    "server",
    "INSERT INTO fees (job_id, fee, status, tx) VALUES ($1, '{}', 'collected', '0xabc')",
    [job?.id],
  );
  const feeTx = async () =>
    (await read(parseTeam(owner), "/proofs")).data.teamFills[0].feeTx;
  assert.equal(await feeTx(), undefined);
  const token = await store.openSession(owner, "person");
  const server = createApp(store);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const chosen = await fetch(`${base}/publish-tx`, {
    method: "PUT",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ publish: true }),
  });
  assert.equal(chosen.status, 200);
  const saved = await fetch(`${base}/policy`, {
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal((await saved.json()).publishTx, true);
  server.close();
  assert.equal(await feeTx(), "0xabc");
});
