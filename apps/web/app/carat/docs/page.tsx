import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DataTable, Notice } from "../../../components/primitives";
import ui from "../../../components/ui.module.css";

// Kept out of search results, like the Carat page.
export const metadata: Metadata = {
  title: "Carat docs",
  description: "Let your AI agent rent GPUs through Carat, with MCP or HTTP.",
  robots: { index: false, follow: false },
};

const SECTIONS = [
  ["before", "Before you start"],
  ["setup", "Set up an agent"],
  ["rent", "Rent"],
  ["stop", "Stop and withdraw"],
  ["problems", "When it does not rent"],
  ["api", "HTTP API"],
] as const;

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

const Code = ({ children }: { children: string }) => (
  <pre className={ui.code}>
    <code>{children}</code>
  </pre>
);

const Table = ({
  caption,
  head,
  rows,
}: {
  caption: string;
  head: [string, string];
  rows: [string, string][];
}) => (
  <div style={{ margin: "24px 0" }}>
    <DataTable caption={caption}>
    <thead>
      <tr>
        <th scope="col">{head[0]}</th>
        <th scope="col">{head[1]}</th>
      </tr>
    </thead>
    <tbody>
      {rows.map(([name, meaning]) => (
        <tr key={name}>
          {/* Names and routes are typed as they are, so never upper-cased. */}
          <th scope="row" style={{ textTransform: "none" }}>
            {name}
          </th>
          <td className={ui.identifier}>{meaning}</td>
        </tr>
      ))}
    </tbody>
    </DataTable>
  </div>
);

