"use client";

import {
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useState,
} from "react";
import { formatUnits } from "viem";
import { errorText, UserError } from "../lib/wallet";
import { useAppState } from "./AppState";
import styles from "./CaratApp.module.css";
import { CopyButton } from "./CopyButton";
import { DataTable } from "./primitives";
import ui from "./ui.module.css";

const MCP_URL = "https://siliqua.tech/carat-api/mcp";

type Wallet = {
  address: string | null;
  hasSession?: boolean;
  rules?: { budgetUsdg: string; perJobUsdg: string; ceiling: string } | null;
  // Only the hash of a token is kept, so the page knows one is live but cannot show it again.
  tokenExpiresAt?: number | null;
};

type AgentReceipt = {
  vendor: string;
  gpu: string;
  startedAt: number;
  paidMicro: string;
  feeMicro: string;
  vsGriBps: string;
  stopReason: string;
  creditMicro: string | null;
};

type Step = "wallet" | "session" | "rules" | "token" | "revoke";

const usd = (micro: string) => Number(formatUnits(BigInt(micro), 6)).toFixed(3);
const utc = (ms: number) =>
  new Date(ms).toISOString().slice(0, 16).replace("T", " ");
// The column is narrow, so the table drops the year.
const shortUtc = (ms: number) => utc(ms).slice(5);

