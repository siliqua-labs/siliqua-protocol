import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseHTML } from "linkedom";
import { lambda } from "./lambda.ts";

const html = readFileSync(
  new URL("../../test/snapshots/lambda.html", import.meta.url),
  "utf8",
);

test("lambda reads only the HGX plans in the instances section", () => {
  const { document } = parseHTML(html);
  const rows = lambda.rows(document as unknown as Document);
  assert.deepEqual(
    rows.map((r) => [r.slug, r.pricePerGpuHourMicroUsd]),
    [
      ["b200", 7_690_000n],
      ["h100", 4_590_000n],
      ["a100", 3_190_000n],
    ],
  );
});

test("lambda matches the public pricing path only", () => {
  assert.equal(lambda.matches(new URL("https://lambda.com/pricing")), true);
  assert.equal(lambda.matches(new URL("https://lambda.com/pricing/")), true);
  assert.equal(lambda.matches(new URL("https://lambda.com/login")), false);
  assert.equal(
    lambda.matches(new URL("https://cloud.lambda.com/pricing")),
    false,
  );
});
