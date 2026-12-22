// The page is apps/web /carat, which proxies here.
// Rate limits are in memory and reset on restart.
import { createServer, type IncomingMessage } from "node:http";
import { createPublicClient, createWalletClient, type Hex, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { openAgent, parseSession, sessionFunds } from "./agent.ts";
import { chain, type Verify, verifyOnChain, walletAuth } from "./auth.ts";
import { demoVendors } from "./demo.ts";
import { type FeeChain, usdgChain } from "./fee.ts";
import { type Hosted, openHosted } from "./hosted.ts";
import { parseAddress, parseContact, parseKind, parsePolicy } from "./input.ts";
import { NotStarted, openJobs, Refused, type Vendor } from "./jobs.ts";
import { openLive, parseSshKey, texelPaused } from "./live.ts";
import { openMcpHttp } from "./mcp-http.ts";
import { startingRules } from "./policy.ts";
import {
  grix,
  kpi,
  loadFills,
  loadRoutes,
  parseTeam,
  proofs,
} from "./proof.ts";
import { toMicro } from "./quote.ts";
import {
  BadRequest,
  fetchQuote,
  parseRequest,
  renderQuote,
  toJson,
} from "./service.ts";
import { openSessions } from "./session.ts";
import { openStore, type Store } from "./store.ts";
import { openWallets, parseMasterKey } from "./wallets.ts";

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

// The socket is the proxy's when deployed. Cloudflare sits before Vercel, Railway after it.
// shortcut: a caller who skips Vercel can forge the first header; require a proxy secret if abused.
function visitor(request: IncomingMessage): string {
  for (const name of [
    "cf-connecting-ip",
    "x-vercel-forwarded-for",
    "x-real-ip",
  ]) {
    const value = request.headers[name];
    if (typeof value === "string") return value;
  }
  return request.socket.remoteAddress ?? "";
}

async function readText(request: IncomingMessage): Promise<string> {
  let text = "";
  for await (const chunk of request) {
    text += chunk;
    if (text.length > 16_384) throw new BadRequest("body too large");
  }
  return text;
}

async function readJson(
  request: IncomingMessage,
): Promise<Record<string, unknown> | null> {
  if (!request.headers["content-type"]?.startsWith("application/json"))
    throw new BadRequest("send application/json");
  const text = await readText(request);
  try {
    return JSON.parse(text);
  } catch {
    throw new BadRequest("body is not valid JSON");
  }
}

export const ORIGIN = process.env.APP_ORIGIN ?? "http://localhost:3000";

// With no vendors and no live setting, renting is off. A live setting rents from the vendors for real.
export function createApp(
  store: Store,
  market = fetchQuote,
  verify: Verify = verifyOnChain,
  vendors: Vendor[] = [],
  real?: { fees: FeeChain; send?: typeof fetch },
  sessions?: ReturnType<typeof openSessions>,
  hosted?: Hosted,
  mcp?: ReturnType<typeof openMcpHttp>,
  // The team's wallets. Without them the public fill numbers are off: team fills could not be told apart.
  team?: Set<string>,
) {
  const auth = walletAuth(ORIGIN, verify);
  const jobs = openJobs(store);
  const live = real && openLive(store, jobs, real.fees, real.send);
  if (live) vendors = live.vendors;
  const priceAsks = rateLimit(5);
  const anyRequest = rateLimit(60);
  const signUp = rateLimit(5);
  const signIn = rateLimit(20);
  const sessionAsks = rateLimit(40);
  const routeAsks = rateLimit(10);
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
    const address = visitor(request);
    try {
      if (!anyRequest(address))
        return send(429, { error: "too many requests, wait a minute" });
      const token = /^Bearer (\S+)$/.exec(
        request.headers.authorization ?? "",
      )?.[1];
      let accountId =
        token === undefined ? undefined : await store.accountId(token);
      if (token !== undefined && accountId === undefined)
        return send(401, {
          error: "session expired or unknown, sign in again",
        });

      if (mcp && url.pathname === "/mcp") {
        if (route !== "POST /mcp") return send(405, { error: "use POST" });
        const body = await readText(request);
        const answered = await mcp.fetch(
          new Request("http://localhost/mcp", {
            method: "POST",
            headers: Object.fromEntries(
              Object.entries(request.headers).flatMap(([name, value]) =>
                typeof value === "string" &&
                !["content-length", "transfer-encoding", "connection"].includes(
                  name,
                )
                  ? [[name, value]]
                  : [],
              ),
            ),
            body,
          }),
        );
        response.writeHead(
          answered.status,
          Object.fromEntries(answered.headers),
        );
        return void response.end(Buffer.from(await answered.arrayBuffer()));
      }
      if (route === "GET /quotes") {
        const param = (name: string) => url.searchParams.get(name) ?? undefined;
        const wanted = parseRequest(
          param("gpu") ?? "",
          param("ceiling"),
          param("hours"),
        );
        const wallet = param("address");
        const id =
          accountId ??
          (wallet === undefined
            ? undefined
            : ((await store.idOf(parseAddress(wallet))) ?? 0));
        // With real rentals a wallet without saved rules is judged by the default ones.
        const policy =
          id === undefined
            ? undefined
            : ((await store.policy(id)) ??
              (live ? startingRules(param("ceiling")) : undefined));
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
          token: await store.openSession(wallet, kind),
          address: wallet,
        });
      }
      if (route === "DELETE /auth/session") {
        if (token === undefined) return send(401, { error: "sign in first" });
        await store.closeSession(token);
        return send(200, { signedOut: true });
      }
      if (route === "POST /waitlist") {
        if (!signUp(address))
          return send(429, { error: "too many sign-ups, wait a minute" });
        const body = await readJson(request);
        await store.joinWaitlist(
          parseContact(body?.contact),
          parseKind(body?.kind),
        );
        // The same answer for a new and a known contact, so the list cannot be probed.
        return send(200, { joined: true });
      }
      if (route === "GET /waitlist/counts")
        return send(200, await store.waitlistCounts());
      if (route === "GET /policy" || route === "PUT /policy") {
        if (accountId === undefined)
          return send(401, { error: "sign in first" });
        if (route === "PUT /policy")
          await store.savePolicy(
            accountId,
            parsePolicy(await readJson(request)),
          );
        const [account] = await store.run<{ publish_tx: boolean }>(
          accountId,
          "SELECT publish_tx FROM accounts WHERE id = $1",
          [accountId],
        );
        return send(200, {
          policy: (await store.policy(accountId)) ?? null,
          publishTx: account?.publish_tx ?? false,
        });
      }
      // The choice covers the signed-in wallet and the hosted agent that acts for it.
      if (route === "PUT /publish-tx") {
        if (accountId === undefined)
          return send(401, { error: "sign in first" });
        const publish = (await readJson(request))?.publish;
        if (typeof publish !== "boolean")
          throw new BadRequest("publish must be true or false");
        await store.run(
          accountId,
          "UPDATE accounts SET publish_tx = $1 WHERE id = $2",
          [publish, accountId],
        );
        return send(200, { publish });
      }
      if (route === "GET /config")
        return send(200, {
          renting: live ? "live" : vendors.length > 0 ? "demo" : "off",
          texelPaused: texelPaused(),
          // Every vendor skipped now: switched by hand, or paused after repeated failures.
          pausedVendors: live ? await live.pausedVendors() : [],
          sessions: sessions !== undefined,
        });
      if (
        team &&
        (route === "GET /proofs" ||
          route === "GET /grix" ||
          route === "GET /kpi")
      ) {
        const fills = await loadFills(store, team);
        const out =
          route === "GET /kpi"
            ? kpi(fills, await loadRoutes(store, team))
            : (route === "GET /grix" ? grix : proofs)(fills, Date.now());
        return send(200, toJson(out));
      }
      if (route === "GET /vendors")
        return send(
          200,
          toJson({ vendors: live ? await live.vendorHealth() : [] }),
        );

      // No sign-in: only a signature from the owner or the session key makes anything happen.
      const sessionRoute =
        /^(GET|POST) \/session\/(account|grant|prepare|revoke|submit|status)$/.exec(
          route,
        );
      if (sessions && sessionRoute) {
        const [, method, name] = sessionRoute;
        if ((method === "GET") !== (name === "status"))
          return send(404, { error: "not found" });
        // Waiting for a status is not counted here; the limit on any request still holds.
        if (name === "status")
          return send(200, await sessions.status(url.searchParams.get("id")));
        if (!sessionAsks(address))
          return send(429, {
            error: "too many account requests, wait a minute",
          });
        const body = await readJson(request);
        return send(
          200,
          await sessions[
            name as "account" | "grant" | "prepare" | "revoke" | "submit"
          ](body),
        );
      }

      if (
        hosted &&
        (route === "POST /route" || route.includes(" /agent-wallet"))
      ) {
        if (accountId === undefined)
          return send(401, { error: "sign in first" });
        if (route === "POST /route") {
          if (!routeAsks(String(accountId)))
            return send(429, { error: "too many routes, wait a minute" });
          const routed = await hosted.route(accountId, await readJson(request));
          return send(routed.status, toJson(routed.body));
        }
        if (route === "GET /agent-wallet/receipts") {
          const agentId = await hosted.agentOf(accountId);
          return send(
            200,
            toJson({
              receipts:
                agentId === undefined ? [] : await jobs.receipts(agentId),
            }),
          );
        }
        const handled = await hosted.owner(route, accountId, () =>
          readJson(request),
        );
        if (handled) return send(handled.status, toJson(handled.body));
      }

      // Renting for real needs no sign-in: the payment signatures prove the wallet.
      let session: string | undefined;
      if (live && route === "POST /jobs/prepare") {
        const body = await readJson(request);
        if (!priceAsks(accountId === undefined ? address : String(accountId)))
          return send(429, {
            error: "too many price requests, wait a minute",
          });
        const wallet =
          accountId === undefined
            ? parseAddress(body?.address)
            : await store.address(accountId);
        const wanted = parseRequest(
          String(body?.gpu),
          undefined,
          String(body?.hours),
        );
        const ceiling =
          body?.ceiling === undefined ? undefined : String(body.ceiling);
        const rules =
          (await store.policy((await store.idOf(wallet)) ?? 0)) ??
          parsePolicy(startingRules(ceiling));
        const offer = await live.prepare(
          wallet,
          body?.vendor,
          wanted.gpu,
          wanted.hours,
          parseSshKey(body?.sshKey),
          () => market(wanted, rules),
          ceiling,
        );
        return send(200, toJson(offer));
      }
      const signed = live && route === "POST /jobs";
      if (signed) {
        const body = await readJson(request);
        const wallet = await live.confirm(
          body?.id,
          body?.paymentSignature,
          body?.feeSignature,
          accountId === undefined ? undefined : await store.address(accountId),
        );
        if (accountId === undefined)
          session = await store.openSession(wallet, "person");
        accountId = (await store.idOf(wallet)) as number;
      }

      const ssh = /^GET \/jobs\/(\d{1,9})\/ssh$/.exec(route);
      const stopOne = /^POST \/jobs\/(\d{1,9})\/stop$/.exec(route);
      if (
        route === "GET /jobs" ||
        route === "POST /jobs" ||
        route === "GET /receipts" ||
        stopOne ||
        ssh ||
        route === "POST /jobs/prepare" ||
        route === "POST /jobs/stop-all" ||
        route === "POST /jobs/resume"
      ) {
        if (accountId === undefined)
          return send(401, { error: "sign in first" });
        if (route === "GET /receipts")
          return send(
            200,
            toJson({ receipts: await jobs.receipts(accountId) }),
          );
        if (ssh) {
          if (!live) return send(404, { error: "not found" });
          return send(200, {
            ssh: await live.ssh(accountId, Number(ssh[1])),
          });
        }
        if (route === "POST /jobs/prepare")
          return send(503, { error: "renting is not available yet" });
        if (route === "POST /jobs" && !signed) {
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
          const { gri, quoted } = await market(
            wanted,
            await store.policy(accountId),
          );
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
        if (route === "POST /jobs/resume") await jobs.resume(accountId);
        const policy = await store.policy(accountId);
        return send(
          200,
          toJson({
            token: session,
            jobs: await jobs.open(accountId),
            stopped: await jobs.isStopped(accountId),
            leftMicro: policy
              ? toMicro(policy.budgetUsdg) - (await jobs.committed(accountId))
              : null,
          }),
        );
      }
      return send(404, { error: "not found" });
    } catch (error) {
      if (error instanceof BadRequest)
        return send(400, { error: error.message });
      if (error instanceof Refused) return send(409, { error: error.message });
      // Not 502 or 504: the proxy in front replaces those bodies with its own page, and the
      // caller never learns whether anything may be running.
      if (error instanceof NotStarted)
        return send(424, {
          error: `the vendor did not start it: ${error.message}`,
        });
      console.error(`${route} failed`, error);
      return send(500, { error: "the request could not be completed" });
    }
  });
  // Every 10 seconds, well inside the margin the monitor stops ahead of.
  const monitor = setInterval(() => {
    jobs.tick(vendors).catch((error) => console.error("monitor failed", error));
    live
      ?.collect()
      .catch((error) => console.error("fee collection failed", error));
  }, 10_000);
  server.on("close", () => clearInterval(monitor));
  return server;
}

