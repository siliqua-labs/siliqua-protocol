import assert from "node:assert/strict";
import { test } from "node:test";
import { sparklinePoints } from "./sparkline.ts";

test("sparkline maps the lowest value to the bottom and the highest to the top", () => {
  assert.equal(sparklinePoints(["1", "3"], 60, 20), "0.0,18.0 60.0,2.0");
});

test("sparkline draws a flat line in the middle when nothing moved", () => {
  assert.equal(
    sparklinePoints(["5", "5", "5"], 60, 20),
    "0.0,10.0 30.0,10.0 60.0,10.0",
  );
});

test("sparkline returns nothing for fewer than two points", () => {
  assert.equal(sparklinePoints([], 60, 20), "");
  assert.equal(sparklinePoints(["1"], 60, 20), "");
});
