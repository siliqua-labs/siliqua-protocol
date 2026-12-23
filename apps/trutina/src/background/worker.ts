import { loadAlerts, saveAlerts } from "../shared/alert-store.ts";
import { alertMessage, evaluate } from "../shared/alerts.ts";
import type { IndexValue } from "../shared/gri.ts";
import {
  API_BASE,
  GET_SNAPSHOT,
  type GriReply,
  type Snapshot,
} from "../shared/snapshot.ts";

const REFRESH_MINUTES = 10;
const STORAGE_KEY = "snapshot-v2";

interface IndexesResponse {
  indexes: Array<IndexValue & { valueMicroUsd: string }>;
}

async function readCache(): Promise<Snapshot | null> {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  return (stored[STORAGE_KEY] as Snapshot | undefined) ?? null;
}

async function refresh(): Promise<Snapshot> {
  const response = await fetch(`${API_BASE}/indexes`);
  if (!response.ok) throw new Error(`GET /indexes answered ${response.status}`);
  const body = (await response.json()) as IndexesResponse;
  const snapshot: Snapshot = {
    fetchedAt: Date.now(),
    indexes: body.indexes.map((i) => ({
      slug: i.slug,
      valueMicroUsd: i.valueMicroUsd,
      updatedAt: i.updatedAt,
      status: i.status,
      validSources: i.validSources,
      change24hBps: i.change24hBps,
      trend7d: i.trend7d,
    })),
  };
  await chrome.storage.local.set({ [STORAGE_KEY]: snapshot });
  return snapshot;
}

// A failed refresh keeps the cached values with their real timestamp; isStale() then decides
// from the signed hour, so an old number is never shown as current.
async function currentSnapshot(): Promise<GriReply> {
  const cached = await readCache();
  const fresh =
    cached !== null && Date.now() - cached.fetchedAt < REFRESH_MINUTES * 60_000;
  if (cached !== null && fresh) return { ok: true, snapshot: cached };
  try {
    return { ok: true, snapshot: await refresh() };
  } catch (error) {
    console.error("trutina: refresh failed", error);
    if (cached !== null) return { ok: true, snapshot: cached };
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

// Once an hour: GRI is signed hourly, so a faster check would see the same value.
async function checkAlerts(): Promise<void> {
  const alerts = await loadAlerts();
  if (alerts.length === 0) return;
  const reply = await currentSnapshot();
  if (!reply.ok) return;
  const result = evaluate(alerts, reply.snapshot.indexes, Date.now());
  await saveAlerts(result.alerts);
  for (const fired of result.fired) {
    await chrome.notifications.create(`trutina-${fired.alert.id}`, {
      type: "basic",
      iconUrl: "icons/icon-128.png",
      title: "Trutina",
      message: alertMessage(fired),
    });
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create("refresh", { periodInMinutes: REFRESH_MINUTES });
  chrome.alarms.create("alerts", { periodInMinutes: 60 });
  refresh().catch((error) =>
    console.error("trutina: first refresh failed", error),
  );
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "refresh") {
    refresh().catch((error) =>
      console.error("trutina: alarm refresh failed", error),
    );
  }
  if (alarm.name === "alerts") {
    checkAlerts().catch((error) =>
      console.error("trutina: alert check failed", error),
    );
  }
});

chrome.notifications.onClicked.addListener(() => {
  chrome.action
    .openPopup()
    .catch((error) =>
      console.error("trutina: could not open the popup", error),
    );
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if ((message as { type?: string }).type !== GET_SNAPSHOT) return false;
  currentSnapshot().then(sendResponse);
  return true;
});