export default function CaratDocsPage() {
  if (!process.env.CARAT_API_URL) notFound();
  return (
    <div className={`${ui.page} ${ui.doc}`}>
      <p className="label">
        <b style={{ color: "var(--em)" }}>■</b> CARAT DOCS
      </p>
      <h1>
        Let your agent rent<span style={{ color: "var(--em)" }}>.</span>
      </h1>
      <p style={{ marginTop: 20 }}>
        An AI agent can rent a GPU and pay for it in USDG without asking you to
        sign each time. It has its own wallet, you set the rules, and every price
        is checked against GRI before anything is bought. To rent by hand, use
        the <Link href="/carat">Carat page</Link>.
      </p>

      <nav aria-label="On this page" className={ui.toc}>
        {SECTIONS.map(([id, title]) => (
          <a key={id} href={`#${id}`}>
            {title}
          </a>
        ))}
      </nav>

      <h3 id="before">Before you start</h3>
      <Notice tone="danger">
        This spends real money and a paid rental cannot be undone. Send the agent
        wallet only what you are willing to let it spend.
      </Notice>
      <ul className={ui.list}>
        <li>
          The chain guarantees only that the agent cannot spend more than its
          wallet holds. Budget, per job cap, vendors, GPUs and price ceiling are
          enforced by the Carat server, for rentals made through Carat. Anyone
          holding the wallet key can pay a vendor directly.
        </li>
        <li>
          The key is saved in <code>.carat/agent.env</code> in your home folder.
          Keep it private and back it up. It cannot be recovered.
        </li>
        <li>
          You need Node.js 22 or newer, USDG on Robinhood Chain, an SSH key pair
          and an agent that supports MCP.
        </li>
      </ul>

      <h3 id="setup">Set up an agent</h3>
      <p>1. Create the agent wallet. This prints its address.</p>
      <Code>npx -y siliqua-carat new</Code>
      <p style={{ marginTop: 16 }}>
        2. Set the rules. This example allows 10 USDG in total, 3 per job, up to
        1.1 times GRI, A100 only.
      </p>
      <Code>npx -y siliqua-carat rules 10 3 1.1 a100</Code>
      <Table
        caption="Rules, in this order"
        head={["Rule", "Meaning"]}
        rows={[
          ["budget", "Total this wallet may spend through Carat. Required."],
          [
            "per job",
            "Most for one rental, fee included, up to 20 USDG in the beta. Required.",
          ],
          ["ceiling", "Highest price as a multiple of GRI. Default 1.2."],
          ["gpus", "h100, h200, b200, b300, a100, 4090. Default all."],
          ["vendors", "texel, tensorgrid. Default both."],
        ]}
      />
      <p style={{ marginTop: 16 }}>
        3. Send USDG on Robinhood Chain to the address from step 1. Renting needs
        no ETH.
      </p>
      <p>
        4. Connect your agent. With Claude Code (on Windows without WSL, put{" "}
        <code>cmd /c</code> before <code>npx</code>):
      </p>
      <Code>claude mcp add carat -- npx -y siliqua-carat mcp</Code>

      <h3 id="rent">Rent</h3>
      <p>Ask your agent in plain words, for example:</p>
      <Code>
        Rent an A100 for 1 hour with Carat. Allow my public key: ssh-ed25519
        AAAA...
      </Code>
      <Table
        caption="Tools the agent gets"
        head={["Tool", "What it does"]}
        rows={[
          ["get_quotes", "Lists offers against GRI. Buys nothing."],
          ["rent_gpu", "Rents and pays."],
          [
            "list_rentals",
            "Running rentals with SSH access, receipts, rules and what is left.",
          ],
          ["stop_rental", "Stops a rental."],
        ]}
      />
      <p style={{ marginTop: 16 }}>
        The agent takes the cheapest offer your rules allow. If that vendor
        cannot quote it, the next one is tried, but only before anything is
        signed. It has no tool to change your rules.
      </p>
      <p>
        You pay the vendor for the time bought, plus a Carat fee of 2%, taken
        when the vendor accepts the rental. If the machine then fails to boot,
        the vendor returns its price as credit, but the fee is not refunded.
        TensorGrid rents up to 2 hours at a time, Texel up to 24.
      </p>

      <h3 id="stop">Stop and withdraw</h3>
      <p>
        Stop everything and block new rentals. <code>resume</code> allows renting
        again.
      </p>
      <Code>npx -y siliqua-carat stop-all</Code>
      <p style={{ marginTop: 16 }}>
        Send the USDG left in the agent wallet to your own address. This needs a
        little ETH on Robinhood Chain in the agent wallet for gas. Check the
        address: a transfer cannot be taken back.
      </p>
      <Code>{"npx -y siliqua-carat withdraw <your address>"}</Code>
      <p style={{ marginTop: 16 }}>
        Stopping early does not send money back to the wallet. Unused time stays
        as credit with the vendor, under the agent wallet. Withdraw that on the
        vendor&apos;s site.
      </p>

      <h3 id="problems">When it does not rent</h3>
      <Table
        caption="Messages"
        head={["Message", "What to do"]}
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
            "rental may be running",
            "A start got no clear answer. Check with the vendor, or wait the time shown. The agent will not pay again before that.",
          ],
        ]}
      />

      <h3 id="api">HTTP API</h3>
      <p>
        Only for agents that do not use MCP. The base URL is{" "}
        <code>https://siliqua.tech/carat-api</code>. Send and receive JSON.
        Amounts ending in <code>Micro</code> are millionths of a USDG, as
        strings. Limits per minute: 60 requests, 20 sign-in requests, 5 price
        requests.
      </p>
      <Table
        caption="Routes"
        head={["Request", "What it does"]}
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
          ["POST /jobs/stop-all", "Stops all and blocks new ones."],
          ["GET /receipts", "What was paid, against GRI."],
        ]}
      />
      <p>
        Signed-in requests send <code>Authorization: Bearer &lt;token&gt;</code>.
      </p>

      <details style={{ marginTop: 16 }}>
        <summary style={{ cursor: "pointer" }}>Sign-in example (JavaScript)</summary>
        <p style={{ margin: "12px 0" }}>
          Save as <code>login.mjs</code>, run <code>npm install viem</code>, then{" "}
          <code>node login.mjs</code>. It only signs in: no money moves. Without{" "}
          <code>CARAT_AGENT_KEY</code> it uses a new empty wallet.
        </p>
        <Code>{LOGIN}</Code>
      </details>

      <h4 style={{ marginTop: 32 }}>Check before you sign</h4>
      <p>
        <code>payment</code> and <code>fee</code> are EIP-712 typed data, signed
        with <code>eth_signTypedData_v4</code>. Check both:
      </p>
      <ul className={ui.list} style={{ marginTop: 12 }}>
        <li>The chain is 4663.</li>
        <li>
          The contract is USDG,{" "}
          <code>0x5fc5360d0400a0fd4f2af552add042d716f1d168</code>.
        </li>
        <li>
          The type is <code>TransferWithAuthorization</code>.
        </li>
        <li>The sender is your wallet.</li>
        <li>
          The amount is one you accept, and the fee is at most 2% of the payment.
        </li>
        <li>The receiver is in the table below.</li>
      </ul>
      <Table
        caption="Receivers"
        head={["Payee", "Address"]}
        rows={[
          ["Texel", "0x0f9ca8534fe3e2282d3e483861319381219445f0"],
          ["TensorGrid", "0x787b6dde608ce1af50789b39825234e398715b51"],
          ["Carat fee", "0x02C68B0CC09E9Faf08B436C7f2a0F91EFeaBb35E"],
        ]}
      />
      <p style={{ marginTop: 16 }}>
        If <code>POST /jobs</code> fails with &quot;the vendor did not start
        it&quot;, nothing is running. After any other error, or no answer, read{" "}
        <code>GET /jobs</code> before trying again: a job with status{" "}
        <code>unknown</code> may have a machine running.
      </p>
    </div>
  );
}
