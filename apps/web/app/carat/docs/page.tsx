import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { CopyButton } from "../../../components/CopyButton";
import { Notice } from "../../../components/primitives";
import ui from "../../../components/ui.module.css";
import styles from "./page.module.css";

// Kept out of search results, like the Carat page.
export const metadata: Metadata = {
  title: "Carat docs",
  description: "Let your AI agent rent GPUs through Carat, with MCP or HTTP.",
  robots: { index: false, follow: false },
};

const LOGIN = `import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const api = "https://siliqua.tech/carat-api";
const account = privateKeyToAccount(
  process.env.CARAT_AGENT_KEY ?? generatePrivateKey(),
);

const call = async (path, body, token) => {
  const headers = { "content-type": "application/json" };
  if (token) headers.authorization = \`Bearer \${token}\`;
  const response = await fetch(api + path, {
    method: body ? "POST" : "GET",
    headers,
    body: body && JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
};

const { address } = account;
const { nonce, message } = await call("/auth/challenge", { address });
const signature = await account.signMessage({ message });
const session = { nonce, signature, kind: "agent" };
const { token } = await call("/auth/session", session);

// { policy: null } for a new wallet
console.log(await call("/policy", undefined, token));`;

// Something to copy: a command, a sentence for the agent or a file.
const Command = ({ children }: { children: string }) => (
  <div
    className={`${styles.command} ${children.includes("\n") ? styles.file : ""}`}
  >
    <pre>
      <code>{children}</code>
    </pre>
    <CopyButton text={children} />
  </div>
);

const Rows = ({ rows }: { rows: [string, ReactNode][] }) => (
  <dl className={styles.rows}>
    {rows.map(([name, meaning]) => (
      <div key={name}>
        <dt>{name}</dt>
        <dd>{meaning}</dd>
      </div>
    ))}
  </dl>
);

