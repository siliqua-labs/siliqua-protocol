import { parseUsdToMicro } from "../shared/gri.ts";
import type { Adapter, PriceRow } from "./adapter.ts";

// Same GPUs the GRI RunPod collector reads. PCIe, NVL and other variants get no badge.
const SLUG_BY_NAME: Record<string, string> = {
  "H100 SXM": "h100",
  "A100 SXM": "a100",
  H200: "h200",
  B200: "b200",
  B300: "b300",
  "RTX 4090": "4090",
};

function text(node: Element | null): string {
  return (node?.textContent ?? "").replace(/\s+/g, " ").trim();
}

export const runpod: Adapter = {
  name: "runpod",
  matches: (url) =>
    url.hostname === "www.runpod.io" &&
    url.pathname.replace(/\/$/, "") === "/pricing",
  rows(doc) {
    const rows: PriceRow[] = [];
    // Reserved cluster rows use other classes (clusters_list-item) and are not read.
    for (const row of doc.querySelectorAll(".gpu_table-row")) {
      const slug = SLUG_BY_NAME[text(row.querySelector(".gpu_name"))];
      const priceBox = row.querySelector(".gpu_table-price");
      if (!slug || !priceBox) continue;
      // data-secure is the Secure Cloud on-demand price the GRI collector reads. If the page
      // is showing another price (a different cloud tab), the row gets no badge.
      const secure = parseUsdToMicro(
        priceBox.getAttribute("data-secure") ?? "",
      );
      const shown = parseUsdToMicro(
        text(priceBox.querySelector(".active-price")),
      );
      if (secure === null || shown === null || secure !== shown) continue;
      rows.push({ anchor: priceBox, slug, pricePerGpuHourMicroUsd: shown });
    }
    return rows;
  },
};
