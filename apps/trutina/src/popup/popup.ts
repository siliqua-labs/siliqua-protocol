import { loadAlerts, saveAlerts } from "../shared/alert-store.ts";
import {
  addAlert,
  createAlert,
  type Direction,
  MAX_ALERTS,
  removeAlert,
} from "../shared/alerts.ts";
import { CLASSES, classLabel } from "../shared/classes.ts";
import {
  formatPercent,
  formatUsd,
  type IndexValue,
  isStale,
  parseUsdToMicro,
} from "../shared/gri.ts";
import {
  GET_SNAPSHOT,
  type GriReply,
  METHODOLOGY_URL,
  STATUS_URL,
} from "../shared/snapshot.ts";
import { sparklinePoints } from "./sparkline.ts";

const SVG_NS = "http://www.w3.org/2000/svg";
const SPARK_W = 76;
const SPARK_H = 26;

function el(tag: string, className?: string, text?: string): HTMLElement {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function signedAt(updatedAt: string, nowMs: number): string {
  const d = new Date(updatedAt);
  if (Number.isNaN(d.getTime())) return "unknown";
  const iso = d.toISOString();
  const time = `${iso.slice(11, 16)} UTC`;
  // The date is shown only when the value was not signed today (UTC).
  return iso.slice(0, 10) === new Date(nowMs).toISOString().slice(0, 10)
    ? time
    : `${iso.slice(5, 10)} ${time}`;
}

function sparkline(values: string[], stale: boolean): SVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("width", String(SPARK_W));
  svg.setAttribute("height", String(SPARK_H));
  svg.setAttribute("viewBox", `0 0 ${SPARK_W} ${SPARK_H}`);
  svg.setAttribute("aria-hidden", "true");
  const points = sparklinePoints(values, SPARK_W, SPARK_H);
  if (points) {
    const line = document.createElementNS(SVG_NS, "polyline");
    line.setAttribute("points", points);
    line.setAttribute("fill", "none");
    line.setAttribute("stroke", stale ? "#b4b8bf" : "#1c1f24");
    line.setAttribute("stroke-width", "1.25");
    line.setAttribute("stroke-linejoin", "round");
    svg.appendChild(line);
    const last = points.split(" ").pop()?.split(",");
    if (last?.[0] !== undefined && last[1] !== undefined) {
      const dot = document.createElementNS(SVG_NS, "circle");
      dot.setAttribute("cx", String(Number(last[0]) - 1.5));
      dot.setAttribute("cy", last[1]);
      dot.setAttribute("r", "2");
      dot.setAttribute("fill", stale ? "#b4b8bf" : "#6d001a");
      svg.appendChild(dot);
    }
  }
  return svg;
}

function row(label: string, index: IndexValue | undefined, now: number) {
  const item = el("li", "row");
  const info = el("div", "info");
  info.appendChild(el("span", "class", label));
  if (index === undefined) {
    item.appendChild(info);
    item.appendChild(el("span", "spark"));
    const none = el("div", "figure");
    none.appendChild(el("span", "pill", "no value"));
    item.appendChild(none);
    return item;
  }
  const stale = isStale(index, now);
  if (stale) item.classList.add("stale");
  const detail = stale
    ? `last signed ${signedAt(index.updatedAt, now)}`
    : `signed ${signedAt(index.updatedAt, now)} \u00b7 ${index.validSources} sources`;
  info.appendChild(el("span", "signed", detail));
  item.appendChild(info);

  const spark = el("span", "spark");
  spark.appendChild(sparkline(index.trend7d, stale));
  item.appendChild(spark);

  const figure = el("div", "figure");
  if (stale) {
    figure.appendChild(el("span", "pill", "GRI stale"));
  } else {
    figure.appendChild(
      el("span", "value", formatUsd(BigInt(index.valueMicroUsd))),
    );
    figure.appendChild(
      el("span", "change", formatPercent(BigInt(index.change24hBps))),
    );
  }
  item.appendChild(figure);
  return item;
}

function link(label: string, href: string): HTMLElement {
  const a = el("a", undefined, label);
  a.setAttribute("href", href);
  a.setAttribute("target", "_blank");
  a.setAttribute("rel", "noopener");
  return a;
}

let snapshotIndexes: IndexValue[] = [];

function footer(view: "prices" | "alerts", onToggle: () => void): HTMLElement {
  const foot = el("footer");
  foot.appendChild(
    el(
      "p",
      "note",
      "GRI is signed hourly on Robinhood Chain. Not financial advice.",
    ),
  );
  const links = el("p", "links");
  const toggle = el(
    "button",
    "linklike",
    view === "prices" ? "Alerts" : "Back to prices",
  );
  toggle.setAttribute("type", "button");
  toggle.addEventListener("click", onToggle);
  links.appendChild(toggle);
  links.appendChild(link("Methodology", METHODOLOGY_URL));
  links.appendChild(link("Status", STATUS_URL));
  foot.appendChild(links);
  return foot;
}

