import assert from "node:assert/strict";
import { test } from "node:test";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import {
  FEE_RECIPIENT,
  type Fee,
  type FeeChain,
  openFees,
  signFee,
  usdgChain,
} from "./fee.ts";
import { openJobs } from "./jobs.ts";
import { testStore } from "./testing.ts";
import type { TexelWallet } from "./texel.ts";

const account = privateKeyToAccount(generatePrivateKey());
const wallet: TexelWallet = {
  address: account.address,
  sign: (data) => account.signTypedData(data as never),
};
const NOW = 1_800_000_000;
const fee = () => signFee(wallet, 103_834n, 600, NOW);

async function setup() {
  const store = await testStore();
  const jobs = openJobs(store);
  await store.account(account.address, "person");
  const fees = openFees(store);
  const job = (id: number, status: string) =>
    store.run(
      "server",
      "INSERT INTO jobs (id, account_id, vendor, gpu, status, price_micro, gri_micro, reserved_micro, max_seconds, started_at) VALUES ($1, 1, 'texel', 'RTX_4090', $2, 1, 1, 1, 600, 0)",
      [id, status],
    );
  return { fees, job, jobs };
}

function fakeChain(used = false) {
  const sent: Fee[] = [];
  const chain: FeeChain = {
    isUsed: async () => used,
    transfer: async (f) => {
      sent.push(f);
      return "0xhash";
    },
  };
  return { chain, sent };
}

test("the fee is 2% of the price bought, to the fee wallet, for this rental only", async () => {
  const signed = await fee();
  assert.equal(signed.value, "2077");
  assert.equal(signed.to, FEE_RECIPIENT);
  assert.equal(signed.from, account.address);
  assert.equal(signed.validBefore, String(NOW + 600 + 86_400));
});

test("a signature from another wallet is refused", async () => {
  const other = privateKeyToAccount(generatePrivateKey());
  await assert.rejects(
    signFee({ ...wallet, address: other.address }, 103_834n, 600, NOW),
    /not from this wallet/,
  );
});

test("a rental that started is charged once, others never", async () => {
  const { fees, job } = await setup();
  const signed = await fee();
  for (const [id, status] of [
    "done",
    "running",
    "failed",
    "unknown",
  ].entries()) {
    await job(id + 1, status);
    await fees.add(id + 1, signed);
  }
  const { chain, sent } = fakeChain();
  await fees.collect(chain, NOW * 1000);
  await fees.collect(chain, NOW * 1000);
  assert.equal(sent.length, 2);
  for (const id of [1, 2])
    assert.deepEqual(
      { ...(await fees.get(id)) },
      { status: "collected", tx: "0xhash" },
    );
  for (const id of [3, 4])
    assert.equal((await fees.get(id))?.status, "pending");
});

test("a spent or expired signature is not sent", async () => {
  for (const [used, at, status] of [
    [true, NOW, "used"],
    [false, NOW + 100_000, "expired"],
  ] as const) {
    const { fees, job } = await setup();
    await job(1, "done");
    await fees.add(1, await fee());
    const { chain, sent } = fakeChain(used);
    await fees.collect(chain, at * 1000);
    assert.equal(sent.length, 0);
    assert.equal((await fees.get(1))?.status, status);
  }
});

test("a failed transfer is retried", async (t) => {
  t.mock.method(console, "error", () => {});
  const { fees, job } = await setup();
  await job(1, "done");
  await fees.add(1, await fee());
  await fees.collect(
    {
      isUsed: async () => false,
      transfer: async () => {
        throw new Error("no gas");
      },
    },
    NOW * 1000,
  );
  assert.equal((await fees.get(1))?.status, "pending");
  await fees.collect(fakeChain().chain, NOW * 1000);
  assert.equal((await fees.get(1))?.status, "collected");
});

test("the transfer sends what was signed and fails on a reverted receipt", async () => {
  const signed = await fee();
  let status = "success";
  let args: unknown[] = [];
  const chain = usdgChain(
    { waitForTransactionReceipt: async () => ({ status }) } as never,
    {
      writeContract: async (call: { args: unknown[] }) => {
        args = call.args;
        return "0xhash";
      },
    } as never,
  );
  assert.equal(await chain.transfer(signed), "0xhash");
  assert.deepEqual(args.slice(0, 6), [
    account.address,
    FEE_RECIPIENT,
    2077n,
    BigInt(NOW - 60),
    BigInt(NOW + 87_000),
    signed.nonce,
  ]);
  assert.ok(args[6] === 27 || args[6] === 28);
  status = "reverted";
  await assert.rejects(chain.transfer(signed), /reverted/);
});

test("the receipt shows the signed fee, not one worked out again", async () => {
  const { fees, job, jobs } = await setup();
  await job(1, "running");
  await fees.add(1, await fee());
  await jobs.stopAll(1, [
    {
      name: "texel",
      start: async () => ({ instanceId: "" }),
      stop: async () => {},
    },
  ]);
  assert.equal((await jobs.receipts(1))[0]?.feeMicro, 2077n);
  assert.equal((await jobs.receipts(1))[0]?.feeTx, null);
  await fees.collect(fakeChain().chain, NOW * 1000);
  assert.equal(
    (await jobs.receipts(1))[0]?.feeTx,
    (await fees.get(1))?.tx,
  );
  assert.ok((await fees.get(1))?.tx);
});
