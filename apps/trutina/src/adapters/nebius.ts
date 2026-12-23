import { parseUsdToMicro } from "../shared/gri.ts";
import type { Adapter, PriceRow } from "./adapter.ts";

// Same HGX rows the GRI Nebius collector reads. The table also lists GB200/GB300 racks
// ("Contact us"), single-card SKUs and "from $x" prices; none of those get a badge.
const SLUG_BY_ROW: Record<string, string> = {
  "NVIDIA HGX B300": "b300",
  "NVIDIA HGX B200": "b200",
  "NVIDIA HGX H200": "h200",
  "NVIDIA HGX H100": "h100",
};

const ON_DEMAND_HEADER = "On-demand, GPU-hour";
const CELL = ".pc-highlight-table-block__cell";

function text(node: Element | null): string {
  return (node?.textContent ?? "").replace(/\s+/g, " ").trim();
}

export const nebius: Adapter = {
  name: "nebius",
  matches: (url) =>
    url.hostname === "nebius.com" &&
    url.pathname.replace(/\/$/, "") === "/prices",
  rows(doc) {
    const rows: PriceRow[] = [];
    for (const table of doc.querySelectorAll(
      ".pc-highlight-table-block__table",
    )) {
      const head = [
        ...table.querySelectorAll(`.pc-highlight-table-block__head ${CELL}`),
      ].map(text);
      const priceColumn = head.indexOf(ON_DEMAND_HEADER);
      if (priceColumn === -1) continue;

      for (const row of table.querySelectorAll(
        ".pc-highlight-table-block__body .pc-highlight-table-block__row",
      )) {
        const cells = [...row.querySelectorAll(CELL)];
        const slug = SLUG_BY_ROW[text(cells[0] ?? null)];
        const priceCell = cells[priceColumn];
        if (!slug || !priceCell) continue;
        const price = parseUsdToMicro(text(priceCell));
        if (price === null) continue;
        const anchor = priceCell.querySelector("p") ?? priceCell;
        rows.push({ anchor, slug, pricePerGpuHourMicroUsd: price });
      }
    }
    return rows;
  },
};
