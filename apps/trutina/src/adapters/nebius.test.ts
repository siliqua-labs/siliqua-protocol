import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseHTML } from "linkedom";
import { nebius } from "./nebius.ts";

const html = readFileSync(
  new URL("../../test/snapshots/nebius.html", import.meta.url),
  "utf8",
);

test("nebius reads the four HGX on-demand prices", () => {
  const { document } = parseHTML(html);
  const rows = nebius.rows(document as unknown as Document);
  assert.deepEqual(
    rows.map((r) => [r.slug, r.pricePerGpuHourMicroUsd]),
    [
      ["b300", 9_500_000n],
      ["b200", 8_500_000n],
      ["h200", 5_400_000n],
      ["h100", 4_500_000n],
    ],
  );
});

test("nebius ignores a table without the on-demand column", () => {
  const { document } = parseHTML(
    html.replaceAll("On-demand, GPU-hour", "Other"),
  );
  assert.equal(nebius.rows(document as unknown as Document).length, 0);
});

test("nebius matches the public prices path only", () => {
  assert.equal(nebius.matches(new URL("https://nebius.com/prices")), true);
  assert.equal(
    nebius.matches(new URL("https://console.nebius.com/billing")),
    false,
  );
});
