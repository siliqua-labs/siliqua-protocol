// The page is apps/web /carat, which proxies here. Local only: binds to 127.0.0.1.
// Rate limits are in memory, reset on restart, and behind the proxy all visitors share one.
import { createServer, type IncomingMessage } from "node:http";
import { fileURLToPath } from "node:url";
import { type Verify, verifyOnChain, walletAuth } from "./auth.ts";
import { demoVendors } from "./demo.ts";
import { parseContact, parseKind, parsePolicy } from "./input.ts";
import { NotStarted, openJobs, Refused, type Vendor } from "./jobs.ts";
import { toMicro } from "./quote.ts";
import {
  BadRequest,
  fetchQuote,
  parseRequest,
  renderQuote,
  toJson,
} from "./service.ts";
import { openStore, type Store } from "./store.ts";

function rateLimit(perMinute: number) {
  let window = 0;
  const seen = new Map<string, number>();
  return (address: string) => {
    const minute = Math.floor(Date.now() / 60_000);
    if (minute !== window) {
      window = minute;
      seen.clear();
    }
    const count = (seen.get(address) ?? 0) + 1;
    seen.set(address, count);
    return count <= perMinute;
  };
}

async function readJson(request: IncomingMessage): Promise<any> {
  if (!request.headers["content-type"]?.startsWith("application/json"))
    throw new BadRequest("send application/json");
  let text = "";
  for await (const chunk of request) {
    text += chunk;
    if (text.length > 16_384) throw new BadRequest("body too large");
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new BadRequest("body is not valid JSON");
  }
}

export const ORIGIN = process.env.APP_ORIGIN ?? "http://localhost:3000";

