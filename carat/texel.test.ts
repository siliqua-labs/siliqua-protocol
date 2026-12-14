import assert from "node:assert/strict";
import { test } from "node:test";
import { NotStarted } from "./jobs.ts";
import {
  checkPrice,
  type Price,
  type TexelRental,
  texelVendor,
  typedData,
} from "./texel.ts";

const price: Price = {
  scheme: "exact",
  network: "eip155:4663",
  amount: "103834",
  asset: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168",
  payTo: "0x0F9Ca8534Fe3E2282d3E483861319381219445f0",
  extra: { name: "Global Dollar", version: "1" },
};

const asked: [number, object, Record<string, string>] = [
  402,
  {},
  {
    "payment-required": Buffer.from(
      JSON.stringify({ x402Version: 2, resource: {}, accepts: [price] }),
    ).toString("base64"),
  },
];

// Answers are consumed in order; every request is kept for the assertions.
function fakeTexel(
  answers: [number, object, Record<string, string>?][],
  change: Partial<TexelRental> = {},
) {
  const requests: { url: string; headers: Record<string, string> }[] = [];
  let signed = 0;
  const send = (async (url: string, init: RequestInit = {}) => {
    requests.push({ url, headers: init.headers as Record<string, string> });
    const answer = answers.shift();
    assert.ok(answer, `unexpected request to ${url}`);
    const [status, body, headers] = answer;
    return new Response(JSON.stringify(body), { status, headers });
  }) as typeof fetch;
  const vendor = texelVendor(
    {
      wallet: {
        address: "0xabc",
        sign: async () => {
          signed++;
          return "0xsig";
        },
      },
      sshKey: "ssh-ed25519 AAAA test",
      minutes: 10,
      maxAmount: 150_000n,
      ...change,
    },
    send,
  );
  return { vendor, requests, signatures: () => signed };
}

test("start asks the price, signs it once and returns the instance", async () => {
  const { vendor, requests, signatures } = fakeTexel([
    asked,
    [201, { id: "ins_1" }],
  ]);
  assert.deepEqual(await vendor.start("4090"), { instanceId: "ins_1" });
  assert.equal(signatures(), 1);
  assert.equal(requests[0]?.headers["payment-signature"], undefined);
  assert.equal(requests[1]?.headers.authorization, undefined);
  const payment = JSON.parse(
    Buffer.from(
      requests[1]?.headers["payment-signature"] as string,
      "base64",
    ).toString(),
  );
  assert.equal(payment.payload.signature, "0xsig");
  assert.equal(payment.payload.authorization.value, "103834");
});

test("a price above the limit is never signed", async () => {
  const { vendor, signatures } = fakeTexel([asked], { maxAmount: 103_833n });
  await assert.rejects(vendor.start("4090"), NotStarted);
  assert.equal(signatures(), 0);
});

test("a failure before the payment is sent is NotStarted", async () => {
  await assert.rejects(fakeTexel([[500, {}]]).vendor.start("4090"), NotStarted);
  await assert.rejects(fakeTexel([]).vendor.start("tpu"), NotStarted);
  await assert.rejects(
    fakeTexel([], { minutes: 9 }).vendor.start("4090"),
    NotStarted,
  );
});

test("after the payment is sent only a clear refusal is NotStarted", async () => {
  for (const status of [402, 503]) {
    await assert.rejects(
      fakeTexel([asked, [status, {}]]).vendor.start("4090"),
      NotStarted,
    );
  }
  for (const status of [408, 500]) {
    await assert.rejects(
      fakeTexel([asked, [status, {}]]).vendor.start("4090"),
      (error) => !(error instanceof NotStarted),
    );
  }
});

test("stop needs no key and accepts an instance that had already ended", async () => {
  const { vendor, requests } = fakeTexel([[200, { status: "ended" }]]);
  await vendor.stop("ins_1");
  assert.equal(
    requests[0]?.url,
    "https://texel.run/api/v1/instances/ins_1/terminate",
  );
  assert.equal(requests[0]?.headers.authorization, undefined);
  await fakeTexel([
    [409, {}],
    [200, { status: "ended" }],
  ]).vendor.stop("ins_1");
});

test("stop throws while the instance still runs, so it is retried", async () => {
  await assert.rejects(
    fakeTexel([
      [500, {}],
      [200, { status: "running" }],
    ]).vendor.stop("ins_1"),
    /did not end/,
  );
});

test("the signature covers exactly the asked transfer, for two minutes", () => {
  const data = typedData(checkPrice(price, 150_000n), "0xabc", 1000, "0x01");
  assert.equal(data.message.to, price.payTo);
  assert.equal(data.message.validBefore, "1120");
});

test("another payee, token or chain is not signed", () => {
  for (const change of [
    { payTo: "0x0000000000000000000000000000000000000001" },
    { asset: "0x0000000000000000000000000000000000000002" },
    { network: "eip155:8453" },
    { amount: "-1" },
  ]) {
    assert.throws(
      () => checkPrice({ ...price, ...change }, 150_000n),
      /refusing/,
    );
  }
});
