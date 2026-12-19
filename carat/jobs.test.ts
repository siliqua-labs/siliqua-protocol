import assert from "node:assert/strict";
import { test } from "node:test";
import { NotStarted, openJobs, Refused, type Vendor } from "./jobs.ts";
import { startingRules } from "./policy.ts";
import { quote } from "./quote.ts";
import type { Policy } from "./store.ts";
import { testStore } from "./testing.ts";

const t0 = Date.parse("2026-12-13T14:00:00Z");
const GRI = 2_000_000n;
const quoted = (hours: bigint, updatedAt = new Date(t0)) =>
  quote(
    { valueMicroUsd: GRI, status: "LIVE", updatedAt },
    [{ vendor: "texel", microUsdPerHour: 1_800_000n }],
    12_000n,
    hours,
    new Date(t0),
  );

const rules: Policy = {
  budgetUsdg: "10",
  perJobUsdg: "5",
  ceiling: "1.2",
  vendors: ["texel"],
  gpus: ["a100"],
};

async function setup(policy: Policy = rules) {
  const store = await testStore();
  const jobs = openJobs(store);
  const account = async (name: string) => {
    const id = await store.account(name, "person");
    await store.savePolicy(id, policy);
    return id;
  };
  const stopped: string[] = [];
  let count = 0;
  const vendor: Vendor = {
    name: "texel",
    start: async () => ({ instanceId: `i${++count}` }),
    stop: async (id) => void stopped.push(id),
  };
  return { store, jobs, account, vendor, stopped };
}

test("a job stops before its time ends and leaves a receipt only its owner sees", async () => {
  const { jobs, account, vendor, stopped } = await setup();
  const me = await account("0xa");
  const other = await account("0xb");
  await jobs.start(me, "a100", 1n, quoted(1n), GRI, vendor, t0);
  await jobs.tick([vendor], t0 + 3_000_000);
  assert.deepEqual(stopped, []);
  await jobs.tick([vendor], t0 + 3_540_000);
  assert.deepEqual(stopped, ["i1"]);
  const [receipt] = await jobs.receipts(me);
  assert.deepEqual(
    [
      receipt?.seconds,
      receipt?.paidMicro,
      receipt?.feeMicro,
      receipt?.vsGriBps,
      receipt?.stopReason,
    ],
    [3540, 1_770_000n, 36_000n, -1_000n, "time limit"],
  );
  assert.deepEqual(await jobs.receipts(other), []);
});

test("the per-job cap, the budget, stale GRI and missing rules refuse a rental", async () => {
  const { store, jobs, account, vendor } = await setup();
  const me = await account("0xa");
  const refuses = (run: Promise<unknown>, text: RegExp) =>
    assert.rejects(
      run,
      (error) => error instanceof Refused && text.test(error.message),
    );
  await refuses(
    jobs.start(me, "a100", 3n, quoted(3n), GRI, vendor, t0),
    /per-job cap/,
  );
  await refuses(
    jobs.start(
      me,
      "a100",
      1n,
      quoted(1n, new Date(t0 - 4 * 3_600_000)),
      GRI,
      vendor,
      t0,
    ),
    /stale/,
  );
  await refuses(
    jobs.start(me, "h100", 1n, quoted(1n), GRI, vendor, t0),
    /GPU not allowed/,
  );
  // 2 hours reserve 3.672 USDG with the fee: two fit in 10, a third does not.
  await jobs.start(me, "a100", 2n, quoted(2n), GRI, vendor, t0);
  await jobs.start(me, "a100", 2n, quoted(2n), GRI, vendor, t0);
  await refuses(
    jobs.start(me, "a100", 2n, quoted(2n), GRI, vendor, t0),
    /budget/,
  );
  const bare = await store.account("0xc", "agent");
  await refuses(
    jobs.start(bare, "a100", 1n, quoted(1n), GRI, vendor, t0),
    /rules first/,
  );
});

test("two requests at once cannot spend the same budget", async () => {
  const { jobs, account, vendor } = await setup({ ...rules, budgetUsdg: "4" });
  const me = await account("0xa");
  const results = await Promise.allSettled(
    [1, 2, 3].map(() =>
      jobs.start(me, "a100", 1n, quoted(1n), GRI, vendor, t0),
    ),
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [
    "fulfilled",
    "fulfilled",
    "rejected",
  ]);
});