// With no vendors, renting is off.
export function createApp(
  store: Store,
  market = fetchQuote,
  verify: Verify = verifyOnChain,
  vendors: Vendor[] = [],
) {
  const auth = walletAuth(ORIGIN, verify);
  const jobs = openJobs(store);
  const anyRequest = rateLimit(60);
  const signUp = rateLimit(5);
  const signIn = rateLimit(20);
  const server = createServer(async (request, response) => {
    const send = (status: number, body: unknown) =>
      response
        .writeHead(status, {
          "content-type": "application/json",
          "cache-control": "no-store",
        })
        .end(typeof body === "string" ? body : JSON.stringify(body));
    const url = new URL(request.url ?? "/", "http://localhost");
    const route = `${request.method} ${url.pathname}`;
    const address = request.socket.remoteAddress ?? "";
    try {
      if (!anyRequest(address))
        return send(429, { error: "too many requests, wait a minute" });
      const token = /^Bearer (\S+)$/.exec(
        request.headers.authorization ?? "",
      )?.[1];
      const accountId =
        token === undefined ? undefined : store.accountId(token);
      if (token !== undefined && accountId === undefined)
        return send(401, {
          error: "session expired or unknown, sign in again",
        });

      if (route === "GET /quotes") {
        const param = (name: string) => url.searchParams.get(name) ?? undefined;
        const wanted = parseRequest(
          param("gpu") ?? "",
          param("ceiling"),
          param("hours"),
        );
        const policy =
          accountId === undefined ? undefined : store.policy(accountId);
        return send(200, renderQuote(await market(wanted, policy), policy));
      }
      if (route === "POST /auth/challenge" || route === "POST /auth/session") {
        if (!signIn(address))
          return send(429, { error: "too many sign-ins, wait a minute" });
        const body = await readJson(request);
        if (route === "POST /auth/challenge")
          return send(200, auth.challenge(body?.address));
        const kind = parseKind(body?.kind);
        const wallet = await auth.prove(body?.nonce, body?.signature);
        if (!wallet)
          return send(401, {
            error: "the signature did not match, sign in again",
          });
        return send(201, {
          token: store.openSession(wallet, kind),
          address: wallet,
        });
      }
      if (route === "DELETE /auth/session") {
        if (token === undefined) return send(401, { error: "sign in first" });
        store.closeSession(token);
        return send(200, { signedOut: true });
      }
      if (route === "POST /waitlist") {
        if (!signUp(address))
          return send(429, { error: "too many sign-ups, wait a minute" });
        const body = await readJson(request);
        store.joinWaitlist(parseContact(body?.contact), parseKind(body?.kind));
        // The same answer for a new and a known contact, so the list cannot be probed.
        return send(200, { joined: true });
      }
      if (route === "GET /waitlist/counts")
        return send(200, store.waitlistCounts());
      if (route === "GET /policy" || route === "PUT /policy") {
        if (accountId === undefined)
          return send(401, { error: "sign in first" });
        if (route === "PUT /policy")
          store.savePolicy(accountId, parsePolicy(await readJson(request)));
        return send(200, { policy: store.policy(accountId) ?? null });
      }
      if (route === "GET /config")
        return send(200, { renting: vendors.length > 0 ? "demo" : "off" });

      const stopOne = /^POST \/jobs\/(\d{1,9})\/stop$/.exec(route);
      if (
        route === "GET /jobs" ||
        route === "POST /jobs" ||
        route === "GET /receipts" ||
        stopOne ||
        route === "POST /jobs/stop-all" ||
        route === "POST /jobs/resume"
      ) {
        if (accountId === undefined)
          return send(401, { error: "sign in first" });
        if (route === "GET /receipts")
          return send(200, toJson({ receipts: jobs.receipts(accountId) }));
        if (route === "POST /jobs") {
          if (vendors.length === 0)
            return send(503, { error: "renting is not available yet" });
          const body = await readJson(request);
          const wanted = parseRequest(
            String(body?.gpu),
            undefined,
            String(body?.hours),
          );
          const vendor = vendors.find((v) => v.name === body?.vendor);
          if (!vendor) throw new BadRequest("unknown vendor");
          // The price is taken again here; what the page showed is never trusted.
          const { gri, quoted } = await market(wanted, store.policy(accountId));
          await jobs.start(
            accountId,
            wanted.gpu,
            wanted.hours,
            quoted,
            gri.valueMicroUsd,
            vendor,
          );
        }
        if (stopOne) await jobs.stopJob(accountId, Number(stopOne[1]), vendors);
        if (route === "POST /jobs/stop-all")
          await jobs.stopAll(accountId, vendors);
        if (route === "POST /jobs/resume") jobs.resume(accountId);
        const policy = store.policy(accountId);
        return send(
          200,
          toJson({
            jobs: jobs.open(accountId),
            stopped: jobs.isStopped(accountId),
            leftMicro: policy
              ? toMicro(policy.budgetUsdg) - jobs.committed(accountId)
              : null,
          }),
        );
      }
      return send(404, { error: "not found" });
    } catch (error) {
      if (error instanceof BadRequest)
        return send(400, { error: error.message });
      if (error instanceof Refused) return send(409, { error: error.message });
      if (error instanceof NotStarted)
        return send(502, {
          error: `the vendor did not start it: ${error.message}`,
        });
      console.error(`${route} failed`, error);
      return send(502, { error: "the request could not be completed" });
    }
  });
  // Every 10 seconds, well inside the margin the monitor stops ahead of.
  const monitor = setInterval(
    () =>
      jobs
        .tick(vendors)
        .catch((error) => console.error("monitor failed", error)),
    10_000,
  );
  server.on("close", () => clearInterval(monitor));
  return server;
}

if (import.meta.main) {
  const demo = process.env.DEMO_RENTALS === "1";
  // Demo rentals get their own file, so they never mix with real records.
  const file = fileURLToPath(
    new URL(demo ? "./carat-demo.db" : "./carat.db", import.meta.url),
  );
  const store = openStore(process.env.QUOTE_DB ?? file);
  createApp(store, fetchQuote, verifyOnChain, demo ? demoVendors : []).listen(
    8787,
    "127.0.0.1",
    () =>
      console.error(
        `listening on http://127.0.0.1:8787${demo ? " (demo rentals)" : ""}`,
      ),
  );
}
