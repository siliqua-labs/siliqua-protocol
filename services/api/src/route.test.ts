import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { registerRoute } from "./route.ts";

const request = {
  method: "POST",
  url: "/v1/route",
  headers: {
    authorization: "Bearer t",
    "x-real-ip": "1.2.3.4",
    "cf-connecting-ip": "9.9.9.9",
  },
  payload: { gpu: "a100", hours: 1 },
} as const;

async function call(
  send: typeof fetch,
  url: string | undefined = "http://carat",
  options = {},
) {
  const app = Fastify();
  registerRoute(app, url, send);
  const response = await app.inject({ ...request, ...options });
  await app.close();
  return response;
}

const answers = (status: number, body: object) =>
  (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;

test("forwards the token, body and real caller address, and returns Carat's answer", async () => {
  let seen: [string, RequestInit] | undefined;
  const response = await call((async (url: string, init: RequestInit) => {
    seen = [url, init];
    return new Response(JSON.stringify({ routed: true }), { status: 200 });
  }) as typeof fetch);
  assert.deepEqual(response.json(), { routed: true });
  assert.equal(seen?.[0], "http://carat/route");
  const headers = seen?.[1].headers as Record<string, string>;
  assert.equal(headers.authorization, "Bearer t");
  assert.equal(headers["cf-connecting-ip"], "1.2.3.4");
  assert.equal(seen?.[1].body, JSON.stringify(request.payload));
});

test("a refusal keeps its status, in the API's error shape", async () => {
  const response = await call(
    answers(429, { error: "too many routes, wait a minute" }),
  );
  assert.equal(response.statusCode, 429);
  assert.equal(response.json().error.message, "too many routes, wait a minute");
});

test("no answer warns that a rental may have started", async () => {
  const response = await call((async () => {
    throw new Error("timeout");
  }) as typeof fetch);
  assert.equal(response.statusCode, 500);
  assert.match(response.json().error.message, /may have started/);
});

test("nothing is sent without a token or a Carat address", async () => {
  const never = (async () => assert.fail("must not be called")) as typeof fetch;
  assert.equal(
    (await call(never, "http://carat", { headers: {} })).statusCode,
    401,
  );
  const app = Fastify();
  registerRoute(app, undefined, never);
  assert.equal((await app.inject(request)).statusCode, 503);
  await app.close();
});

test("a browser opening the address is told how to call it", async () => {
  const never = (async () => assert.fail("must not be called")) as typeof fetch;
  const response = await call(never, "http://carat", {
    method: "GET",
    headers: {},
    payload: undefined,
  });
  assert.equal(response.statusCode, 405);
  assert.match(response.json().error.message, /carat\/docs/);
});
