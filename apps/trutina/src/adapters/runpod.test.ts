import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseHTML } from "linkedom";
import { runpod } from "./runpod.ts";

const html = readFileSync(
  new URL("../../test/snapshots/runpod.html", import.meta.url),
  "utf8",
);

test("runpod reads the six GRI classes and skips PCIe, NVL and clusters", () => {
  const { document } = parseHTML(html);
  const rows = runpod.rows(document as unknown as Document);
  assert.deepEqual(rows.map((r) => r.slug).sort(), [
    "4090",
    "a100",
    "b200",
    "b300",
    "h100",
    "h200",
  ]);
  const h100 = rows.find((r) => r.slug === "h100");
  assert.equal(h100?.pricePerGpuHourMicroUsd, 4_390_000n);
});

test("runpod skips a row whose shown price is not the Secure Cloud price", () => {
  const { document } = parseHTML(html);
  const box = document.querySelector(".gpu_table-price");
  box?.querySelector(".active-price")?.replaceChildren("0.01");
  const rows = runpod.rows(document as unknown as Document);
  assert.equal(rows.length, 5);
});

test("runpod matches the public pricing path only", () => {
  assert.equal(runpod.matches(new URL("https://www.runpod.io/pricing")), true);
  assert.equal(
    runpod.matches(new URL("https://console.runpod.io/billing")),
    false,
  );
});
