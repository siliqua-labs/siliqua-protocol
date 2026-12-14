// One quote path for the CLI, HTTP and MCP.
import { BadRequest } from "./input.ts";
import { applyPolicy } from "./policy.ts";
import {
  type GpuClass,
  isGpuClass,
  type Offer,
  quote,
  tensorgridOffers,
  texelOffers,
  toMicro,
} from "./quote.ts";
import type { Policy } from "./store.ts";

export { BadRequest };

export type QuoteRequest = { gpu: GpuClass; ceilingBps: bigint; hours: bigint };

export function parseRequest(
  gpu: string,
  ceiling = "1.2",
  hours = "1",
): QuoteRequest {
  if (!isGpuClass(gpu))
    throw new BadRequest("gpu must be h100, h200, b200, b300, a100 or 4090");
  if (!/^\d{1,3}(\.\d{1,4})?$/.test(ceiling))
    throw new BadRequest("ceiling must be a multiple of GRI such as 1.2");
  if (!/^[1-9]\d{0,3}$/.test(hours))
    throw new BadRequest("hours must be a whole number from 1 to 9999");
  return { gpu, ceilingBps: toMicro(ceiling) / 100n, hours: BigInt(hours) };
}

// One answer per source per minute, so callers cannot make this service hammer a vendor.
const cache = new Map<string, { until: number; body: Promise<unknown> }>();

function getJson(url: string): Promise<unknown> {
  const hit = cache.get(url);
  if (hit && hit.until > Date.now()) return hit.body;
  const body = fetch(url, { signal: AbortSignal.timeout(30_000) }).then(
    (response) => {
      if (!response.ok) throw new Error(`${url} answered ${response.status}`);
      return response.json();
    },
  );
  cache.set(url, { until: Date.now() + 60_000, body });
  body.catch(() => cache.delete(url));
  return body;
}

type IndexEntry = {
  slug: string;
  valueMicroUsd: string | null;
  status: string;
  updatedAt: string;
};

export async function fetchQuote(
  { gpu, ceilingBps, hours }: QuoteRequest,
  policy?: Policy,
) {
  const { indexes } = (await getJson(
    "https://api.siliqua.tech/v1/indexes",
  )) as { indexes: IndexEntry[] };
  const index = indexes.find((entry) => entry.slug === gpu);
  if (!index?.valueMicroUsd) throw new Error(`no GRI value for ${gpu}`);
  const gri = {
    valueMicroUsd: BigInt(index.valueMicroUsd),
    status: index.status,
    updatedAt: new Date(index.updatedAt),
  };

  const vendors = [
    ["texel", "https://texel.run/api/v1/gpus", texelOffers],
    [
      "tensorgrid",
      "https://tensorgrid.run/api/v1/gpu/offers",
      tensorgridOffers,
    ],
  ] as const;
  const offers: Offer[] = [];
  const unavailable: string[] = [];
  await Promise.all(
    vendors.map(async ([name, url, read]) => {
      try {
        // Each reader states the shape it expects; a different one throws and is reported below.
        const found = read(
          (await getJson(url)) as never,
          gpu,
          Number(hours) * 60,
        );
        if (found.length === 0)
          unavailable.push(`${name}: no comparable offer`);
        offers.push(...found);
      } catch (error) {
        console.error(`quote: ${name} failed`, error);
        unavailable.push(`${name}: could not be read`);
      }
    }),
  );

  const effectiveCeiling = policy ? toMicro(policy.ceiling) / 100n : ceilingBps;
  return {
    gpu,
    gri,
    quoted: quote(gri, offers, effectiveCeiling, hours, new Date()),
    unavailable,
  };
}

export function renderQuote(
  { gpu, gri, quoted, unavailable }: Awaited<ReturnType<typeof fetchQuote>>,
  policy?: Policy,
): string {
  return toJson({
    gpu,
    gri: {
      microUsd: gri.valueMicroUsd,
      updatedAt: gri.updatedAt,
      status: gri.status,
    },
    ...(policy ? applyPolicy(gpu, quoted, policy) : quoted),
    unavailable,
  });
}

export const toJson = (value: unknown) =>
  JSON.stringify(value, (_, v) => (typeof v === "bigint" ? v.toString() : v));

export const getQuote = async (request: QuoteRequest, policy?: Policy) =>
  renderQuote(await fetchQuote(request, policy), policy);
