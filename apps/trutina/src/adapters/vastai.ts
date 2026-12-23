import { parseUsdToMicro, perGpuHour } from "../shared/gri.ts";
import type { Adapter, PriceRow } from "./adapter.ts";

// Same classes and VRAM split the GRI Vast.ai collector uses: the VRAM bounds separate SKUs
// that share a name (RTX 4090 also comes as 48 GB). The page rounds VRAM to whole GB, so the
// bounds are in GB. Names the card truncates ("RTX PRO 6...") and every other GPU get no badge.
const RULES: Record<string, { slug: string; minGb: number; maxGb: number }> = {
  "H100 SXM": { slug: "h100", minGb: 78, maxGb: 84 },
  H200: { slug: "h200", minGb: 138, maxGb: 147 },
  B200: { slug: "b200", minGb: 176, maxGb: 186 },
  B300: { slug: "b300", minGb: 258, maxGb: 290 },
  "A100 SXM4": { slug: "a100", minGb: 78, maxGb: 83 },
  "RTX 4090": { slug: "4090", minGb: 23, maxGb: 25 },
};

const NAME = /^(\d+)x (.+)$/;
const VRAM = /^(\d+(?:\.\d+)?) ?GB ?VRAM$/;
const PRICE = /^\$(\d+(?:\.\d+)?)\/hr/;

function text(node: Element): string {
  return (node.textContent ?? "").replace(/\s+/g, " ").trim();
}

// Hashed CSS class names change between releases, so cards are read by their text.
function deepest(row: Element, test: (t: string) => boolean): Element | null {
  let found: Element | null = null;
  for (const el of row.querySelectorAll("*")) {
    if (test(text(el))) found = el;
  }
  return found;
}

export const vastai: Adapter = {
  name: "vastai",
  matches: (url) =>
    (url.hostname === "cloud.vast.ai" || url.hostname === "console.vast.ai") &&
    url.pathname.replace(/\/$/, "") === "/create",
  rows(doc) {
    const rows: PriceRow[] = [];
    for (const card of doc.querySelectorAll(".machine-row")) {
      // Offers without a Rent button are skipped. Not verified: whether interruptible offers show a different button in the logged-in view.
      const button = [...card.querySelectorAll("button")].map(text);
      if (!button.some((b) => /^rent$/i.test(b))) continue;

      const nameEl = deepest(card, (t) => NAME.test(t));
      const nameMatch = nameEl ? NAME.exec(text(nameEl)) : null;
      const vramEl = deepest(card, (t) => VRAM.test(t));
      const vramMatch = vramEl ? VRAM.exec(text(vramEl)) : null;
      const priceEl = deepest(card, (t) => PRICE.test(t));
      const priceMatch = priceEl ? PRICE.exec(text(priceEl)) : null;
      if (!nameMatch || !vramMatch || !priceEl || !priceMatch) continue;

      const rule = RULES[nameMatch[2] ?? ""];
      const gb = Number(vramMatch[1]);
      if (!rule || gb < rule.minGb || gb > rule.maxGb) continue;

      const total = parseUsdToMicro(priceMatch[1] ?? "");
      if (total === null) continue;
      rows.push({
        anchor: priceEl,
        slug: rule.slug,
        pricePerGpuHourMicroUsd: perGpuHour(total, Number(nameMatch[1])),
      });
    }
    return rows;
  },
};
