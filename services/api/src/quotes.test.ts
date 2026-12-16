import assert from "node:assert/strict";
import { test } from "node:test";
import type { Pool } from "pg";
import { buildApp } from "./app.ts";

const NOW = Date.UTC(2027, 0, 1, 10, 7, 30);

test("quotes list the newest price per source since the fast window", async () => {
  const seen: unknown[][] = [];
  const pool = {
    query: async (sql: string, params: unknown[] = []) => {
      if (sql.includes("from gpu_classes")) {
        return { rows: [{ id: "h100", sku: "H100 80GB SXM" }] };
      }
      if (sql.includes("from price_observations")) {
        seen.push(params);
        return {
          rows: [
            {
              source_id: "runpod",
              price: "4.390000",
              observed_at: new Date(NOW - 120_000),
            },
            {
              source_id: "vastai",
              price: "3.000000",
              observed_at: new Date(NOW - 30 * 60_000),
            },
            {
              source_id: "akash",
              price: "2.550000",
              observed_at: new Date(NOW - 30 * 60_000),
            },
          ],
        };
      }
      if (sql.includes("order by hour desc limit 1")) {
        return { rows: [{ methodology_version: "1.0" }] };
      }
      throw new Error(`unexpected query: ${sql}`);
    },
  } as unknown as Pool;
  const app = await buildApp(pool, { now: () => NOW });
  const first = await app.inject({
    method: "GET",
    url: "/v1/indexes/h100/quotes",
  });
  assert.equal(first.statusCode, 200);
  assert.deepEqual(first.json().quotes, [
    {
      name: "runpod",
      priceMicroUsd: "4390000",
      observedAt: "2027-01-01T10:05:30Z",
    },
    {
      name: "vastai",
      priceMicroUsd: "3000000",
      observedAt: "2027-01-01T09:37:30Z",
    },
  ]);
  assert.equal(first.json().methodologyVersion, "1.0");
  assert.equal(
    (seen[0]?.[1] as Date | undefined)?.toISOString(),
    new Date(NOW - 45 * 60 * 1000).toISOString(),
  );
  await app.inject({ method: "GET", url: "/v1/indexes/h100/quotes" });
  assert.equal(seen.length, 1, "a second read inside 30 s reuses the first");
  const missing = await app.inject({
    method: "GET",
    url: "/v1/indexes/nope/quotes",
  });
  assert.equal(missing.statusCode, 404);
  await app.close();
});
