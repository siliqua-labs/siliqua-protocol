import assert from "node:assert/strict";
import { test } from "node:test";
import { openHealth } from "./health.ts";
import { openJobs, Refused } from "./jobs.ts";
import { openLive } from "./live.ts";
import { quote } from "./quote.ts";
import { testStore } from "./testing.ts";

const WALLET = "0x1111111111111111111111111111111111111111";
const SSH_KEY = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5 me@laptop";
const gri = () => ({
  valueMicroUsd: 600_000n,
  status: "LIVE",
  updatedAt: new Date(),
});
const market = async () => ({
  gpu: "4090" as const,
  gri: gri(),
  quoted: quote(
    gri(),
    [{ vendor: "texel" as const, microUsdPerHour: 600_000n }],
    12_000n,
    1n,
    new Date(),
  ),
  unavailable: [],
});
const chain = { isUsed: async () => false, transfer: async () => "0xhash" };

async function setup(send: typeof fetch, readyMs = 30) {
  const store = await testStore();
  const jobs = openJobs(store);
  const accountId = await store.account(WALLET, "person");
  await store.savePolicy(accountId, {
    budgetUsdg: "100",
    perJobUsdg: "20",
    ceiling: "1.5",
    vendors: ["texel"],
    gpus: ["4090"],
  });
  const live = openLive(store, jobs, chain as never, send, readyMs);
  const prepare = () =>
    live.prepare(WALLET, "texel", "4090", 1n, SSH_KEY, market);
  return { store, live, prepare, health: openHealth(store) };
}

// A vendor that never answers, as Texel did when it stopped taking payments.
const silent = ((_url: string, init?: RequestInit) =>
  new Promise((_, reject) =>
    init?.signal?.addEventListener("abort", () => reject(init.signal?.reason)),
  )) as typeof fetch;

test("a vendor that gives no price in time is skipped with a refusal, and the failure is recorded", async () => {
  const { prepare, health } = await setup(silent);
  await assert.rejects(prepare, (error) => {
    assert.ok(error instanceof Refused);
    assert.match(error.message, /gave no price/);
    return true;
  });
  const [texel] = await health.summary(["texel"]);
  assert.equal(texel?.failures, 1);
});

test("three failures pause the vendor and the fourth request never reaches it", async () => {
  let calls = 0;
  const counting = ((...args: Parameters<typeof fetch>) => {
    calls++;
    return silent(...args);
  }) as typeof fetch;
  const { prepare, live } = await setup(counting);
  for (let i = 0; i < 3; i++) await assert.rejects(prepare, Refused);
  assert.equal(calls, 3);
  await assert.rejects(prepare, /is paused after repeated failures/);
  assert.equal(calls, 3);
  assert.deepEqual(await live.pausedVendors(), ["texel"]);
  const [texel, tensorgrid] = await live.vendorHealth();
  assert.deepEqual(
    [texel?.vendor, texel?.failures, texel?.paused],
    ["texel", 3, true],
  );
  assert.equal(tensorgrid?.paused, false);
});

test("a price above the user's cap is the rules at work, not a vendor failure", async () => {
  const dear = (async () =>
    new Response("{}", {
      status: 402,
      headers: {
        "payment-required": Buffer.from(
          JSON.stringify({
            resource: {},
            accepts: [
              {
                scheme: "exact",
                network: "eip155:4663",
                amount: "999999999999",
                asset: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168",
                payTo: "0x0F9Ca8534Fe3E2282d3E483861319381219445f0",
                extra: { name: "Global Dollar", version: "1" },
              },
            ],
          }),
        ).toString("base64"),
      },
    })) as typeof fetch;
  const { prepare, health } = await setup(dear);
  await assert.rejects(prepare, /refusing to sign this price/);
  const [texel] = await health.summary(["texel"]);
  assert.equal(texel?.failures, 0);
});
