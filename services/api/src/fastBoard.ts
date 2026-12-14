import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { type Address, type Hex, keccak256, toHex } from "viem";
import type { ReportBoardConfig } from "./board.ts";
import {
  fastSignerOf,
  parseSignedFastReport,
  type SignedFastReport,
} from "./fastReport.ts";
import { isoSeconds, meanHalfUp, medianMicro } from "./money.ts";
import { ReportRejected } from "./report.ts";
import { listGpuClasses } from "./store.ts";

// A fast value older than this is not served as live, and a new one is not taken that late.
export const FAST_MAX_AGE_SECONDS = 15 * 60;
// Vast.ai is collected only every 30 minutes to stay under its quota, so its quote may be older.
export const SLOW_QUOTE_MAX_AGE_SECONDS: Record<string, number> = {
  vastai: 45 * 60,
};
const FUTURE_SKEW_SECONDS = 60;
const MAX_FAST_PER_POST = 16;
const DEFAULT_TOLERANCE_BPS = 100;

type Held = { signed: SignedFastReport; receivedAt: number };

export type FastBoardOptions = {
  now?: () => number;
  toleranceBps?: number;
};

export function indexIdOfSlug(slug: string): Hex {
  return keccak256(toHex(`GRI-${slug.toUpperCase()}`));
}

// The contract's rule, applied to fresh fast values: drop values further than the tolerance from
// the median, need at least two left, take the median (the mean of two, half up).
export function combineFast(
  values: bigint[],
  toleranceBps: number,
): { value: bigint | null; kept: boolean[] } {
  if (values.length < 2) return { value: null, kept: values.map(() => false) };
  const middle = medianMicro(values);
  const kept = values.map((value) => {
    const gap = value > middle ? value - middle : middle - value;
    return gap * 10_000n <= middle * BigInt(toleranceBps);
  });
  const survivors = values.filter((_, i) => kept[i]);
  if (survivors.length < 2) return { value: null, kept: kept.map(() => false) };
  const value =
    survivors.length === 2 ? meanHalfUp(survivors) : medianMicro(survivors);
  return { value, kept };
}

export function registerFastBoard(
  app: FastifyInstance,
  pool: Pool,
  config: ReportBoardConfig | undefined,
  options: FastBoardOptions = {},
): void {
  const now = options.now ?? (() => Date.now());
  const toleranceBps = options.toleranceBps ?? DEFAULT_TOLERANCE_BPS;
  // Held in memory on purpose: nothing here is a record, operators repost every few minutes, and
  // a restart only means "stale" until the next post. No table, no database traffic.
  const held = new Map<Hex, Map<Address, Held>>();

  app.post<{ Body: { reports?: unknown } }>(
    "/v1/fast-reports",
    async (request, reply) => {
      if (!config) {
        return reply.code(503).send({
          error: {
            code: "board_disabled",
            message: "Report board is not configured",
          },
        });
      }
      const list = request.body?.reports;
      if (
        !Array.isArray(list) ||
        list.length === 0 ||
        list.length > MAX_FAST_PER_POST
      ) {
        return reply.code(400).send({
          error: {
            code: "bad_request",
            message: `reports must be an array of 1..${MAX_FAST_PER_POST} entries`,
          },
        });
      }
      const results = [];
      for (const raw of list) {
        try {
          const signed = parseSignedFastReport(raw);
          const operator = await fastSignerOf(config.domain, signed);
          if (!config.operators.has(operator)) {
            throw new ReportRejected(
              "unknown_signer",
              `${operator} is not an operator`,
            );
          }
          const seconds = Math.floor(now() / 1000);
          const observed = Number(signed.report.observedAt);
          if (observed > seconds + FUTURE_SKEW_SECONDS) {
            throw new ReportRejected(
              "bad_field",
              "observedAt is in the future",
            );
          }
          if (observed < seconds - FAST_MAX_AGE_SECONDS) {
            throw new ReportRejected("stale", "observedAt is too old");
          }
          const perIndex =
            held.get(signed.report.indexId) ?? new Map<Address, Held>();
          held.set(signed.report.indexId, perIndex);
          const current = perIndex.get(operator);
          if (
            current &&
            current.signed.report.observedAt >= signed.report.observedAt
          ) {
            const same =
              current.signed.report.observedAt === signed.report.observedAt;
            if (!same) {
              throw new ReportRejected(
                "older",
                "a newer value is already held",
              );
            }
            results.push({ operator, outcome: "duplicate" });
            continue;
          }
          perIndex.set(operator, { signed, receivedAt: now() });
          results.push({ operator, outcome: "accepted" });
        } catch (error) {
          if (!(error instanceof ReportRejected)) throw error;
          results.push({
            outcome: "rejected",
            code: error.code,
            message: error.message,
          });
        }
      }
      return { results };
    },
  );

  app.get<{ Params: { slug: string } }>(
    "/v1/indexes/:slug/fast",
    async (request, reply) => {
      if (!config) {
        return reply.code(503).send({
          error: {
            code: "board_disabled",
            message: "Report board is not configured",
          },
        });
      }
      const gpuClass = (await listGpuClasses(pool)).find(
        (c) => c.id === request.params.slug,
      );
      if (!gpuClass) {
        return reply
          .code(404)
          .send({ error: { code: "not_found", message: "Unknown index" } });
      }
      const indexId = indexIdOfSlug(gpuClass.id);
      const seconds = Math.floor(now() / 1000);
      const fresh = [...(held.get(indexId)?.entries() ?? [])]
        .filter(
          ([, h]) =>
            Number(h.signed.report.observedAt) >=
            seconds - FAST_MAX_AGE_SECONDS,
        )
        .sort(([a], [b]) => (a < b ? -1 : 1));
      const combined = combineFast(
        fresh.map(([, h]) => h.signed.report.value),
        toleranceBps,
      );
      const newest = fresh.reduce(
        (max, [, h]) =>
          h.signed.report.observedAt > max ? h.signed.report.observedAt : max,
        0n,
      );
      return {
        slug: gpuClass.id,
        indexId,
        status: combined.value === null ? "stale" : "live",
        valueMicroUsd:
          combined.value === null ? null : combined.value.toString(),
        observedAt:
          combined.value === null
            ? null
            : isoSeconds(new Date(Number(newest) * 1000)),
        maxAgeSeconds: FAST_MAX_AGE_SECONDS,
        toleranceBps,
        verify: {
          typeName: "FastReport",
          domain: {
            name: "SiliquaOracle",
            version: "1",
            chainId: config.domain.chainId,
            verifyingContract: config.domain.oracle,
          },
        },
        note: "Not on chain. The hourly value is the reference; this value is signed by each operator and can be checked against the operator keys.",
        reports: fresh.map(([operator, h], i) => ({
          operator,
          valueMicroUsd: h.signed.report.value.toString(),
          sources: h.signed.report.sources,
          methodologyVersion: h.signed.report.methodologyVersion,
          observedAt: isoSeconds(
            new Date(Number(h.signed.report.observedAt) * 1000),
          ),
          included: combined.kept[i] ?? false,
          signature: h.signed.signature,
        })),
      };
    },
  );
}
