import type { Alert } from "./alerts.ts";

const ALERTS_KEY = "alerts";

export async function loadAlerts(): Promise<Alert[]> {
  const stored = await chrome.storage.local.get(ALERTS_KEY);
  return (stored[ALERTS_KEY] as Alert[] | undefined) ?? [];
}

export async function saveAlerts(alerts: Alert[]): Promise<void> {
  await chrome.storage.local.set({ [ALERTS_KEY]: alerts });
}