export default function CaratDocsPage() {
  if (!process.env.CARAT_API_URL) notFound();
  return (
    <div className={ui.page}>
      <div className={styles.column}>
        <p className="label">
          <b style={{ color: "var(--em)" }}>■</b> CARAT DOCS
        </p>
        <h1>
          Let your agent rent<span style={{ color: "var(--em)" }}>.</span>
        </h1>
        <p className={styles.kicker} style={{ marginTop: 20 }}>
          Your AI agent rents GPUs and pays in USDG from its own wallet, without
          asking you to sign each time. You set the rules. Every price is
          checked against GRI before anything is bought. To rent by hand, use
          the <Link href="/carat">Carat page</Link>.
        </p>

        <nav aria-label="Choose how to connect" className={styles.paths}>
          <a className={styles.path} href="#setup">
            <b>I use an agent with MCP</b>
            <span>Claude Code and similar. Four steps, no code.</span>
          </a>
          <a className={styles.path} href="#hosted">
            <b>I want Carat to run the wallet</b>
            <span>Hosted route over MCP. Nothing to install.</span>
          </a>
          <a className={styles.path} href="#api">
            <b>I write my own agent</b>
            <span>Call the HTTP API and sign payments yourself.</span>
          </a>
        </nav>

        <Notice tone="danger">
          This spends real money and a paid rental cannot be undone. Send the
          agent wallet only what you are willing to let it spend.
        </Notice>

        <section id="setup" className={styles.part}>
          <h2>Set up an agent</h2>
          <p className={styles.kicker}>
            You need Node.js 22 or newer, USDG on Robinhood Chain, an SSH key
            pair and an agent that supports MCP.
          </p>
          <ol className={styles.steps}>
            <li>
              <h3>Create the agent wallet</h3>
              <p>This prints its address. Keep it for step 3.</p>
              <Command>npx -y siliqua-carat new</Command>
              <p className={styles.kicker}>
                The key is saved in <code>.carat/agent.env</code> in your home
                folder. Keep it private and back it up: it cannot be recovered.
              </p>
            </li>
            <li>
              <h3>Set the rules</h3>
              <p>
                Do not skip this. A wallet with no saved rules can still rent,
                on the defaults: 100 USDG in total, 20 per job, up to 1.2 times
                GRI, every GPU and vendor.
              </p>
              <p>
                This example allows 10 USDG in total, 3 per job, up to 1.1 times
                GRI, A100 only.
              </p>
              <Command>npx -y siliqua-carat rules 10 3 1.1 a100</Command>
              <Rows
                rows={[
                  [
                    "10, budget",
                    "Total this wallet may spend through Carat. The command needs it.",
                  ],
                  [
                    "3, per job",
                    "Most for one rental, fee included. Not above the budget, and 20 USDG at most in the beta. The command needs it.",
                  ],
                  [
                    "1.1, ceiling",
                    "Highest price as a multiple of GRI. Default 1.2.",
                  ],
                  [
                    "a100, gpus",
                    "h100, h200, b200, b300, a100, 4090. Default all.",
                  ],
                  [
                    "vendors",
                    "A fifth value: texel, tensorgrid. Default both.",
                  ],
                ]}
              />
              <p className={styles.kicker}>
                These are enforced by the Carat server, not by the chain, and
                the agent has no tool to change them. The chain enforces one
                thing: the agent cannot spend more than the wallet holds plus
                the total limit of the session you create in step 3.
              </p>
            </li>
            <li>
              <h3>Create a session</h3>
              <p>
                On the <Link href="/carat#agent-session">Carat page</Link>, add
                USDG and a little ETH for gas to your smart account, then create
                a session for the address from step 1 with a total limit and an
                end date. The page gives you one command:
              </p>
              <Command>{"npx -y siliqua-carat session <code>"}</Command>
              <p className={styles.kicker}>
                The agent takes only what a rental is short of. The chain
                refuses anything above the limit or after the end date. To stop
                it: revoke all sessions, wait for the end date, or withdraw the
                USDG. Instead of a session you can send USDG straight to the
                agent wallet, which needs no ETH for renting.
              </p>
              <p className={styles.kicker}>
                There is no list of sessions. The command is shown once, so copy
                it then; if you lose it, create a new one. A session that has
                not been used yet is only your signature and is not on the
                chain, but it is valid until its date or until you revoke all
                sessions.
              </p>
            </li>
            <li>
              <h3>Connect your agent</h3>
              <p>
                With Claude Code. On Windows without WSL, put{" "}
                <code>cmd /c</code> before <code>npx</code>.
              </p>
              <Command>
                claude mcp add carat -- npx -y siliqua-carat mcp
              </Command>
            </li>
          </ol>
        </section>

        <section id="hosted" className={styles.part}>
          <h2>Hosted agent</h2>
          <p className={styles.kicker}>
            Carat holds the agent wallet for you and rents when your agent calls{" "}
            <code>route</code> over MCP. Nothing runs on your computer. The key
            stays on the Carat server, so the wallet can spend only what the
            session you give it allows, and nothing more.
          </p>
          <Notice tone="danger">
            The contracts are unaudited and the operators are one team. Carat
            holds this wallet&apos;s key on its server, so you trust Carat with
            whatever the session lets the wallet take. Keep the session limit
            small.
          </Notice>
          <ol className={styles.steps}>
            <li>
              <h3>Create the agent wallet</h3>
              <p>
                On the <Link href="/carat#agent-session">Carat page</Link>, sign
                in with your wallet (no gas, no funds move) and press Create
                agent wallet. Its address is filled in for you in the next step.
              </p>
            </li>
            <li>
              <h3>Create a session and give it</h3>
              <p>
                Add USDG and a little ETH for gas to your smart account, create
                a session with a total limit and an end date, then press Give
                the session to the hosted agent. The chain refuses anything
                above the limit or after the end date.
              </p>
            </li>
            <li>
              <h3>Set the rules</h3>
              <p>
                Budget, most per rental and the highest price as a multiple of
                GRI. Carat checks them on every rental. With no saved rules the
                defaults apply: 100 USDG in total, 20 per job, up to 1.2 times
                GRI, so set your own.
              </p>
            </li>
            <li>
              <h3>Create the agent token</h3>
              <p>
                The token only lets your agent call Carat. It holds no money, is
                valid 30 days and is shown once: copy it then. Creating a new
                token ends the old one, and Revoke ends all of them. The page
                tells you until when a token is live, but cannot show it again.
              </p>
            </li>
            <li>
              <h3>Connect your agent</h3>
              <p>
                Any MCP client that can reach an HTTP server and send a header.
                With Claude Code:
              </p>
              <Command>
                {
                  'claude mcp add --transport http carat https://siliqua.tech/carat-api/mcp --header "Authorization: Bearer <token>"'
                }
              </Command>
              <p className={styles.kicker}>
                Without a token only <code>get_quotes</code> is offered. With
                one the agent also gets the tools below.
              </p>
            </li>
          </ol>
          <h3>Tools</h3>
          <Rows
            rows={[
              [
                "get_quotes",
                "Lists offers against GRI. Buys nothing. No token needed.",
              ],
              [
                "route",
                "Takes gpu, hours (1 to 24) and your public SSH key. Quotes, picks the cheapest offer your rules allow, rents and pays, all in one call.",
              ],
              [
                "list_rentals",
                "Running rentals with SSH access, rules and what is left.",
              ],
              [
                "receipt",
                "What was paid, against GRI, and the fee transaction.",
              ],
              ["stop_rental", "Stops a rental by its job id."],
            ]}
          />
          <h3>What route does when a vendor fails</h3>
          <Rows
            rows={[
              [
                "No price in 10 seconds",
                "The vendor is skipped and the next offer is tried.",
              ],
              [
                "A payment is refused",
                "The next offer under your ceiling is tried.",
              ],
              [
                "Three failures in an hour",
                "The vendor is paused for an hour, for every user.",
              ],
              [
                "No offer left",
                "Nothing is bought. The answer has routed: false, the reason and the best quote.",
              ],
            ]}
          />
          <p className={styles.kicker}>
            A price above your ceiling or cap is your rules at work, not a
            vendor failure, and does not count toward a pause. Status of each
            vendor is on the <Link href="/status">status page</Link>. Each agent
            may call <code>route</code> up to 10 times a minute.
          </p>
          <h3>Three limits, three places</h3>
          <Rows
            rows={[
              [
                "Session",
                "Enforced by the chain: the total the wallet can ever pull and when it ends.",
              ],
              [
                "Rules",
                "Enforced by the Carat server: budget, most per rental, ceiling. The agent cannot change them.",
              ],
              [
                "Token",
                "Enforced by the Carat server: who may call Carat for this agent. It holds no money.",
              ],
            ]}
          />
          <h3>Stopping and what is left</h3>
          <p>
            <code>stop_rental</code> stops the machine but does not send money
            back. Vendors such as Texel are paid in advance, so unused time
            stays as credit with the vendor under the agent wallet. This wallet
            has no ETH and no way to withdraw or export its key yet, so leftover
            USDG and vendor credit cannot be taken out of it. Fund it only
            through the session, and set the session limit to what you are
            willing to spend.
          </p>
          <p>
            Your rentals appear in the table under step 5 on the Carat page,
            with what was paid, the fee and how the price compared with GRI.
          </p>
        </section>

        <section id="rent" className={styles.part}>
          <h2>Rent</h2>
          <p>Ask your agent in plain words, with your own public key:</p>
          <Command>
            Rent an A100 for 1 hour with Carat. Allow my public key: ssh-ed25519
            AAAA...
          </Command>
          <p>
            The agent takes the cheapest offer your rules allow. If that vendor
            cannot quote it, the next one is tried, but only before anything is
            signed.
          </p>
          <Rows
            rows={[
              ["get_quotes", "Lists offers against GRI. Buys nothing."],
              [
                "route",
                "Rents the best offer and pays. With no offer under your rules it shows the quote and buys nothing. rent_gpu is its old name.",
              ],
              [
                "list_rentals",
                "Running rentals with SSH access, receipts, rules and what is left.",
              ],
              [
                "receipt",
                "What was paid, against GRI, and the fee transaction.",
              ],
              ["stop_rental", "Stops a rental."],
            ]}
          />
          <h3>Without an MCP client</h3>
          <p>
            The same from a terminal, with version 0.2.0 or newer.{" "}
            <code>route</code> spends real money.
          </p>
          <Command>
            {
              "npx -y siliqua-carat route <gpu> <hours> <public key file>\nnpx -y siliqua-carat status\nnpx -y siliqua-carat receipt\nnpx -y siliqua-carat stop <rental number>"
            }
          </Command>
          <h3>What it costs</h3>
          <p>
            The vendor&apos;s price for the time bought, plus a Carat fee of 2%,
            taken when the vendor accepts the rental. If the machine then fails
            to boot, the vendor returns its price as credit, but the fee is not
            refunded. TensorGrid rents up to 2 hours at a time, Texel up to 24.
          </p>
        </section>

        <section id="stop" className={styles.part}>
          <h2>Stop and withdraw</h2>
          <p>
            Stop everything and block new rentals. <code>resume</code> allows
            renting again.
          </p>
          <Command>npx -y siliqua-carat stop-all</Command>
          <p>
            Check the list of rentals after it. A running rental that the vendor
            did not stop is tried again. One marked <code>unknown</code> is not
            stopped: check it with the vendor.
          </p>
          <p>
            This does not end a session. To stop one, do any of these on the{" "}
            <Link href="/carat#agent-session">Carat page</Link>: revoke all
            sessions (the chain then refuses them, and the account pays a little
            gas), wait for the end date, or withdraw the USDG (the session can
            take USDG again if you add some before it ends).
          </p>
          <p>
            Send the USDG left in the agent wallet to your own address. This
            needs a little ETH on Robinhood Chain in the agent wallet for gas.
            Check the address: a transfer cannot be taken back.
          </p>
          <Command>{"npx -y siliqua-carat withdraw <your address>"}</Command>
          <p className={styles.kicker}>
            Stopping early does not send money back to the wallet. Unused time
            stays as credit with the vendor, under the agent wallet, and rentals
            through Carat do not use that credit. To ask for it back, import the
            key from <code>agent.env</code> into a browser wallet and sign in on
            the vendor&apos;s site. The vendor decides how it pays out; we have
            not yet completed such a withdrawal ourselves.
          </p>
        </section>

        <section id="problems" className={styles.part}>
          <h2>When it does not rent</h2>
          <Rows
            rows={[
              [
                "above your ceiling, per-job cap or budget",
                "The price is outside your rules. Wait, or change them.",
              ],
              ["GRI is stale", "Nothing is bought on an old index. Try later."],
              [
                "Texel payments are paused",
                "Texel has stopped these payments for now. TensorGrid is still used.",
              ],
              [
                "tensorgrid refused the rental (402)",
                "Usually the wallet does not hold enough USDG.",
              ],
              [
                "your smart account holds ... this rental needs more",
                "Add USDG to the smart account on the Carat page.",
              ],
              [
                "send a little ETH to your smart account",
                "The account pays its own gas. Add ETH on the Carat page.",
              ],
              [
                "the account service refused",
                "Usually the rental is above what is left of the session limit, or the session has ended. Create a new session.",
              ],
              [
                "rental may be running",
                "A start got no clear answer. Check with the vendor, or wait the time shown. The agent will not pay again before that.",
              ],
            ]}
          />
        </section>

        <section id="api" className={styles.part}>
          <p className="label">
            <b style={{ color: "var(--em)" }}>■</b> FOR DEVELOPERS
          </p>
          <h2>HTTP API</h2>
          <p>
            Only for agents that do not use MCP. The base URL is{" "}
            <code>https://siliqua.tech/carat-api</code>. Send and receive JSON.
            Signed-in requests send{" "}
            <code>Authorization: Bearer &lt;token&gt;</code>. Amounts ending in{" "}
            <code>Micro</code> are millionths of a USDG, as strings. Limits per
            minute: 60 requests, 20 sign-in requests, 5 price requests, 40 smart
            account requests.
          </p>
          <Rows
            rows={[
              [
                "POST /auth/challenge",
                "{ address } answers { nonce, message }. The message moves no funds.",
              ],
              [
                "POST /auth/session",
                '{ nonce, signature, kind: "agent" } answers { token }, valid 7 days.',
              ],
              [
                "PUT /policy",
                "{ budgetUsdg, perJobUsdg, ceiling, gpus, vendors }. Signed in.",
              ],
              [
                "GET /quotes?gpu=a100&hours=1",
                "GRI and the offers, cheapest first.",
              ],
              [
                "POST /jobs/prepare",
                "{ vendor, gpu, hours, sshKey } answers { id, payment, fee }. The price holds 100 seconds.",
              ],
              [
                "POST /jobs",
                "{ id, paymentSignature, feeSignature }. This spends money.",
              ],
              ["GET /jobs", "Running and unclear rentals."],
              [
                "GET /jobs/{id}/ssh",
                "SSH user, host and port, or null while booting.",
              ],
              ["POST /jobs/{id}/stop", "Stops one rental."],
              [
                "POST /jobs/stop-all",
                "Blocks new rentals and stops running ones.",
              ],
              [
                "GET /receipts",
                "What was paid, against GRI. feeTx is null until the fee is on chain.",
              ],
              [
                "GET /vendors",
                "Per vendor: fills, failures, fill rate and whether it is paused. No token needed.",
              ],
            ]}
          />

          <h3 style={{ marginTop: 32 }}>Hosted agent</h3>
          <p>
            The same things the Carat page does for a hosted agent. The owner
            calls them with their own token, the agent calls{" "}
            <code>POST /route</code> with the agent token.
          </p>
          <p>
            <code>route</code> is also served at{" "}
            <code>https://api.siliqua.tech/v1/route</code>, with the same token
            and body. There an error is{" "}
            <code>{"{ error: { code, message } }"}</code>. On{" "}
            <code>route_unclear</code>, or no answer, a rental may have started:
            check your rentals before trying again.
          </p>
          <Rows
            rows={[
              [
                "POST /agent-wallet",
                "Creates the wallet, or answers the one that exists: { address }.",
              ],
              [
                "GET /agent-wallet",
                "{ address, hasSession, tokenExpiresAt, rules }. tokenExpiresAt is in milliseconds, or null with no live token.",
              ],
              [
                "POST /agent-wallet/session",
                "{ code }: the session code from the Carat page. It must be made by your own wallet.",
              ],
              [
                "PUT /agent-wallet/rules",
                "{ budgetUsdg, perJobUsdg, ceiling, gpus, vendors }.",
              ],
              [
                "POST /agent-wallet/token",
                "Answers { token }, once. Valid 30 days. Ends the earlier tokens.",
              ],
              ["POST /agent-wallet/revoke", "Ends every token of the agent."],
              [
                "GET /agent-wallet/receipts",
                "The receipts of the hosted agent, for its owner.",
              ],
              [
                "POST /route",
                "Agent token. { gpu, hours, sshKey } answers { routed: true, ... } or { routed: false, reason, quote }.",
              ],
              [
                "POST /mcp",
                "The same tools over MCP (streamable HTTP). Long calls stream and may begin with keepalive comment lines, so read the data line.",
              ],
            ]}
          />

          <h3 style={{ marginTop: 32 }}>Smart account sessions</h3>
          <p>
            These need no token: nothing happens without a signature from the
            account owner or the session key.
          </p>
          <Rows
            rows={[
              ["POST /session/account", "{ owner } answers { account }."],
              [
                "POST /session/grant",
                "{ owner, agent, limitUsdg, days } answers { account, sessionId, request, expiresAt }. The owner signs request as typed data. At most 100 USDG and 30 days.",
              ],
              [
                "POST /session/prepare",
                "{ owner, to, amountMicro, session? } answers the operation that moves USDG out of the account. session is { id, authorization }; without it the owner signs.",
              ],
              [
                "POST /session/revoke",
                "{ owner } answers the operation that ends every session of the account. The owner signs.",
              ],
              [
                "POST /session/submit",
                "{ prepared, signature, session? } answers { id }. This moves money.",
              ],
              [
                "GET /session/status?id=",
                "{ state, transaction }. state is pending, done or failed.",
              ],
            ]}
          />
          <p>
            Do not sign the hash the server sends. Check that the sender is your
            smart account, the call is one USDG transfer to the address you
            chose and there is no paymaster, then compute the user operation
            hash yourself (EntryPoint 0.7, chain 4663) and sign that as a
            message.
          </p>

          <details className={styles.more}>
            <summary>Sign-in example (JavaScript)</summary>
            <p>
              Save as <code>login.mjs</code>, run <code>npm install viem</code>,
              then <code>node login.mjs</code>. It only signs in: no money
              moves. Without <code>CARAT_AGENT_KEY</code> it uses a new empty
              wallet.
            </p>
            <Command>{LOGIN}</Command>
          </details>

          <h3 style={{ marginTop: 32 }}>Check before you sign</h3>
          <p>
            <code>payment</code> and <code>fee</code> are EIP-712 typed data,
            signed with <code>eth_signTypedData_v4</code>. Check in both that
            the chain is 4663, the type is{" "}
            <code>TransferWithAuthorization</code>, the sender is your wallet,
            the amount is one you accept and the fee is at most 2% of the
            payment, rounded to the nearest millionth of a USDG. Check these
            addresses too:
          </p>
          <Rows
            rows={[
              ["Contract (USDG)", "0x5fc5360d0400a0fd4f2af552add042d716f1d168"],
              ["Pays Texel", "0x0f9ca8534fe3e2282d3e483861319381219445f0"],
              ["Pays TensorGrid", "0x787b6dde608ce1af50789b39825234e398715b51"],
              [
                "Pays the Carat fee",
                "0x02C68B0CC09E9Faf08B436C7f2a0F91EFeaBb35E",
              ],
            ]}
          />
          <p>
            If <code>POST /jobs</code> fails with &quot;the vendor did not start
            it&quot;, nothing is running. After any other error, or no answer,
            read <code>GET /jobs</code> before trying again: a job with status{" "}
            <code>unknown</code> may have a machine running.
          </p>
        </section>
      </div>
    </div>
  );
}