// The collector wallet only pays gas for fee transfers. Never a relayer or deployer key.
function feeChain(): FeeChain {
  const key = process.env.FEE_COLLECTOR_KEY;
  if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key))
    throw new Error("TEXEL_RENTALS=1 needs FEE_COLLECTOR_KEY, a private key");
  const account = privateKeyToAccount(key as Hex);
  console.error(`fee collector: ${account.address}`);
  return usdgChain(
    createPublicClient({ chain, transport: http() }),
    createWalletClient({ account, chain, transport: http() }),
  );
}

if (import.meta.main) {
  const demo = process.env.DEMO_RENTALS === "1";
  const real = process.env.TEXEL_RENTALS === "1";
  if (demo && real)
    throw new Error("set DEMO_RENTALS or TEXEL_RENTALS, not both");
  // Demo rentals get their own database, so they never mix with real records.
  const variable = demo ? "CARAT_DEMO_DATABASE_URL" : "CARAT_DATABASE_URL";
  const url = process.env[variable];
  if (!url) throw new Error(`${variable} is not set`);
  // Railway injects PORT and needs every interface; a local run stays on the loopback.
  const port = Number(process.env.PORT ?? 8787);
  const host = process.env.PORT ? "0.0.0.0" : "127.0.0.1";
  const store = openStore(url);
  // A wrong address or a missing schema stops the server here, not at the first visitor.
  await store.idOf("");
  // Hosted agents call this same server, so the rules and limits are the ones every caller meets.
  const selfUrl = `http://127.0.0.1:${port}`;
  const reader = createPublicClient({ chain, transport: http() });
  const walletKey = process.env.CARAT_WALLET_KEY;
  createApp(
    store,
    fetchQuote,
    verifyOnChain,
    demo ? demoVendors : [],
    real ? { fees: feeChain() } : undefined,
    process.env.ALCHEMY_API_KEY
      ? openSessions(process.env.ALCHEMY_API_KEY)
      : undefined,
    walletKey
      ? openHosted(
          store,
          openWallets(store, parseMasterKey(walletKey)),
          fetchQuote,
          (key, funds) => openAgent(key, selfUrl, fetch, funds),
          (key, code) => sessionFunds(key, parseSession(code), reader, selfUrl),
        )
      : undefined,
    openMcpHttp(selfUrl),
    process.env.CARAT_TEAM_ADDRESSES
      ? parseTeam(process.env.CARAT_TEAM_ADDRESSES)
      : undefined,
  ).listen(port, host, () =>
    console.error(
      `listening on ${host}:${port}${demo ? " (demo rentals)" : ""}${real ? " (REAL rentals)" : ""}`,
    ),
  );
}
