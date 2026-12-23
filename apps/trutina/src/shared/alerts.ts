import { classLabel } from "./classes.ts";
import { formatUsd, type IndexValue, isStale } from "./gri.ts";

export const MAX_ALERTS = 10;

export type Direction = "above" | "below";

export interface Alert {
  id: string;
  slug: string;
  direction: Direction;
  priceMicroUsd: string;
  /** True when the line has not been crossed yet. A fired alert re-arms once the value returns. */
  armed: boolean;
}

export interface Fired {
  alert: Alert;
  valueMicroUsd: bigint;
}

function isMet(alert: Alert, valueMicroUsd: bigint): boolean {
  const line = BigInt(alert.priceMicroUsd);
  return alert.direction === "above"
    ? valueMicroUsd >= line
    : valueMicroUsd <= line;
}

// An alert whose line is already crossed when it is made stays quiet until the value goes back
// and crosses again, so setting "below $4" while GRI is $3.90 does not fire at once.
export function createAlert(
  id: string,
  slug: string,
  direction: Direction,
  priceMicroUsd: bigint,
  currentValueMicroUsd: bigint | null,
): Alert {
  if (priceMicroUsd <= 0n) throw new Error("alert price must be positive");
  const alert: Alert = {
    id,
    slug,
    direction,
    priceMicroUsd: priceMicroUsd.toString(),
    armed: true,
  };
  if (currentValueMicroUsd !== null && isMet(alert, currentValueMicroUsd)) {
    alert.armed = false;
  }
  return alert;
}

export function addAlert(alerts: Alert[], alert: Alert): Alert[] {
  if (alerts.length >= MAX_ALERTS) {
    throw new Error(`at most ${MAX_ALERTS} alerts`);
  }
  return [...alerts, alert];
}

export function removeAlert(alerts: Alert[], id: string): Alert[] {
  return alerts.filter((a) => a.id !== id);
}

// A stale or missing value changes nothing: an old number never fires or re-arms an alert.
export function evaluate(
  alerts: Alert[],
  indexes: IndexValue[],
  nowMs: number,
): { alerts: Alert[]; fired: Fired[] } {
  const bySlug = new Map(indexes.map((i) => [i.slug, i]));
  const fired: Fired[] = [];
  const next = alerts.map((alert) => {
    const index = bySlug.get(alert.slug);
    if (index === undefined || isStale(index, nowMs)) return alert;
    const value = BigInt(index.valueMicroUsd);
    const met = isMet(alert, value);
    if (alert.armed && met) {
      fired.push({ alert, valueMicroUsd: value });
      return { ...alert, armed: false };
    }
    if (!alert.armed && !met) return { ...alert, armed: true };
    return alert;
  });
  return { alerts: next, fired };
}

export function alertMessage(fired: Fired): string {
  const { alert, valueMicroUsd } = fired;
  return `${classLabel(alert.slug)} GRI is ${formatUsd(valueMicroUsd)}, ${alert.direction} your ${formatUsd(BigInt(alert.priceMicroUsd))} line`;
}