test("a clean start failure frees the money, an unclear one keeps it reserved", async () => {
  const { jobs, account, vendor } = await setup();
  const me = await account("0xa");
  const failing = (error: Error): Vendor => ({
    ...vendor,
    start: async () => Promise.reject(error),
  });
  await assert.rejects(
    jobs.start(
      me,
      "a100",
      1n,
      quoted(1n),
      GRI,
      failing(new NotStarted("busy")),
      t0,
    ),
  );
  assert.equal(await jobs.committed(me), 0n);
  await assert.rejects(
    jobs.start(
      me,
      "a100",
      1n,
      quoted(1n),
      GRI,
      failing(new Error("timed out")),
      t0,
    ),
  );
  assert.equal(await jobs.committed(me), 1_836_000n);
  assert.deepEqual(
    (await jobs.byAccount(me)).map((job) => job.status),
    ["failed", "unknown"],
  );
});

test("stopping the account ends running jobs, retries a failed stop and refuses new ones", async (t) => {
  t.mock.method(console, "error", () => {});
  const { jobs, account, vendor, stopped } = await setup();
  const me = await account("0xa");
  await jobs.start(me, "a100", 1n, quoted(1n), GRI, vendor, t0);
  await jobs.stopAll(
    me,
    [{ ...vendor, stop: async () => Promise.reject(new Error("offline")) }],
    t0 + 60_000,
  );
  assert.equal((await jobs.byAccount(me))[0]?.status, "running");
  await jobs.tick([vendor], t0 + 90_000);
  assert.deepEqual(stopped, ["i1"]);
  assert.equal((await jobs.receipts(me))[0]?.stopReason, "stopped by the user");
  await assert.rejects(
    jobs.start(me, "a100", 1n, quoted(1n), GRI, vendor, t0),
    /stopped for this account/,
  );
});

test("no job above the beta cap, even with rules that ask for more", async () => {
  const { jobs, account, vendor } = await setup({
    ...rules,
    budgetUsdg: "100",
    perJobUsdg: "50",
  });
  const me = await account("0xa");
  // 12 hours at 1.80 is 21.60: within the saved 50, above the beta 20.
  await assert.rejects(
    jobs.start(me, "a100", 12n, quoted(12n), GRI, vendor, t0),
    /above your per-job cap/,
  );
  assert.deepEqual(await jobs.byAccount(me), []);
});

test("the paid time is counted from when the machine runs, with a hard limit", async () => {
  const store = await testStore();
  const jobs = openJobs(store);
  await store.account("0xabc", "person");
  const add = (id: number) =>
    store.run(
      "server",
      "INSERT INTO jobs (id, account_id, vendor, gpu, instance_id, status, price_micro, gri_micro, reserved_micro, max_seconds, started_at) VALUES ($1, 1, 'texel', '4090', 'ins', 'running', 1, 1, 1, 600, 0)",
      [id],
    );
  let ready: number | null = 120_000;
  let stops = 0;
  const vendor = {
    name: "texel" as const,
    start: async () => ({ instanceId: "" }),
    stop: async () => {
      stops++;
    },
    readyAt: async () => ready,
  };
  await add(1);
  // 540 s after the click, but only 420 s of running.
  await jobs.tick([vendor], 540_000);
  assert.equal(stops, 0);
  await jobs.tick([vendor], 660_000);
  assert.equal(stops, 1);
  // Never ready, or the vendor cannot say: stopped once the boot allowance is over.
  await add(2);
  ready = null;
  await jobs.tick([vendor], 1_400_000);
  assert.equal(stops, 1);
  await jobs.tick([vendor], 1_500_000);
  assert.equal(stops, 2);
});

test("the receipt takes the vendor's bill, read again if it was not ready", async () => {
  const store = await testStore();
  const jobs = openJobs(store);
  const address = "0x000000000000000000000000000000000000dEaD";
  const id = await store.account(address, "person");
  await store.savePolicy(id, startingRules());
  let ready = false;
  const vendor = {
    name: "texel" as const,
    start: async () => ({ instanceId: "i" }),
    stop: async () => {},
    bill: async () => (ready ? { seconds: 90, micro: 1_234n } : null),
  };
  const gri = {
    valueMicroUsd: 600_000n,
    status: "LIVE",
    updatedAt: new Date(),
  };
  const offers = [{ vendor: "texel" as const, microUsdPerHour: 600_000n }];
  const quoted = quote(gri, offers, 12_000n, 1n, new Date());
  const job = await jobs.start(id, "4090", 1n, quoted, 600_000n, vendor);
  await jobs.stopJob(id, job.id, [vendor]);
  assert.equal((await jobs.receipts(id))[0]?.vendorSeconds, null);
  assert.equal((await jobs.receipts(id))[0]?.creditMicro, null);
  ready = true;
  await jobs.tick([vendor]);
  assert.equal((await jobs.receipts(id))[0]?.vendorSeconds, 90);
  assert.equal((await jobs.receipts(id))[0]?.vendorMicro, 1_234n);
});