function showPrices(app: HTMLElement, reply: GriReply): void {
  app.replaceChildren();
  if (!reply.ok) {
    console.error("trutina: no GRI values available", reply.error);
    app.appendChild(el("p", "error", "GRI is unavailable right now."));
  } else {
    const list = el("ul", "rows");
    const bySlug = new Map(reply.snapshot.indexes.map((i) => [i.slug, i]));
    const now = Date.now();
    for (const [slug, label] of CLASSES) {
      list.appendChild(row(label, bySlug.get(slug), now));
    }
    app.appendChild(list);
  }
  app.appendChild(footer("prices", () => void showAlerts(app, reply)));
}

function field(labelText: string, control: HTMLElement): HTMLElement {
  const wrap = el("label", "field");
  wrap.appendChild(el("span", "field-label", labelText));
  wrap.appendChild(control);
  return wrap;
}

async function showAlerts(app: HTMLElement, reply: GriReply): Promise<void> {
  app.replaceChildren();
  const alerts = await loadAlerts();
  const section = el("section", "alerts");
  section.appendChild(
    el("h2", undefined, `Alerts (${alerts.length} of ${MAX_ALERTS})`),
  );
  section.appendChild(
    el(
      "p",
      "hint",
      "Checked once an hour. You get one notification when GRI reaches your line.",
    ),
  );

  const classSelect = el("select") as HTMLSelectElement;
  for (const [slug, label] of CLASSES) {
    const option = el("option", undefined, label) as HTMLOptionElement;
    option.value = slug;
    classSelect.appendChild(option);
  }
  const directionSelect = el("select") as HTMLSelectElement;
  for (const [value, label] of [
    ["below", "At or below"],
    ["above", "At or above"],
  ] as const) {
    const option = el("option", undefined, label) as HTMLOptionElement;
    option.value = value;
    directionSelect.appendChild(option);
  }
  const priceInput = el("input") as HTMLInputElement;
  priceInput.setAttribute("type", "text");
  priceInput.setAttribute("inputmode", "decimal");
  priceInput.setAttribute("placeholder", "3.50");
  priceInput.setAttribute("autocomplete", "off");

  const form = el("form", "alert-form");
  form.appendChild(field("GPU class", classSelect));
  form.appendChild(field("When GRI is", directionSelect));
  form.appendChild(field("USD per GPU-hour", priceInput));
  const add = el("button", "primary", "Add alert");
  add.setAttribute("type", "submit");
  form.appendChild(add);
  const message = el("p", "form-error");
  form.appendChild(message);

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    message.textContent = "";
    const price = parseUsdToMicro(priceInput.value);
    if (price === null || price <= 0n) {
      message.textContent = "Enter a price in USD, for example 3.50.";
      return;
    }
    const slug = classSelect.value;
    const current = snapshotIndexes.find((i) => i.slug === slug);
    const currentValue =
      current && !isStale(current, Date.now())
        ? BigInt(current.valueMicroUsd)
        : null;
    try {
      const next = addAlert(
        alerts,
        createAlert(
          crypto.randomUUID(),
          slug,
          directionSelect.value as Direction,
          price,
          currentValue,
        ),
      );
      saveAlerts(next)
        .then(() => showAlerts(app, reply))
        .catch((error) => {
          console.error("trutina: could not save the alert", error);
          message.textContent = "Could not save the alert.";
        });
    } catch (error) {
      message.textContent =
        error instanceof Error ? error.message : "Could not add the alert.";
    }
  });
  section.appendChild(form);

  const list = el("ul", "alert-list");
  for (const alert of alerts) {
    const item = el("li", "alert-item");
    item.appendChild(
      el(
        "span",
        undefined,
        `${classLabel(alert.slug)} ${alert.direction === "below" ? "at or below" : "at or above"} ${formatUsd(BigInt(alert.priceMicroUsd))}`,
      ),
    );
    const del = el("button", "linklike", "Delete");
    del.setAttribute("type", "button");
    del.addEventListener("click", () => {
      saveAlerts(removeAlert(alerts, alert.id))
        .then(() => showAlerts(app, reply))
        .catch((error) =>
          console.error("trutina: could not delete the alert", error),
        );
    });
    item.appendChild(del);
    list.appendChild(item);
  }
  section.appendChild(list);
  app.appendChild(section);
  app.appendChild(footer("alerts", () => showPrices(app, reply)));
}

async function main(): Promise<void> {
  const app = document.getElementById("app");
  if (!app) throw new Error("popup root missing");
  const reply = await chrome.runtime.sendMessage<GriReply>({
    type: GET_SNAPSHOT,
  });
  if (reply.ok) snapshotIndexes = reply.snapshot.indexes;
  showPrices(app, reply);
}

main().catch((error) => console.error("trutina: popup failed", error));
