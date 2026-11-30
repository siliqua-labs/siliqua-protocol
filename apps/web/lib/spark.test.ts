import assert from "node:assert/strict";
import { test } from "node:test";
import { sparkline } from "./spark.ts";

const heights = (values: string[]) =>
  sparkline(values)?.points.map((p) => Math.round(p.y));

test("a wide move uses the whole height, oldest on the left", () => {
  const spark = sparkline(["1000000", "3000000", "2000000"]);
  assert.deepEqual(
    spark?.points.map((p) => p.x),
    [0, 50, 100],
  );
  assert.deepEqual(heights(["1000000", "3000000", "2000000"]), [92, 8, 50]);
  assert.equal(spark?.low, "1000000");
  assert.equal(spark?.high, "3000000");
});

test("a small move stays small", () => {
  // One percent of the value is a tenth of the minimum span.
  assert.deepEqual(heights(["995000", "1005000"]), [54, 46]);
});

test("a flat line sits in the middle", () => {
  assert.deepEqual(heights(["5", "5", "5"]), [50, 50, 50]);
  assert.deepEqual(heights(["0", "0"]), [50, 50]);
});

test("one value makes no line", () => {
  assert.equal(sparkline(["1"]), null);
  assert.equal(sparkline([]), null);
});
