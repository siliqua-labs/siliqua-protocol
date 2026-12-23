import { parseUsdToMicro } from "../shared/gri.ts";
import type { Adapter, PriceRow } from "./adapter.ts";

// Same plans the GRI Lambda collector uses: the HGX boards. The page quotes per GPU already.
// Other Lambda tables (1-Click clusters are reserved capacity, 1x/2x/4x use other names) and
// the 40 GB A100 get no badge.
const SLUG_BY_PLAN: Record<string, string> = {
  "NVIDIA HGX H100|80": "h100",
  "NVIDIA HGX B200|180": "b200",
  "NVIDIA HGX A100|80": "a100",
};

const SECTION_HEADING = "Instances pricing";

export const lambda: Adapter = {
  name: "lambda",
  matches: (url) =>
    url.hostname === "lambda.com" &&
    url.pathname.replace(/\/$/, "") === "/pricing",
  rows(doc) {
    const heading = [...doc.querySelectorAll("h2")].find(
      (h) => h.textContent?.trim() === SECTION_HEADING,
    );
    const section = heading?.closest("section");
    if (!section) return [];

    const rows: PriceRow[] = [];
    for (const tr of section.querySelectorAll("tr[data-plan]")) {
      const plan = tr.getAttribute("data-plan") ?? "";
      const vram = /^(\d+) GB$/.exec(
        tr.querySelector('td[data-label="VRAM/GPU"]')?.textContent?.trim() ??
          "",
      );
      const slug = vram ? SLUG_BY_PLAN[`${plan}|${vram[1]}`] : undefined;
      const priceCell = tr.querySelector('td[data-label^="PRICE/GPU/HR"]');
      if (!slug || !priceCell) continue;
      const price = parseUsdToMicro(priceCell.textContent ?? "");
      if (price === null) continue;
      rows.push({ anchor: priceCell, slug, pricePerGpuHourMicroUsd: price });
    }
    return rows;
  },
};
