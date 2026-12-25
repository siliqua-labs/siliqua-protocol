import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { type ReportBoardConfig, registerReportBoard } from "./board.ts";
import {
  FAST_MAX_AGE_SECONDS,
  registerFastBoard,
  SLOW_QUOTE_MAX_AGE_SECONDS,
} from "./fastBoard.ts";
import {
  DEFAULT_LIMIT,
  historyStore,
  MAX_LIMIT,
  parseTime,
} from "./historyView.ts";
import { findMarket, listMarkets, listPayouts } from "./marketView.ts";
import { isoSeconds, medianMicro } from "./money.ts";
import { loadNarratives } from "./narrativesView.ts";
import { indexLabels, loadOracleView } from "./oracleView.ts";
import { registerRoute } from "./route.ts";
import {
  buildSeries,
  buildSnapshot,
  toHistoryPoints,
  twap24h,
} from "./series.ts";
import { registerShadowBoard, type ShadowBoardConfig } from "./shadowBoard.ts";
import { loadStatus } from "./statusView.ts";
import {
  currentMethodology,
  listGpuClasses,
  loadInputs,
  loadLatestQuotes,
  loadWindow,
} from "./store.ts";
import type {
  ApiError,
  IndexDetailResponse,
  IndexListResponse,
} from "./types.ts";

// Used only when nothing has been published yet, so every response still names a version.
const DEFAULT_METHODOLOGY = "1.0";

function errorBody(code: string, message: string): ApiError {
  return { error: { code, message } };
}

const WINDOW_CACHE_MS = 5 * 60 * 1000;

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

