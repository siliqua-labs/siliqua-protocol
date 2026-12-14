import assert from "node:assert/strict";
import { test } from "node:test";
import { quote, tensorgridOffers, texelOffers, toMicro } from "./quote.ts";

const now = new Date("2026-12-13T16:00:00Z");
const gri = {
  valueMicroUsd: 450_000n,
  status: "LIVE",
  updatedAt: new Date("2026-12-13T14:00:00Z"),
};

test("prices are read without float arithmetic", () => {
  assert.equal(toMicro(0.89), 890_000n);
  assert.equal(toMicro("0.66"), 660_000n);
  assert.throws(() => toMicro("-1"));
});

test("texel price is the rate times the credit price", () => {
  const payload = {
    open: ["rtx-4090"],
    data: [{ id: "rtx-4090", rateCreditsPerHour: 0.89 }],
  };
  assert.equal(texelOffers(payload, "4090")[0]?.microUsdPerHour, 623_000n);
  assert.deepEqual(texelOffers(payload, "h100"), []);
});

test("tensorgrid drops non-SXM, multi-GPU and unrentable offers", () => {
  const offer = {
    gpu: "H100",
    instance_type: "H100_sxm5",
    num_gpus: 1,
    rentable: true,
    our_usdc_per_hour: "3.3",
  };
  const payload = {
    offers: [
      offer,
      { ...offer, instance_type: "H100" },
      { ...offer, num_gpus: 8 },
      { ...offer, rentable: false },
    ],
  };
  assert.equal(tensorgridOffers(payload, "h100").length, 1);
});

test("tensorgrid shows one row, its cheapest machine", () => {
  const offer = {
    rentable: true,
    num_gpus: 1,
    gpu: "A100_80G",
    instance_type: "A100_sxm4_80G",
    our_usdc_per_hour: "2",
    max_minutes_now: 120,
  };
  const offers = [offer, { ...offer, our_usdc_per_hour: "1.573" }];
  assert.deepEqual(tensorgridOffers({ offers }, "a100"), [
    { vendor: "tensorgrid", microUsdPerHour: 1_573_000n },
  ]);
  const short = { ...offer, our_usdc_per_hour: "1", max_minutes_now: 21 };
  assert.deepEqual(tensorgridOffers({ offers: [short, offer] }, "a100"), [
    { vendor: "tensorgrid", microUsdPerHour: 2_000_000n },
  ]);
  assert.deepEqual(tensorgridOffers({ offers: [short] }, "a100"), [
    { vendor: "tensorgrid", microUsdPerHour: 1_000_000n, maxMinutes: 21 },
  ]);
});

test("the ceiling is inclusive and offers are sorted by price", () => {
  const offers = [
    { vendor: "tensorgrid", microUsdPerHour: 660_000n },
    { vendor: "texel", microUsdPerHour: 450_000n },
  ] as const;
  const result = quote(gri, [...offers], 10_000n, 2n, now);
  assert.deepEqual(
    result.offers.map((o) => [o.vendor, o.withinCeiling]),
    [
      ["texel", true],
      ["tensorgrid", false],
    ],
  );
  assert.equal(result.offers[0]?.totalMicroUsd, 900_000n);
  assert.equal(result.mayBuy, true);
});

test("a GRI older than 3 hours or not LIVE cannot be bought against", () => {
  assert.equal(
    quote(gri, [], 10_000n, 1n, new Date("2026-12-13T17:00:01Z")).mayBuy,
    false,
  );
  assert.equal(
    quote({ ...gri, status: "STALE" }, [], 10_000n, 1n, now).mayBuy,
    false,
  );
});
