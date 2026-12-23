import {
  type Band,
  bandOf,
  diffBps,
  formatPercent,
  formatUsd,
  type IndexValue,
  isStale,
} from "../shared/gri.ts";
import { METHODOLOGY_URL, STATUS_URL } from "../shared/snapshot.ts";
import { MARK_DATA_URI } from "./mark.ts";

const OUTLINE: Record<Band | "stale", string> = {
  above: "#7a1f2b",
  neutral: "#8a8f98",
  below: "#2e7d4f",
  stale: "#b4b8bf",
};

function el(
  doc: Document,
  tag: string,
  text?: string,
  style?: string,
): HTMLElement {
  const node = doc.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (style !== undefined) node.setAttribute("style", style);
  return node;
}

function link(doc: Document, label: string, href: string): HTMLElement {
  const a = el(
    doc,
    "a",
    label,
    "color:inherit;text-decoration:underline;margin-right:10px",
  );
  a.setAttribute("href", href);
  a.setAttribute("target", "_blank");
  a.setAttribute("rel", "noopener");
  return a;
}

function formatSigned(updatedAt: string): string {
  const d = new Date(updatedAt);
  return `${d.toISOString().slice(0, 13).replace("T", " ")}:00 UTC`;
}

export function drawBadge(
  doc: Document,
  index: IndexValue,
  priceMicroUsd: bigint,
  nowMs: number,
): HTMLElement {
  const stale = isStale(index, nowMs);
  const gri = BigInt(index.valueMicroUsd);
  const bps = stale ? 0n : diffBps(priceMicroUsd, gri);
  const colour = OUTLINE[stale ? "stale" : bandOf(bps)];

  const badge = el(
    doc,
    "span",
    undefined,
    `position:relative;display:inline-block;margin-left:8px;height:18px;line-height:18px;padding:0 8px 0 6px;` +
      `border:1px solid ${colour};border-radius:9px;font:600 11px/18px system-ui,sans-serif;` +
      `color:${stale ? "#6b7078" : "#1c1f24"};background:#fff;white-space:nowrap;cursor:default;vertical-align:middle`,
  );
  const mark = doc.createElement("img");
  mark.setAttribute("src", MARK_DATA_URI);
  mark.setAttribute("alt", "");
  mark.setAttribute("width", "10");
  mark.setAttribute("height", "12");
  mark.setAttribute(
    "style",
    `display:inline-block;width:10px;height:12px;margin:0 5px 0 0;vertical-align:-2px;${stale ? "opacity:.45" : ""}`,
  );
  badge.appendChild(mark);
  badge.appendChild(
    doc.createTextNode(stale ? "GRI stale" : `${formatPercent(bps)} vs GRI`),
  );
  badge.setAttribute("data-trutina", "badge");
  badge.setAttribute("tabindex", "0");

  const card = el(
    doc,
    "div",
    undefined,
    "display:none;position:absolute;left:0;top:24px;z-index:2147483647;min-width:230px;padding:10px 12px;" +
      "background:#fff;color:#1c1f24;border:1px solid #c9cdd3;border-radius:6px;" +
      "font:400 12px/1.5 system-ui,sans-serif;text-align:left;white-space:normal;box-shadow:0 2px 8px rgba(0,0,0,.12)",
  );
  const lines: string[] = [];
  if (stale) {
    lines.push(`Last signed value: ${formatSigned(index.updatedAt)}`);
  } else {
    lines.push(
      `Provider price: ${formatUsd(priceMicroUsd)} per GPU-hour`,
      `GRI: ${formatUsd(gri)} per GPU-hour`,
      `Signed: ${formatSigned(index.updatedAt)}`,
      `Sources: ${index.validSources}`,
    );
  }
  for (const line of lines) card.appendChild(el(doc, "div", line));
  const links = el(doc, "div", undefined, "margin-top:6px");
  links.appendChild(link(doc, "Methodology", METHODOLOGY_URL));
  links.appendChild(link(doc, "Status", STATUS_URL));
  card.appendChild(links);
  badge.appendChild(card);

  const show = () => card.style.setProperty("display", "block");
  const hide = () => card.style.setProperty("display", "none");
  badge.addEventListener("mouseenter", show);
  badge.addEventListener("mouseleave", hide);
  badge.addEventListener("focus", show);
  badge.addEventListener("blur", hide);
  return badge;
}
