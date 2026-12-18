"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";
import { errorText, UserError } from "../lib/wallet";
import { useAppState } from "./AppState";
import styles from "./CaratApp.module.css";
import { CopyButton } from "./CopyButton";
import ui from "./ui.module.css";

const MCP_URL = "https://siliqua.tech/carat-api/mcp";

type Wallet = {
  address: string | null;
  hasSession?: boolean;
  rules?: { budgetUsdg: string; perJobUsdg: string; ceiling: string } | null;
};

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
}: {
  token: string;
  // The session code made above, handed to the hosted agent so it can draw funds.
  code: string;
  onAddress: (address: string) => void;
}) {
  const { toast } = useAppState();
  const [wallet, setWallet] = useState<Wallet>();
  const [agentToken, setAgentToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");

  const load = useCallback(async () => {
    const found = await hosted<Wallet>("/agent-wallet", token);
    setWallet(found);
    if (found.address) onAddress(found.address);
  }, [token, onAddress]);

  useEffect(() => {
    if (!token) return;
    load().catch((error: unknown) => toast(errorText(error)));
  }, [token, load, toast]);

  async function act(run: () => Promise<void>) {
    setBusy(true);
    setDone("");
    try {
      await run();
    } catch (error) {
      toast(errorText(error));
    }
    setBusy(false);
  }

  const create = () =>
    act(async () => {
      await hosted("/agent-wallet", token, "POST", {});
      await load();
    });

  const giveSession = () =>
    act(async () => {
      await hosted("/agent-wallet/session", token, "POST", { code });
      await load();
      setDone("The hosted agent can now draw funds with this session.");
    });

  function saveRules(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    act(async () => {
      await hosted("/agent-wallet/rules", token, "PUT", {
        budgetUsdg: value("budget"),
        perJobUsdg: value("perJob"),
        ceiling: value("ceiling"),
        vendors: ["texel", "tensorgrid"],
        gpus: ["h100", "h200", "b200", "b300", "a100", "4090"],
      });
      await load();
      setDone("Rules saved.");
    });
  }

  const makeToken = () =>
    act(async () => {
      const made = await hosted<{ token: string }>(
        "/agent-wallet/token",
        token,
        "POST",
        {},
      );
      setAgentToken(made.token);
    });

  const revokeTokens = () =>
    act(async () => {
      await hosted("/agent-wallet/revoke", token, "POST", {});
      setAgentToken("");
      setDone("Every token of this agent is revoked.");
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
    <div className={styles.step}>
      <p className="label">Hosted agent</p>
      <p>
        No computer needed: Carat keeps a wallet for your agent and rents when
        it calls <code>route</code> over MCP. The key stays on the Carat server,
        so the wallet holds only what the session above lets it take. The
        contracts are unaudited and the operators are one team.
      </p>
      {!token && <p>Sign in above to create the hosted agent wallet.</p>}
      {token && wallet && !wallet.address && (
        <button
          type="button"
          className={`${ui.btn} ${ui.primary}`}
          disabled={busy}
          onClick={create}
        >
          Create agent wallet
        </button>
      )}
      {wallet?.address && (
        <>
          <p>
            Agent wallet address. Paste it in the session form above, then
            create the session:
          </p>
          <p className={styles.address}>
            <code>{wallet.address}</code>
          </p>
          <CopyButton text={wallet.address} />
          <div className={styles.actions}>
            <button
              type="button"
              className={ui.btn}
              disabled={busy || !code}
              onClick={giveSession}
            >
              Give the session to the hosted agent
            </button>
          </div>
          <p>
            {wallet.hasSession
              ? "A session is saved. Creating a new one replaces it after you give it again."
              : "No session saved yet. Create one above, then give it here."}
          </p>
          <form onSubmit={saveRules}>
            <div className={styles.pair}>
              {field("Budget, USDG", "budget", wallet.rules?.budgetUsdg ?? "5")}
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
                Save rules
              </button>
            </div>
          </form>
          <div className={styles.actions}>
            <button
              type="button"
              className={`${ui.btn} ${ui.primary}`}
              disabled={busy}
              onClick={makeToken}
            >
              Create agent token
            </button>
            <button
              type="button"
              className={ui.btn}
              disabled={busy}
              onClick={revokeTokens}
            >
              Revoke agent tokens
            </button>
          </div>
          {agentToken && (
            <div role="status">
              <p>
                Shown once, valid 30 days. Give your agent this MCP address and
                send the token as <code>Authorization: Bearer TOKEN</code>.
                Creating a new token ends the old one.
              </p>
              <p className={styles.address}>
                <code>{MCP_URL}</code>
              </p>
              <CopyButton text={MCP_URL} />
              <p className={styles.address}>
                <code>{agentToken}</code>
              </p>
              <CopyButton text={agentToken} />
            </div>
          )}
          {done && <p role="status">{done}</p>}
        </>
      )}
    </div>
  );
}
