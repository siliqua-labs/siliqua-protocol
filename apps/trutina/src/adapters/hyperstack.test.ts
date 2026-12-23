import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseHTML } from "linkedom";
import { hyperstack } from "./hyperstack.ts";

const html = readFileSync(
  new URL("../../test/snapshots/hyperstack.html", import.meta.url),
  "utf8",
);

test("hyperstack reads only the on-demand SXM and board rows", () => {
  const { document } = parseHTML(html);
  const rows = hyperstack.rows(document as unknown as Document);
  const slugs = rows.map((r) => r.slug).sort();
  assert.deepEqual(slugs, ["a100", "b200", "b300", "h100", "h200"]);
  for (const row of rows) {
    assert.ok(row.pricePerGpuHourMicroUsd > 0n);
  }
});

test("hyperstack matches the public pricing path only", () => {
  assert.equal(
    hyperstack.matches(new URL("https://www.hyperstack.cloud/gpu-pricing")),
    true,
  );
  assert.equal(
    hyperstack.matches(new URL("https://console.hyperstack.cloud/billing")),
    false,
  );
});
