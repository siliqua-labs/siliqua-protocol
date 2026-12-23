import assert from "node:assert/strict";
import { test } from "node:test";
import {
  diffBps,
  percentLabel,
  priceFromOffset,
  toneOf,
} from "./trutinaPreview.ts";

test("a price built from an offset reads back as that offset", () => {
  const gri = 4_190_000n;
  for (const offset of [-800n, 100n, 1200n]) {
    assert.equal(diffBps(priceFromOffset(gri, offset), gri), offset);
  }
});

test("tone follows the 2 percent band and is inclusive at the edge", () => {
  assert.equal(toneOf(200n), "neutral");
  assert.equal(toneOf(201n), "above");
  assert.equal(toneOf(-200n), "neutral");
  assert.equal(toneOf(-201n), "below");
});

test("labels use the minus sign and round half away from zero", () => {
  assert.equal(percentLabel(1200n), "+12%");
  assert.equal(percentLabel(-800n), "\u22128%");
  assert.equal(percentLabel(150n), "+2%");
  assert.equal(percentLabel(-150n), "\u22122%");
  assert.equal(percentLabel(20n), "0%");
});