async function hosted<T>(
  path: string,
  token: string,
  method = "GET",
  body?: object,
): Promise<T> {
  const response = await fetch(`/carat-api${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body && { "content-type": "application/json" }),
    },
    body: body && JSON.stringify(body),
  });
  // A restarting service is answered by the proxy with an HTML page.
  const data = await response.json().catch(() => {
    throw new UserError(
      `The service did not answer (${response.status}). Try again in a minute.`,
    );
  });
  if (!response.ok) throw new UserError(data.error);
  return data as T;
}

// An agent that Carat runs for you: it rents when your own agent calls `route`, from the wallet
// below, within your rules. Its key is held by the Carat server, so it holds only what the session
// above lets it take, never more.
export function HostedAgent({
  token,
  code,
  onAddress,
  signIn,
  signingIn,
  children,
}: {
  token: string;
  // The session code made in step 4, handed to the hosted agent so it can draw funds.
  code: string;
  onAddress: (address: string) => void;
  signIn: () => void;
  signingIn: boolean;
  // Step 4, the session form, sits between the wallet and the last step.
  children: ReactNode;
}) {
  const { toast } = useAppState();
  const [wallet, setWallet] = useState<Wallet>();
  const [agentToken, setAgentToken] = useState("");
  const [receipts, setReceipts] = useState<AgentReceipt[]>([]);
  // The step running now, and the one that last finished, so a button can say which.
  const [working, setWorking] = useState<Step | "">("");
  const [finished, setFinished] = useState<Step | "">("");
  const busy = working !== "";
  // The session code already handed over, so a new code reads as not given yet.
  const [givenCode, setGivenCode] = useState("");
  const given = code !== "" && givenCode === code;

  const load = useCallback(async () => {
    const found = await hosted<Wallet>("/agent-wallet", token);
    setWallet(found);
    if (found.address) {
      onAddress(found.address);
      const list = await hosted<{ receipts: AgentReceipt[] }>(
        "/agent-wallet/receipts",
        token,
      );
      setReceipts(list.receipts);
    }
  }, [token, onAddress]);

  useEffect(() => {
    if (!token) return;
    load().catch((error: unknown) => toast(errorText(error)));
  }, [token, load, toast]);

  async function act(step: Step, run: () => Promise<void>) {
    setWorking(step);
    setFinished("");
    try {
      await run();
      setFinished(step);
    } catch (error) {
      toast(errorText(error));
    }
    setWorking("");
  }

  const label = (step: Step, idle: string, going: string, ended: string) =>
    working === step ? going : finished === step ? ended : idle;

  const create = () =>
    act("wallet", async () => {
      await hosted("/agent-wallet", token, "POST", {});
      await load();
    });

  const giveSession = () =>
    act("session", async () => {
      await hosted("/agent-wallet/session", token, "POST", { code });
      await load();
      setGivenCode(code);
    });

  function saveRules(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    act("rules", async () => {
      await hosted("/agent-wallet/rules", token, "PUT", {
        budgetUsdg: value("budget"),
        perJobUsdg: value("perJob"),
        ceiling: value("ceiling"),
        vendors: ["texel", "tensorgrid"],
        gpus: ["h100", "h200", "b200", "b300", "a100", "4090"],
      });
      await load();
    });
  }

  const makeToken = () =>
    act("token", async () => {
      const made = await hosted<{ token: string }>(
        "/agent-wallet/token",
        token,
        "POST",
        {},
      );
      setAgentToken(made.token);
      await load();
    });

  const revokeTokens = () =>
    act("revoke", async () => {
      await hosted("/agent-wallet/revoke", token, "POST", {});
      setAgentToken("");
      await load();
    });

  const field = (label: string, name: string, initial: string) => (
    <label className={styles.field}>
      <span className="label">{label}</span>
      <input
        name={name}
        className={ui.input}
        defaultValue={initial}
        inputMode="decimal"
      />
    </label>
  );

  return (
    <>
      <div className={styles.step}>
        <p className="label">3 · Agent wallet (hosted)</p>
        <p>
          Skip this step if your agent runs on your own computer. For a hosted
          agent, Carat keeps its wallet and rents when your agent calls{" "}
          <code>route</code> over MCP. The key stays on the Carat server, so the
          wallet holds only what the session in step 4 lets it take. The
          contracts are unaudited and the operators are one team.
        </p>
        {!token && (
          <>
            <p>
              Sign in first, so the wallet is tied to you. Signing moves no
              funds and costs no gas.
            </p>
            <button
              type="button"
              className={`${ui.btn} ${ui.primary}`}
              disabled={signingIn}
              onClick={signIn}
            >
              Sign in with your wallet
            </button>
          </>
        )}
        {token && wallet && !wallet.address && (
          <button
            type="button"
            className={`${ui.btn} ${ui.primary}`}
            disabled={busy}
            onClick={create}
          >
            {label("wallet", "Create agent wallet", "Creating…", "Created")}
          </button>
        )}
        {wallet?.address && (
          <>
            <p>
              Your agent wallet. It is filled in for you in step 4, so you do
              not need to copy it.
            </p>
            <p className={styles.address}>
              <code>{wallet.address}</code>
            </p>
            <CopyButton text={wallet.address} />
          </>
        )}
      </div>

      {children}

      <div className={styles.step}>
        <p className="label">5 · Run the hosted agent</p>
        {!wallet?.address ? (
          <p>Available after step 3 and step 4.</p>
        ) : (
          <>
            <p>
              <strong>a.</strong> Session: give the one from step 4 to the
              hosted agent, so it can draw funds from your smart account.
            </p>
            <div className={styles.actions}>
              <button
                type="button"
                className={ui.btn}
                disabled={busy || !code}
                onClick={giveSession}
              >
                {label(
                  "session",
                  "Give the session to the hosted agent",
                  "Giving…",
                  "Given",
                )}
              </button>
            </div>
            <p>
              {given
                ? "Given. The hosted agent can now draw funds with this session."
                : code
                  ? "Ready to give."
                  : wallet.hasSession
                    ? "A session is already saved. Create a new one in step 4 only to replace it."
                    : "Create the session in step 4 first."}
            </p>
            <p>
              <strong>b.</strong> Rules: the most it may spend and the highest
              price it may pay. Carat enforces them on every rental.
            </p>
            <form onSubmit={saveRules}>
              <div className={styles.pair}>
                {field(
                  "Budget, USDG",
                  "budget",
                  wallet.rules?.budgetUsdg ?? "5",
                )}
                {field(
                  "Most per rental, USDG",
                  "perJob",
                  wallet.rules?.perJobUsdg ?? "5",
                )}
                {field(
                  "Ceiling, times GRI",
                  "ceiling",
                  wallet.rules?.ceiling ?? "1.5",
                )}
              </div>
              <div className={styles.actions}>
                <button type="submit" className={ui.btn} disabled={busy}>
                  {label("rules", "Save rules", "Saving…", "Saved")}
                </button>
              </div>
            </form>
            <p>
              <strong>c.</strong> Token: who may call Carat for this agent. It
              holds no money and can be revoked at any time.
            </p>
            <div className={styles.actions}>
              <button
                type="button"
                className={`${ui.btn} ${ui.primary}`}
                disabled={busy}
                onClick={makeToken}
              >
                {label("token", "Create agent token", "Creating…", "Created")}
              </button>
              <button
                type="button"
                className={ui.btn}
                disabled={busy}
                onClick={revokeTokens}
              >
                {label("revoke", "Revoke agent tokens", "Revoking…", "Revoked")}
              </button>
            </div>
            <p>
              {wallet.tokenExpiresAt
                ? `A token is active until ${utc(wallet.tokenExpiresAt)} UTC. It cannot be shown again. Creating a new one ends it.`
                : "No active token."}
            </p>
            {agentToken && (
              <div role="status" className={styles.reveal}>
                <p className={styles.revealNote}>
                  Shown once. Valid 30 days. Creating a new token ends this one.
                </p>
                {[
                  ["MCP address", MCP_URL],
                  ["Token", agentToken],
                  ["Header to send", `Authorization: Bearer ${agentToken}`],
                ].map(([name, value]) => (
                  <div key={name} className={styles.revealRow}>
                    <span className={`label ${styles.revealName}`}>{name}</span>
                    <code className={styles.revealValue}>{value}</code>
                    <span className={styles.revealCopy}>
                      <CopyButton text={value as string} />
                    </span>
                  </div>
                ))}
              </div>
            )}
            {receipts.length > 0 && (
              <div className={styles.fullRow}>
                <DataTable caption="Rentals of the hosted agent">
                  <thead>
                    <tr>
                      <th>Rental</th>
                      <th>Started (UTC)</th>
                      <th>Paid USDG</th>
                      <th>Fee USDG</th>
                      <th>Vendor credit</th>
                      <th>vs GRI</th>
                      <th>Ended</th>
                    </tr>
                  </thead>
                  <tbody>
                    {receipts.map((r) => (
                      <tr key={`${r.startedAt}-${r.vendor}-${r.gpu}`}>
                        <td>
                          {r.vendor} {r.gpu}
                        </td>
                        <td>{shortUtc(r.startedAt)}</td>
                        <td>{usd(r.paidMicro)}</td>
                        <td>{usd(r.feeMicro)}</td>
                        <td>
                          {r.creditMicro ? usd(r.creditMicro) : "not reported"}
                        </td>
                        <td>{(Number(r.vsGriBps) / 100).toFixed(1)}%</td>
                        <td>{r.stopReason}</td>
                      </tr>
                    ))}
                  </tbody>
                </DataTable>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
