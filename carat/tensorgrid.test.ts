import assert from "node:assert/strict";
import { test } from "node:test";
import { NotStarted, openJobs } from "./jobs.ts";
import {
  tensorgridBill,
  tensorgridOrder,
  tensorgridVendor,
} from "./tensorgrid.ts";
import { testStore } from "./testing.ts";

const now = () => Math.floor(Date.now() / 1000);
const offers = {
  offers: [
    ["1.705", "A100_sxm4", "us-b"],
    ["1.573", "A100_sxm4_80G", "us-a"],
  ].map(([price, instance_type, region]) => ({
    rentable: true,
    num_gpus: 1,
    gpu: "A100_80G",
    instance_type,
    our_usdc_per_hour: price,
    cloud: "massedcompute",
    regions: [region],
    max_minutes_now: 120,
  })),
};
const accepted = (change: object = {}) => ({
  scheme: "exact",
  network: "eip155:4663",
  maxAmountRequired: "262167",
  asset: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168",
  payTo: "0x787b6dDE608ce1AF50789b39825234E398715b51",
  extra: {
    name: "Global Dollar",
    version: "1",
    quote_id: "q_1",
    quote_token: "e1.token",
    typed_data: {
      message: {
        validAfter: "0",
        validBefore: String(now() + 600),
        nonce: `0x${"ab".repeat(32)}`,
      },
    },
  },
  ...change,
});

function fake(answers: [number, object][]) {
  const requests: { url: string; init: RequestInit }[] = [];
  const send = (async (url: string, init: RequestInit = {}) => {
    requests.push({ url, init });
    const answer = answers.shift();
    assert.ok(answer, `unexpected request to ${url}`);
    return Response.json(answer[1], { status: answer[0] });
  }) as typeof fetch;
  return { send, requests };
}

const order = {
  gpu: "a100",
  from: "0xabc",
  sshKey: "ssh-ed25519 AAAA test",
  minutes: 60,
  maxAmount: 2_000_000n,
};

test("the cheapest machine is priced and paid with the signed quote", async () => {
  const { send, requests } = fake([
    [200, offers],
    [402, { accepts: [accepted()] }],
    [200, { job_id: "gpu_1", rental_token: "rt_1" }],
  ]);
  const asked = await tensorgridOrder(order, send);
  assert.equal(asked.amountMicro, 262_167n);
  assert.equal(asked.data.message.value, "262167");
  assert.equal(asked.data.message.validAfter, "0");
  assert.deepEqual(await asked.pay("0xsig"), { instanceId: "gpu_1 rt_1" });

  const body = JSON.parse(requests[1]?.init.body as string);
  assert.equal(body.instance_type, "A100_sxm4_80G");
  assert.equal(body.region, "us-a");
  const headers = requests[2]?.init.headers as Record<string, string>;
  const payment = JSON.parse(
    Buffer.from(headers["x-payment"] as string, "base64").toString(),
  );
  assert.equal(payment.payload.quote_token, "e1.token");
  assert.equal(payment.payload.authorization.nonce, `0x${"ab".repeat(32)}`);
});

test("another payee, a higher price or a long window is not signed", async () => {
  const far = accepted();
  far.extra.typed_data.message.validBefore = String(now() + 90_000);
  for (const bad of [
    accepted({ payTo: "0x0000000000000000000000000000000000000001" }),
    accepted({ maxAmountRequired: "2000001" }),
    far,
  ]) {
    const { send } = fake([
      [200, offers],
      [402, { accepts: [bad] }],
    ]);
    await assert.rejects(tensorgridOrder(order, send), /refusing/);
  }
});

test("a refusal or a failed start is NotStarted, a server error is not", async () => {
  for (const [status, body, sure] of [
    [409, {}, true],
    [200, { run_failed: true }, true],
    [500, {}, false],
  ] as const) {
    const { send } = fake([
      [200, offers],
      [402, { accepts: [accepted()] }],
      [status, body],
    ]);
    const asked = await tensorgridOrder(order, send);
    await assert.rejects(
      asked.pay("0xsig"),
      (error) => error instanceof NotStarted === sure,
    );
  }
});

test("a server error keeps the vendor's reason but not the rental token", async () => {
  const send = (async (url: string, init: RequestInit = {}) => {
    if (url.endsWith("/offers")) return Response.json(offers);
    if (!(init.headers as Record<string, string>)["x-payment"])
      return Response.json({ accepts: [accepted()] }, { status: 402 });
    return Response.json(
      { error: "launch failed", rental_token: "secret-token" },
      { status: 502 },
    );
  }) as typeof fetch;
  const asked = await tensorgridOrder(order, send);
  await assert.rejects(asked.pay("0xsig"), (error: Error) => {
    assert.match(error.message, /502.*launch failed/);
    assert.doesNotMatch(error.message, /secret-token/);
    return true;
  });
});

test("stop sends the rental token and accepts an ended rental", async () => {
  const { send, requests } = fake([[200, {}]]);
  await tensorgridVendor(send).stop("gpu_1 rt_1");
  assert.match(requests[0]?.url as string, /\/rentals\/gpu_1$/);
  assert.equal(requests[0]?.init.method, "DELETE");
  assert.equal(
    new Headers(requests[0]?.init.headers).get("x-rental-token"),
    "rt_1",
  );
  await tensorgridVendor(
    fake([
      [409, {}],
      [200, { rental: { terminated_at: "2026-12-14T00:00:00Z" } }],
    ]).send,
  ).stop("gpu_1 rt_1");
});

test("a vendor that ends rentals itself is not stopped by our clock", async () => {
  const store = await testStore();
  const jobs = openJobs(store);
  await store.account("0xabc", "person");
  await store.run(
    "server",
    "INSERT INTO jobs (account_id, vendor, gpu, instance_id, status, price_micro, gri_micro, reserved_micro, max_seconds, started_at) VALUES (1, 'tensorgrid', 'a100', 'gpu_1 rt_1', 'running', 1, 1, 1, 3600, 0)",
  );
  let over = false;
  let stops = 0;
  const vendor = {
    name: "tensorgrid" as const,
    prepaid: true,
    start: async () => ({ instanceId: "" }),
    ended: async () => over,
    stop: async () => {
      stops++;
    },
  };
  // Past the paid hour by our clock, but still booting time to be given back.
  await jobs.tick([vendor], 3_900_000);
  assert.equal(stops, 0);
  over = true;
  await jobs.tick([vendor], 4_000_000);
  assert.equal(stops, 1);
});

// The meter as TensorGrid sent it for a stopped rental on 14 Dec 2026.
test("the bill is read from the meter once it has settled", async () => {
  const answer = (settled: boolean) =>
    (async () =>
      Response.json({
        rental: { meter: { settled, seconds: 253, charged: "0.110547" } },
      })) as typeof fetch;
  assert.deepEqual(await tensorgridBill("gpu_1 token", answer(true)), {
    seconds: 253,
    micro: 110_547n,
  });
  assert.equal(await tensorgridBill("gpu_1 token", answer(false)), null);
});
