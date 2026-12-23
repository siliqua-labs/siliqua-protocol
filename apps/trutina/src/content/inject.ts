import type { Adapter } from "../adapters/adapter.ts";
import { hyperstack } from "../adapters/hyperstack.ts";
import { lambda } from "../adapters/lambda.ts";
import { nebius } from "../adapters/nebius.ts";
import { runpod } from "../adapters/runpod.ts";
import { vastai } from "../adapters/vastai.ts";
import { GET_SNAPSHOT, type GriReply } from "../shared/snapshot.ts";
import { drawBadge } from "./badge.ts";

const ADAPTERS: Adapter[] = [lambda, hyperstack, runpod, vastai, nebius];

const adapter = ADAPTERS.find((a) => a.matches(new URL(location.href)));

async function paint(active: Adapter): Promise<void> {
  const reply = await chrome.runtime.sendMessage<GriReply>({
    type: GET_SNAPSHOT,
  });
  if (!reply.ok) {
    console.error("trutina: no GRI values available", reply.error);
    return;
  }
  const bySlug = new Map(reply.snapshot.indexes.map((i) => [i.slug, i]));
  const now = Date.now();
  for (const row of active.rows(document)) {
    const index = bySlug.get(row.slug);
    if (index === undefined) continue;
    // Single-page sites re-render and change prices, so a badge is redrawn when the price or the
    // signed value behind it changed. An unchanged key keeps the observer from looping.
    const key = `${row.pricePerGpuHourMicroUsd}:${index.updatedAt}:${index.status}`;
    const existing = row.anchor.querySelector('[data-trutina="badge"]');
    if (existing?.getAttribute("data-trutina-key") === key) continue;
    existing?.remove();
    const badge = drawBadge(document, index, row.pricePerGpuHourMicroUsd, now);
    badge.setAttribute("data-trutina-key", key);
    row.anchor.appendChild(badge);
  }
}

if (adapter !== undefined) {
  const run = () => {
    paint(adapter).catch((error) =>
      console.error("trutina: paint failed", error),
    );
  };
  run();
  // Pricing pages render tabs and tables after load; paint again when the DOM changes.
  let timer: number | undefined;
  new MutationObserver(() => {
    window.clearTimeout(timer);
    timer = window.setTimeout(run, 400);
  }).observe(document.body, { childList: true, subtree: true });
}
