// Hosted agents: Carat holds the agent's wallet (wallets.ts) and runs the same agent code as
// `npx siliqua-carat`, against its own API. The owner sets the rules and the session grant; the
// agent calls `route`. Money limits are the owner's rules here and the session limit on chain.
import type { Hex } from "viem";
import { type Funds, parseSession, type RentRequest } from "./agent.ts";
import { BadRequest, parseAddress, parsePolicy } from "./input.ts";
import { parseSshKey } from "./live.ts";
import { applyPolicy, startingRules } from "./policy.ts";
import { type fetchQuote, parseRequest, renderQuote } from "./service.ts";
import type { Store } from "./store.ts";
import type { openWallets } from "./wallets.ts";

// Longer than a person's session: an agent runs unattended. The owner can revoke it any time.
const AGENT_TOKEN_MS = 30 * 24 * 3600_000;

type Reply = { status: number; body: unknown };
type Rent = (request: RentRequest) => Promise<unknown>;

export type Hosted = ReturnType<typeof openHosted>;

export function openHosted(
  store: Store,
  wallets: ReturnType<typeof openWallets>,
  market: typeof fetchQuote,
  // Builds the agent for one key. Replaced in tests.
  agentFor: (key: Hex, funds?: Funds) => { rent: Rent } = () => {
    throw new Error("hosted agents are not configured");
  },
  fundsFor: (key: Hex, code: string) => Funds = () => {
    throw new Error("hosted agents are not configured");
  },
) {
  const ownedBy = async (accountId: number) => {
    const owner = await store.address(accountId);
    return { owner, agentId: await wallets.accountOf(owner) };
  };

  // A lost log line must never cost the caller the answer about a rental they paid for.
  const logRoute = async (
    accountId: number,
    offered: boolean,
    filled: boolean,
    failovers = 0,
  ) => {
    try {
      await store.run(
        "server",
        "INSERT INTO routes (account_id, at, offered, filled, failovers) VALUES ($1, $2, $3, $4, $5)",
        [accountId, Date.now(), offered, filled, failovers],
      );
    } catch (error) {
      console.error(
        `route: the call of account ${accountId} was not logged`,
        error,
      );
    }
  };

  return {
    // The hosted wallet that acts for this owner, if one was created.
    async agentOf(ownerAccountId: number) {
      return (await ownedBy(ownerAccountId)).agentId;
    },

    // The owner's side: the signed-in person manages the wallet that acts for them.
    async owner(
      route: string,
      accountId: number,
      body: () => Promise<Record<string, unknown> | null>,
    ): Promise<Reply | undefined> {
      if (!route.includes(" /agent-wallet")) return undefined;
      const { owner, agentId } = await ownedBy(accountId);
      if (route === "POST /agent-wallet") {
        const address = await wallets.create(owner);
        return { status: 200, body: { address } };
      }
      if (agentId === undefined)
        return route === "GET /agent-wallet"
          ? { status: 200, body: { address: null } }
          : { status: 404, body: { error: "create the agent wallet first" } };
      if (route === "GET /agent-wallet")
        return {
          status: 200,
          body: {
            address: await store.address(agentId),
            hasSession: (await wallets.session(agentId)) !== undefined,
            // Only the hash of a token is kept, so the page can say whether one is live but not show it.
            tokenExpiresAt: (await store.sessionExpiry(agentId)) ?? null,
            rules: (await store.policy(agentId)) ?? null,
          },
        };
      if (route === "POST /agent-wallet/session") {
        const code = (await body())?.code;
        const session = parseSession(String(code));
        if (parseAddress(session.owner) !== owner)
          throw new BadRequest("this session was made by a different wallet");
        await wallets.saveSession(agentId, String(code));
        return { status: 200, body: { saved: true } };
      }
      if (route === "PUT /agent-wallet/rules") {
        await store.savePolicy(agentId, parsePolicy(await body()));
        return { status: 200, body: { saved: true } };
      }
      // Shown once; only its hash is kept. Ends all earlier tokens of this agent first.
      if (route === "POST /agent-wallet/token") {
        await store.closeAccountSessions(agentId);
        const agent = await store.address(agentId);
        return {
          status: 200,
          body: {
            token: await store.openSession(agent, "agent", AGENT_TOKEN_MS),
          },
        };
      }
      if (route === "POST /agent-wallet/revoke") {
        await store.closeAccountSessions(agentId);
        return { status: 200, body: { revoked: true } };
      }
      return undefined;
    },

    // The agent's side: one call that quotes, checks and rents, or says why nothing was rented.
    async route(
      accountId: number,
      body: Record<string, unknown> | null,
    ): Promise<Reply> {
      const wanted = parseRequest(
        String(body?.gpu),
        undefined,
        String(body?.hours),
      );
      const hours = Number(wanted.hours);
      if (hours > 24) throw new BadRequest("hours must be from 1 to 24");
      const sshKey = parseSshKey(body?.sshKey);
      let key: Hex;
      try {
        key = await wallets.key(accountId);
      } catch (error) {
        console.error(
          `route: account ${accountId} has no hosted wallet`,
          error,
        );
        return {
          status: 403,
          body: { error: "this token is not for a hosted agent" },
        };
      }
      const code = await wallets.session(accountId);
      const agent = agentFor(key, code ? fundsFor(key, code) : undefined);
      try {
        const rented = (await agent.rent({
          gpu: wanted.gpu,
          hours,
          sshKey,
        })) as { failovers?: number };
        await logRoute(accountId, true, true, rented.failovers);
        return { status: 200, body: { routed: true, ...rented } };
      } catch (error) {
        // Brief, failover rule 4: with no offer left the best quote comes back and nothing is bought.
        if (
          error instanceof Error &&
          error.message.startsWith("nothing rented")
        ) {
          const policy = await store.policy(accountId);
          const found = await market(wanted, policy);
          const quote = JSON.parse(renderQuote(found, policy));
          // An owner with no saved rules is held to the default ones.
          const offered = applyPolicy(
            wanted.gpu,
            found.quoted,
            policy ?? startingRules(),
          ).offers.some((offer) => offer.allowed);
          await logRoute(accountId, offered, false);
          return {
            status: 200,
            body: { routed: false, reason: error.message, quote },
          };
        }
        await logRoute(accountId, true, false);
        throw error;
      }
    },
  };
}
