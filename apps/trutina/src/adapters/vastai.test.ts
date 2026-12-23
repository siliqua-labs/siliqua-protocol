import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseHTML } from "linkedom";
import { vastai } from "./vastai.ts";

const html = readFileSync(
  new URL("../../test/snapshots/vastai.html", import.meta.url),
  "utf8",
);

test("vastai divides the machine price by its GPU count and applies the VRAM split", () => {
  const { document } = parseHTML(html);
  const rows = vastai.rows(document as unknown as Document);
  assert.deepEqual(
    rows.map((r) => [r.slug, r.pricePerGpuHourMicroUsd]),
    [
      ["4090", 483_000n],
      ["4090", 500_000n],
      ["h100", 2_000_000n],
    ],
  );
});

test("vastai skips the 48 GB 4090, H200 NVL and truncated names", () => {
  const { document } = parseHTML(html);
  const rows = vastai.rows(document as unknown as Document);
  assert.equal(rows.length, 3);
});

test("vastai skips cards without a RENT button", () => {
  const { document } = parseHTML(html.replaceAll("Rent", "Bid"));
  assert.equal(vastai.rows(document as unknown as Document).length, 0);
});

test("vastai matches the search page only", () => {
  assert.equal(vastai.matches(new URL("https://cloud.vast.ai/create/")), true);
  assert.equal(
    vastai.matches(new URL("https://cloud.vast.ai/billing/")),
    false,
  );
});
