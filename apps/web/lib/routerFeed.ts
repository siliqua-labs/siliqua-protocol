// The public fill numbers, read from the Carat service by this server, never by the browser.
// Amounts are USDG base units as strings.

export type RouterTotals = {
  agentRoutes: number;
  fills: number;
  teamFills: number;
  gpuSeconds: string;
  usdgPaidMicro: string;
  medianVsGriBps: string | null;
  failoversSaved: number;
  agents: number;
};

export type FillRecord = {
  hour: string;
  gpu: string;
  vendor: string;
  priceMicroPerHour: string;
  griMicroPerHour: string;
  vsGriBps: string;
  feeTx?: string;
};

export type FeedPoint = {
  hour: string;
  gpu: string;
  // Null for an hour with fewer fills than the feed needs.
  priceMicroPerHour: string | null;
  griMicroPerHour: string | null;
  vsGriBps: string | null;
};

// Null while the service does not publish (404) or cannot be read; the page says which parts are missing.
async function read<Answer>(path: string): Promise<Answer | null> {
  const base = process.env.CARAT_API_URL;
  if (!base) return null;
  try {
    const response = await fetch(base + path, {
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`answered ${response.status}`);
    return (await response.json()) as Answer;
  } catch (error) {
    console.error(`router feed: ${path} could not be read`, error);
    return null;
  }
}

export const getRouterTotals = () => read<RouterTotals>("/kpi");
export const getFillRecords = () =>
  read<{ fills: FillRecord[]; teamFills: FillRecord[] }>("/proofs");
export const getExecutedPrices = () =>
  read<{ minFillsPerHour: number; points: FeedPoint[] }>("/grix");