// Awaiting the plugin matters: rate-limit only covers routes added after it has loaded.
export async function buildApp(
  pool: Pool,
  options: {
    rateLimitPerMinute?: number;
    reportBoard?: ReportBoardConfig;
    // Partner nodes in shadow mode; never read by the relayer.
    shadowBoard?: ShadowBoardConfig;
    // Per-index tolerance is on chain; the page needs the GRI value to mark dropped values.
    oracleToleranceBps?: number;
    windowCacheMs?: number;
    // Where Carat listens; POST /v1/route is off without it.
    caratUrl?: string;
    now?: () => number;
  } = {},
): Promise<FastifyInstance> {
  // A trailing slash is a typo, not a different address: /v1/indexes/h100/ answers like /v1/indexes/h100.
  const app = Fastify({ logger: true, ignoreTrailingSlash: true });

  await app.register(rateLimit, {
    max: options.rateLimitPerMinute ?? 60,
    timeWindow: "1 minute",
    // Behind Railway the socket address is the proxy's, which would make every visitor share one
    // allowance. Railway sets X-Real-IP to the caller's address.
    keyGenerator: (request) => {
      const real = request.headers["x-real-ip"];
      return typeof real === "string" ? real : request.ip;
    },
    errorResponseBuilder: (_request, context) =>
      Object.assign(new Error(`Too many requests, retry in ${context.after}`), {
        statusCode: 429,
      }),
  });

  // Public data is read with GET from any origin. No preflight is answered, so another site's page
  // cannot send the token that POST /v1/route needs.
  app.addHook("onSend", async (_request, reply) => {
    reply.header("access-control-allow-origin", "*");
  });

  // Index values change once an hour; rereading the history on every request cost egress.
  const windowTtlMs = options.windowCacheMs ?? WINDOW_CACHE_MS;
  const windows = new Map<
    string,
    { at: number; window: ReturnType<typeof loadWindow> }
  >();
  const cachedWindow = (gpuClassId: string) => {
    const hit = windows.get(gpuClassId);
    if (hit && Date.now() - hit.at < windowTtlMs) return hit.window;
    const window = loadWindow(pool, gpuClassId);
    windows.set(gpuClassId, { at: Date.now(), window });
    // A failed read must not stay cached.
    window.catch(() => windows.delete(gpuClassId));
    return window;
  };

  app.setNotFoundHandler((_request, reply) =>
    reply.code(404).send(errorBody("not_found", "No such route")),
  );

  app.setErrorHandler((error, request, reply) => {
    const status = (error as { statusCode?: number }).statusCode ?? 500;
    if (status >= 500) {
      request.log.error({ err: error }, "request failed");
      return reply
        .code(500)
        .send(errorBody("internal_error", "Internal error"));
    }
    const code = status === 429 ? "rate_limited" : "bad_request";
    return reply
      .code(status)
      .send(
        errorBody(code, error instanceof Error ? error.message : "Bad request"),
      );
  });

  // The bare address is what people type from a post; point them at the routes instead of a bare 404.
  app.get("/", async () => ({
    service: "Siliqua API",
    indexes: "/v1/indexes",
    history: "/v1/indexes/{slug}/history",
    methodology: "https://siliqua.tech/methodology",
  }));

  app.get("/health", async () => {
    await pool.query("select 1");
    return { status: "ok" };
  });

  app.get("/v1/indexes", async (): Promise<IndexListResponse> => {
    const classes = await listGpuClasses(pool);
    const indexes = [];
    let methodologyVersion =
      (await currentMethodology(pool)) ?? DEFAULT_METHODOLOGY;
    for (const gpuClass of classes) {
      const window = await cachedWindow(gpuClass.id);
      if (window.methodologyVersion)
        methodologyVersion = window.methodologyVersion;
      indexes.push(
        buildSnapshot({
          slug: gpuClass.id,
          gpuClass: gpuClass.sku,
          methodologyVersion: window.methodologyVersion ?? methodologyVersion,
          latest: window.rows.at(-1),
          series: buildSeries(window.rows, window.priorValue),
        }),
      );
    }
    return { methodologyVersion, isSample: false, indexes };
  });

  app.get<{ Params: { slug: string } }>(
    "/v1/indexes/:slug",
    async (request, reply) => {
      const gpuClass = (await listGpuClasses(pool)).find(
        (c) => c.id === request.params.slug,
      );
      if (!gpuClass) {
        return reply.code(404).send(errorBody("not_found", "Unknown index"));
      }
      const window = await cachedWindow(gpuClass.id);
      const methodologyVersion =
        window.methodologyVersion ??
        (await currentMethodology(pool)) ??
        DEFAULT_METHODOLOGY;
      const series = buildSeries(window.rows, window.priorValue);
      const latest = window.rows.at(-1);
      const inputs = latest
        ? await loadInputs(pool, gpuClass.id, latest.hour)
        : [];
      const kept = inputs
        .filter((input) => input.kept)
        .map((input) => input.priceMicro);
      const body: IndexDetailResponse = {
        methodologyVersion,
        isSample: false,
        index: buildSnapshot({
          slug: gpuClass.id,
          gpuClass: gpuClass.sku,
          methodologyVersion,
          latest,
          series,
        }),
        history: {
          endAt: series.endAt ? isoSeconds(series.endAt) : null,
          points: toHistoryPoints(series.points),
        },
        reportingSources: inputs.length,
        sources: inputs.map((input) => ({
          name: input.sourceId,
          priceMicroUsd: String(input.priceMicro),
          included: input.kept,
          // Inputs are stored per hour, not per fetch: the hour is the freshest time we can state.
          fetchedAt: isoSeconds(input.hour),
        })),
        medianMicroUsd: kept.length > 0 ? String(medianMicro(kept)) : null,
        twap24hMicroUsd: (() => {
          const twap = twap24h(series.points);
          return twap === null ? null : String(twap);
        })(),
      };
      return body;
    },
  );

  // Operators price the fast value from these. Cached briefly so a burst of reads is one query.
  const quotes = new Map<
    string,
    { at: number; body: ReturnType<typeof loadLatestQuotes> }
  >();
  app.get<{ Params: { slug: string } }>(
    "/v1/indexes/:slug/quotes",
    async (request, reply) => {
      const gpuClass = (await listGpuClasses(pool)).find(
        (c) => c.id === request.params.slug,
      );
      if (!gpuClass) {
        return reply.code(404).send(errorBody("not_found", "Unknown index"));
      }
      const clock = (options.now ?? Date.now)();
      let hit = quotes.get(gpuClass.id);
      if (!hit || clock - hit.at >= 30_000) {
        const oldest = Math.max(
          FAST_MAX_AGE_SECONDS,
          ...Object.values(SLOW_QUOTE_MAX_AGE_SECONDS),
        );
        const body = loadLatestQuotes(
          pool,
          gpuClass.id,
          new Date(clock - oldest * 1000),
        ).then((rows) =>
          rows.filter((q) => {
            const maxAge =
              SLOW_QUOTE_MAX_AGE_SECONDS[q.sourceId] ?? FAST_MAX_AGE_SECONDS;
            return clock - q.observedAt.getTime() <= maxAge * 1000;
          }),
        );
        hit = { at: clock, body };
        quotes.set(gpuClass.id, hit);
        body.catch(() => quotes.delete(gpuClass.id));
      }
      const latest = await hit.body;
      return {
        methodologyVersion:
          (await currentMethodology(pool)) ?? DEFAULT_METHODOLOGY,
        maxAgeSeconds: FAST_MAX_AGE_SECONDS,
        quotes: latest.map((q) => ({
          name: q.sourceId,
          priceMicroUsd: String(q.priceMicro),
          observedAt: isoSeconds(q.observedAt),
        })),
      };
    },
  );

  const history = historyStore(pool);
  let gpuSlugs = new Set<string>();
  app.get<{
    Params: { slug: string };
    Querystring: { from?: string; to?: string; limit?: string };
  }>("/v1/indexes/:slug/history", async (request, reply) => {
    const { slug } = request.params;
    const query = request.query;
    const from = query.from === undefined ? 0 : parseTime(query.from);
    const to =
      query.to === undefined ? Number.MAX_SAFE_INTEGER : parseTime(query.to);
    const limit =
      query.limit === undefined ? DEFAULT_LIMIT : Number(query.limit);
    if (
      from === null ||
      to === null ||
      to <= from ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > MAX_LIMIT
    ) {
      return reply
        .code(400)
        .send(
          errorBody(
            "bad_request",
            `from and to are ISO times with a zone or unix seconds, from before to; limit is 1 to ${MAX_LIMIT}`,
          ),
        );
    }
    if (!gpuSlugs.has(slug)) {
      gpuSlugs = new Set((await listGpuClasses(pool)).map((c) => c.id));
      if (!gpuSlugs.has(slug)) {
        return reply.code(404).send(errorBody("not_found", "Unknown index"));
      }
    }
    reply.header("cache-control", "public, max-age=60");
    return history(`GRI-${slug.toUpperCase()}`, from, to, limit);
  });

  app.get("/v1/narratives", () => loadNarratives(pool));

  registerRoute(app, options.caratUrl);
  registerReportBoard(app, pool, options.reportBoard);
  registerShadowBoard(
    app,
    pool,
    options.shadowBoard,
    options.reportBoard?.operators,
  );
  registerFastBoard(app, pool, options.reportBoard, {
    toleranceBps: options.oracleToleranceBps,
    now: options.now,
  });

  app.get("/v1/oracle", async (_request, reply) => {
    const toleranceBps = options.oracleToleranceBps;
    if (toleranceBps === undefined) {
      return reply
        .code(503)
        .send(
          errorBody(
            "oracle_not_configured",
            "ORACLE_TOLERANCE_BPS is not set on this deployment",
          ),
        );
    }
    const classes = await listGpuClasses(pool);
    const labels = indexLabels(classes.map((c) => `GRI-${c.id.toUpperCase()}`));
    return loadOracleView(pool, toleranceBps, labels);
  });

  const marketLabels = async () =>
    indexLabels(
      (await listGpuClasses(pool)).map((c) => `GRI-${c.id.toUpperCase()}`),
    );
  const unixNow = () => Math.floor(Date.now() / 1000);

  app.get("/v1/status", async () =>
    loadStatus(pool, await marketLabels(), unixNow()),
  );

  app.get("/v1/markets", async () => ({
    markets: await listMarkets(pool, await marketLabels(), unixNow()),
  }));

  app.get<{ Params: { address: string } }>(
    "/v1/markets/:address",
    async (request, reply) => {
      const { address } = request.params;
      if (!ADDRESS.test(address)) {
        return reply
          .code(400)
          .send(
            errorBody(
              "bad_address",
              "Market address must be 0x and 40 hex digits",
            ),
          );
      }
      const market = await findMarket(
        pool,
        address,
        await marketLabels(),
        unixNow(),
      );
      if (!market) {
        return reply
          .code(404)
          .send(errorBody("market_not_found", `No market at ${address}`));
      }
      return market;
    },
  );

  app.get<{ Params: { address: string } }>(
    "/v1/accounts/:address/payouts",
    async (request, reply) => {
      const { address } = request.params;
      if (!ADDRESS.test(address)) {
        return reply
          .code(400)
          .send(
            errorBody(
              "bad_address",
              "Account address must be 0x and 40 hex digits",
            ),
          );
      }
      return { payouts: await listPayouts(pool, address) };
    },
  );

  return app;
}
