"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";
import { formatUnits } from "viem";
import {
  authorize,
  errorText,
  isRejection,
  signText,
  useAccount,
} from "../lib/wallet";
import { useAppState } from "./AppState";
import styles from "./CaratApp.module.css";
import { GpuChip } from "./GpuChip";
import { DataTable, Notice } from "./primitives";
import ui from "./ui.module.css";

// Amounts arrive as strings of micro-USD.
type Offer = {
  vendor: string;
  microUsdPerHour: string;
  totalMicroUsd: string;
  ratioBps: string;
  withinCeiling: boolean;
  allowed?: boolean;
  refused?: string[];
};
type Quote = {
  gpu: string;
  hours: string;
  gri: { microUsd: string; status: string; updatedAt: string };
  mayBuy: boolean;
  reason: string | null;
  offers: Offer[];
  unavailable: string[];
};
type Rentals = {
  jobs: {
    id: number;
    vendor: string;
    gpu: string;
    status: string;
    secondsLeft: number;
    costMicro: string;
  }[];
  stopped: boolean;
  leftMicro: string | null;
};
type Receipt = {
  vendor: string;
  gpu: string;
  seconds: number;
  startedAt: number;
  paidMicro: string;
  feeMicro: string;
  griMicro: string;
  vsGriBps: string;
  stopReason: string;
};
type Policy = {
  budgetUsdg: string;
  perJobUsdg: string;
  ceiling: string;
  vendors: string[];
  gpus: string[];
};

const GPUS: [string, string][] = [
  ["h100", "H100"],
  ["h200", "H200"],
  ["b200", "B200"],
  ["b300", "B300"],
  ["a100", "A100"],
  ["4090", "RTX 4090"],
];
// Memory per card of the class each index prices.
const VRAM: Record<string, string> = {
  h100: "80 GB SXM",
  h200: "141 GB SXM",
  b200: "180 GB",
  b300: "288 GB",
  a100: "80 GB",
  "4090": "24 GB",
};
const VENDORS: [string, string][] = [
  ["texel", "Texel"],
  ["tensorgrid", "TensorGrid"],
];
const DEFAULTS: Policy = {
  budgetUsdg: "100",
  perJobUsdg: "20",
  ceiling: "1.2",
  vendors: VENDORS.map(([v]) => v),
  gpus: GPUS.map(([v]) => v),
};

const usd = (micro: string) => Number(formatUnits(BigInt(micro), 6)).toFixed(3);

