import { parseUsdToMicro } from "../shared/gri.ts";
import type { Adapter, PriceRow } from "./adapter.ts";

// Same rows the GRI Hyperstack collector reads. NVLink and PCIe variants get no badge.
const SLUG_BY_ROW: Record<string, string> = {
  "NVIDIA H100 SXM|80": "h100",
  "NVIDIA A100 SXM|80": "a100",
  "NVIDIA H200 SXM|141": "h200",
  "NVIDIA B200|192": "b200",
  "NVIDIA B300|288": "b300",
};

const SECTION_HEADING = "On-Demand GPU Pricing";
const ROW = "a.hsc-prcb-acc_b_tr";

function text(node: Element | null): string {
  return (node?.textContent ?? "").replace(/\s+/g, " ").trim();
}

export const hyperstack: Adapter = {
  name: "hyperstack",
  matches: (url) =>
    url.hostname === "www.hyperstack.cloud" &&
    url.pathname.replace(/\/$/, "") === "/gpu-pricing",
  rows(doc) {
    const heading = [...doc.querySelectorAll("h2")].find(
      (h) => text(h) === SECTION_HEADING,
    );
    // The page has several GPU tables; only the one under the on-demand heading is read.
    let block: Element | null = heading?.parentElement ?? null;
    while (block && block.querySelector(ROW) === null) {
      block = block.parentElement;
    }
    if (!block) return [];

    const rows: PriceRow[] = [];
    for (const tr of block.querySelectorAll(ROW)) {
      const name = text(tr.querySelector(".hsc-prcb-acc_info_txt"));
      const vram = text(tr.querySelector(".hsc-prcb-acc_b_col2"));
      const slug = SLUG_BY_ROW[`${name}|${vram}`];
      const priceCell = tr.querySelector(".hsc-prcb-acc_b_col5 p");
      if (!slug || !priceCell) continue;
      const price = parseUsdToMicro(text(priceCell));
      if (price === null) continue;
      rows.push({ anchor: priceCell, slug, pricePerGpuHourMicroUsd: price });
    }
    return rows;
  },
};