async function call<T>(
  path: string,
  token: string,
  method = "GET",
  body?: object,
): Promise<T> {
  const headers: Record<string, string> = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body) headers["content-type"] = "application/json";
  const response = await fetch(`/carat-api${path}`, {
    method,
    headers,
    body: body && JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data as T;
}

export function CaratApp() {
  const account = useAccount();
  const { toast } = useAppState();
  const [session, setSession] = useState<{ token: string; address: string }>();
  // A session belongs to one wallet account; after a switch the new one signs in for itself.
  const token = session && session.address === account ? session.token : "";

  const [renting, setRenting] = useState("off");
  const [quote, setQuote] = useState<Quote>();
  const [gpu, setGpu] = useState("h100");
  const [policy, setPolicy] = useState(DEFAULTS);
  const [rentals, setRentals] = useState<Rentals>();
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [busy, setBusy] = useState(false);

  const act = useCallback(
    async (run: () => Promise<void>) => {
      setBusy(true);
      try {
        await run();
      } catch (error) {
        if (!isRejection(error)) toast(errorText(error));
      }
      setBusy(false);
    },
    [toast],
  );

  useEffect(() => {
    call<{ renting: string }>("/config", "").then(
      (config) => setRenting(config.renting),
      (error: unknown) => toast(errorText(error)),
    );
  }, [toast]);

  const refresh = useCallback(async () => {
    setRentals(await call<Rentals>("/jobs", token));
    const list = await call<{ receipts: Receipt[] }>("/receipts", token);
    setReceipts(list.receipts);
  }, [token]);

  // Only while something is running; the monitor on the server does the stopping.
  const running = (rentals?.jobs.length ?? 0) > 0;
  useEffect(() => {
    if (!token || !running) return;
    const timer = setInterval(() => {
      refresh().catch((error: unknown) => toast(errorText(error)));
    }, 10_000);
    return () => clearInterval(timer);
  }, [token, running, refresh, toast]);

  const signIn = () =>
    act(async () => {
      const address = await authorize();
      const { nonce, message } = await call<{ nonce: string; message: string }>(
        "/auth/challenge",
        "",
        "POST",
        { address },
      );
      const signature = await signText(address, message);
      const next = await call<{ token: string }>("/auth/session", "", "POST", {
        nonce,
        signature,
        kind: "person",
      });
      const saved = await call<{ policy: Policy | null }>(
        "/policy",
        next.token,
      );
      setPolicy(saved.policy ?? DEFAULTS);
      setRentals(await call<Rentals>("/jobs", next.token));
      const list = await call<{ receipts: Receipt[] }>("/receipts", next.token);
      setReceipts(list.receipts);
      setSession({ token: next.token, address });
      setQuote(undefined);
    });

  const signOut = () =>
    act(async () => {
      await call("/auth/session", token, "DELETE");
      setSession(undefined);
      setQuote(undefined);
      setPolicy(DEFAULTS);
    });

  const getQuotes = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const hours = String(form.get("hours"));
    act(async () => {
      const query = new URLSearchParams({
        gpu: String(form.get("gpu")),
        hours,
        ceiling: String(form.get("ceiling")),
      });
      const result = await call<Quote>(`/quotes?${query}`, token);
      setQuote({ ...result, hours });
    });
  };

  const saveRules = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    act(async () => {
      await call("/policy", token, "PUT", policy);
      await refresh();
      setQuote(undefined);
      toast("Rules saved");
    });
  };

  const rent = (vendor: string) =>
    act(async () => {
      if (!quote) return;
      const body = { gpu: quote.gpu, hours: quote.hours, vendor };
      setRentals(await call<Rentals>("/jobs", token, "POST", body));
      toast("Rental started");
    });

  const change = (path: string) =>
    act(async () => {
      setRentals(await call<Rentals>(path, token, "POST"));
      await refresh();
    });

  const join = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    act(async () => {
      await call("/waitlist", "", "POST", body);
      form.reset();
      toast("You are on the waitlist");
    });
  };

  const verdict = (offer: Offer) => {
    if (offer.refused) {
      return offer.allowed ? "Allowed by your rules" : offer.refused.join(", ");
    }
    if (!quote?.mayBuy) return quote?.reason;
    return offer.withinCeiling ? "Within ceiling" : "Above ceiling";
  };

  const field = (
    name: "budgetUsdg" | "perJobUsdg" | "ceiling",
    label: string,
  ) => (
    <label className={styles.field}>
      <span className="label">{label}</span>
      <input
        className={`${ui.input} ${styles.short}`}
        value={policy[name]}
        onChange={(e) => setPolicy({ ...policy, [name]: e.target.value })}
        required
      />
    </label>
  );

  const choices = (
    name: "vendors" | "gpus",
    label: string,
    options: [string, string][],
  ) => (
    <div className={`${styles.row} ${styles.choices}`}>
      <span className={`label ${styles.group}`}>{label}</span>
      {options.map(([value, text]) => (
        <label key={value} className={styles.check}>
          <input
            type="checkbox"
            checked={policy[name].includes(value)}
            onChange={(e) =>
              setPolicy({
                ...policy,
                [name]: e.target.checked
                  ? [...policy[name], value]
                  : policy[name].filter((v) => v !== value),
              })
            }
          />
          {text}
        </label>
      ))}
    </div>
  );

  return (
    <div className={ui.page}>
      <div className={styles.body}>
        <h1>
          Carat<span style={{ color: "var(--em)" }}>.</span>
        </h1>
        <p>
          Your private compute agent. It checks GPU rental quotes against GRI
          before anything is spent.
        </p>
        {renting === "demo" && (
          <Notice>
            Demo: no GPU is rented and no money moves. Rentals and receipts
            below are simulated.
          </Notice>
        )}

        <h2>Quote</h2>
        <form onSubmit={getQuotes}>
          <fieldset className={styles.picker}>
            <legend className="label">GPU</legend>
            {GPUS.map(([value, text]) => (
              <label key={value} className={styles.card}>
                <input
                  type="radio"
                  name="gpu"
                  value={value}
                  checked={gpu === value}
                  onChange={() => setGpu(value)}
                />
                <GpuChip
                  name={value === "4090" ? value : text}
                  running={gpu === value}
                />
                <strong>{text}</strong>
                <span className="label">{VRAM[value]}</span>
              </label>
            ))}
          </fieldset>
          <div className={styles.row}>
            <label className={styles.field}>
              <span className="label">Hours</span>
              <input
                name="hours"
                type="number"
                min="1"
                max="9999"
                defaultValue="1"
                className={`${ui.input} ${styles.short}`}
                required
              />
            </label>
            <label className={styles.field}>
              <span className="label">Ceiling, x GRI</span>
              <input
                name="ceiling"
                defaultValue="1.2"
                className={`${ui.input} ${styles.short}`}
                required
              />
            </label>
            <button
              type="submit"
              className={`${ui.btn} ${ui.primary}`}
              disabled={busy}
            >
              Get quotes
            </button>
          </div>
        </form>
        {quote && (
          <>
            <DataTable
              caption={`GRI ${usd(quote.gri.microUsd)} USD per GPU-hour, ${quote.gri.status}, hour ${quote.gri.updatedAt}`}
            >
              <thead>
                <tr>
                  <th>Vendor</th>
                  <th>USD per GPU-hour</th>
                  <th>Total USD</th>
                  <th>x GRI</th>
                  <th>Result</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {quote.offers.map((offer) => (
                  <tr key={offer.vendor + offer.microUsdPerHour}>
                    <td>{offer.vendor}</td>
                    <td>{usd(offer.microUsdPerHour)}</td>
                    <td>{usd(offer.totalMicroUsd)}</td>
                    <td>{(Number(offer.ratioBps) / 10_000).toFixed(2)}</td>
                    <td>{verdict(offer)}</td>
                    <td>
                      {renting !== "off" && offer.allowed && (
                        <button
                          type="button"
                          className={`${ui.btn} ${ui.small}`}
                          disabled={busy}
                          onClick={() => rent(offer.vendor)}
                        >
                          Rent
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
            {/* The server judges offers only for a session with saved rules. */}
            {renting !== "off" && !quote.offers.some((o) => o.refused) && (
              <p>
                {token
                  ? "To rent, save your rules below, then get quotes again."
                  : "To rent, sign in and save your rules below, then get quotes again."}
              </p>
            )}
            {quote.unavailable.length > 0 && (
              <p>{quote.unavailable.join(". ")}</p>
            )}
          </>
        )}

        <div className={styles.split}>
          <section className={styles.panel}>
            <h2>Your rules</h2>
            {token ? (
              <>
                <form onSubmit={saveRules}>
                  <div className={styles.row}>
                    {field("budgetUsdg", "Budget, USDG")}
                    {field("perJobUsdg", "Per job, USDG (max 20)")}
                    {field("ceiling", "Ceiling, x GRI")}
                  </div>
                  {choices("vendors", "Vendors", VENDORS)}
                  {choices("gpus", "GPUs", GPUS)}
                  <button
                    type="submit"
                    className={`${ui.btn} ${ui.primary}`}
                    disabled={busy}
                  >
                    Save rules
                  </button>{" "}
                  <button
                    type="button"
                    className={ui.btn}
                    disabled={busy}
                    onClick={signOut}
                  >
                    Sign out
                  </button>
                </form>
              </>
            ) : (
              <>
                <p>
                  Sign in with your wallet to save rules. Signing moves no funds
                  and costs no gas.
                </p>
                <button
                  type="button"
                  className={`${ui.btn} ${ui.primary}`}
                  disabled={busy}
                  onClick={signIn}
                >
                  {account ? "Sign in" : "Connect wallet"}
                </button>
              </>
            )}
          </section>
          <section className={styles.panel}>
            <h2>Waitlist</h2>
            <form className={styles.row} onSubmit={join}>
              <label className={styles.field}>
                <span className="label">Email or @handle</span>
                <input
                  name="contact"
                  className={ui.input}
                  maxLength={120}
                  required
                />
              </label>
              <label className={styles.field}>
                <span className="label">I am</span>
                <select name="kind" className={ui.input}>
                  <option value="person">a person</option>
                  <option value="agent">an agent</option>
                </select>
              </label>
              <button
                type="submit"
                className={`${ui.btn} ${ui.primary}`}
                disabled={busy}
              >
                Join
              </button>
            </form>
          </section>
        </div>

        {token && (
          <>
            <h2>Your rentals</h2>
            <p>
              {rentals?.stopped && "Renting is blocked. "}
              {rentals?.leftMicro
                ? `Left of your budget: ${usd(rentals.leftMicro)} USDG.`
                : "Save your rules first."}
            </p>
            <div className={styles.row}>
              {rentals?.stopped ? (
                <button
                  type="button"
                  className={ui.btn}
                  disabled={busy}
                  onClick={() => change("/jobs/resume")}
                >
                  Allow renting again
                </button>
              ) : (
                <button
                  type="button"
                  className={ui.btn}
                  disabled={busy}
                  onClick={() => change("/jobs/stop-all")}
                >
                  Stop all and block renting
                </button>
              )}
            </div>
            {rentals && rentals.jobs.length > 0 && (
              <DataTable caption="Running">
                <thead>
                  <tr>
                    <th>Rental</th>
                    <th>Time left</th>
                    <th>Cost so far, USDG</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rentals.jobs.map((job) => (
                    <tr key={job.id}>
                      <td>
                        {job.vendor} {job.gpu}
                        {job.status === "unknown" &&
                          " (start unclear, check the vendor)"}
                      </td>
                      <td>{Math.ceil(job.secondsLeft / 60)} min</td>
                      <td>{usd(job.costMicro)}</td>
                      <td>
                        {job.status === "running" && (
                          <button
                            type="button"
                            className={`${ui.btn} ${ui.small}`}
                            disabled={busy}
                            onClick={() => change(`/jobs/${job.id}/stop`)}
                          >
                            Stop
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            )}
            {receipts.length > 0 && (
              <DataTable caption="Receipts">
                <thead>
                  <tr>
                    <th>Rental</th>
                    <th>Started (UTC)</th>
                    <th>Minutes</th>
                    <th>Paid USDG</th>
                    <th>Fee USDG</th>
                    <th>GRI USD/h</th>
                    <th>vs GRI</th>
                    <th>Ended</th>
                  </tr>
                </thead>
                <tbody>
                  {receipts.map((r, i) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: receipts only grow at the end
                    <tr key={i}>
                      <td>
                        {r.vendor} {r.gpu}
                      </td>
                      <td>
                        {new Date(r.startedAt)
                          .toISOString()
                          .slice(0, 16)
                          .replace("T", " ")}
                      </td>
                      <td>{(r.seconds / 60).toFixed(1)}</td>
                      <td>{usd(r.paidMicro)}</td>
                      <td>{usd(r.feeMicro)}</td>
                      <td>{usd(r.griMicro)}</td>
                      <td>{(Number(r.vsGriBps) / 100).toFixed(1)}%</td>
                      <td>{r.stopReason}</td>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            )}
          </>
        )}

        <p className={styles.note}>
          Your rules are visible only to you. Carat does not hold funds. Texel
          is a vendor here and also one of the price sources of the RTX 4090
          index.
        </p>
      </div>
    </div>
  );
}
