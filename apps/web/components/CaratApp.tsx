"use client";

import Image from "next/image";
import Link from "next/link";
import {
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { formatUnits, parseUnits } from "viem";
import {
  authorize,
  errorText,
  explorerTx,
  isRejection,
  signText,
  signTyped,
  UserError,
  useAccount,
  type WalletChain,
} from "../lib/wallet";
import { AgentSession } from "./AgentSession";
import { useAppState } from "./AppState";
import dialogStyles from "./AppState.module.css";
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
  maxMinutes?: number;
};
type Quote = {
  ceiling: string;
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
    maxSeconds: number;
    paidMicro: string;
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
  // Null until the fee transfer has succeeded on chain.
  feeTx: string | null;
  griMicro: string;
  vsGriBps: string;
  stopReason: string;
  // What the vendor billed; null until it says.
  vendorSeconds: number | null;
  vendorMicro: string | null;
  // Paid but not used, held by the vendor; null until it has billed.
  creditMicro: string | null;
};
// The two things a real rental asks the wallet to sign, built by the server.
type Order = {
  id: string;
  payment: object;
  fee: object;
  priceMicro: string;
  feeMicro: string;
};
type Ssh = { user: string; host: string; port: number };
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

// Zero for anything that is not a plain amount, which the server refuses too.
const toMicro = (text: string) =>
  /^\d{1,9}(\.\d{1,6})?$/.test(text) ? parseUnits(text, 6) : 0n;

// The same limits the service enforces, said before Save is pressed. 20 USDG is the beta limit.
function rulesProblem({ budgetUsdg, perJobUsdg }: Policy): string | null {
  const budget = toMicro(budgetUsdg);
  const perJob = toMicro(perJobUsdg);
  if (budget === 0n) return "Budget must be an amount above 0, such as 100.";
  if (perJob === 0n) return "Per job must be an amount above 0, such as 20.";
  if (perJob > 20_000_000n)
    return "Per job cannot be larger than 20 USDG during the beta.";
  if (perJob > budget) return "Per job cannot be larger than Budget.";
  return null;
}

// The token mark, as on the market ticket. The text beside it names the token.
const coin = (
  <Image
    className={styles.coin}
    src="/usdg.png"
    alt=""
    aria-hidden="true"
    width={18}
    height={18}
  />
);

const usd = (micro: string) => Number(formatUnits(BigInt(micro), 6)).toFixed(3);

// The session outlives a reload, so a wallet that has paid once is not asked to sign again.
const SESSION_KEY = "carat-session";
class SessionEnded extends UserError {}

// Cents, cut off rather than rounded: what is left of a budget is never overstated.
const cents = (micro: string) =>
  Number(formatUnits(BigInt(micro) / 10_000n, 2)).toFixed(2);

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
  // The service writes its errors for users, so they are shown as they are.
  if (response.status === 401 && token) throw new SessionEnded(data.error);
  if (!response.ok) throw new UserError(data.error);
  return data as T;
}

export function CaratApp({ chain }: { chain: WalletChain }) {
  const account = useAccount();
  const { toast } = useAppState();
  const [session, setSession] = useState<{ token: string; address: string }>();
  // A session belongs to one wallet account; after a switch the new one signs in for itself.
  const token = session && session.address === account ? session.token : "";

  const [renting, setRenting] = useState("off");
  const [texelPaused, setTexelPaused] = useState(false);
  const [sessions, setSessions] = useState(false);
  const [quote, setQuote] = useState<Quote>();
  const [gpu, setGpu] = useState("h100");
  const [policy, setPolicy] = useState(DEFAULTS);
  const [rentals, setRentals] = useState<Rentals>();
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [busy, setBusy] = useState(false);
  // What a real rental is waiting for, shown until it starts or fails.
  const [waiting, setWaiting] = useState("");
  // A real rental waiting for the user's yes.
  const [order, setOrder] = useState<
    Order & { vendor: string; gpu: string; hours: string }
  >();
  const confirm = useRef<HTMLDialogElement>(null);
  const mascot = useRef<HTMLVideoElement>(null);
  // Started here, not with autoPlay, so it stays a still picture for reduced motion.
  useEffect(() => {
    const video = mascot.current;
    if (!video || window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;
    // The server-rendered tag lacks "muted", and browsers only start muted video by themselves.
    video.muted = true;
    video.play().catch((error: unknown) => {
      console.warn("carat video did not start, the still stays", error);
    });
  }, []);
  useEffect(() => {
    const dialog = confirm.current;
    if (!dialog) return;
    if (order && !dialog.open) dialog.showModal();
    if (!order && dialog.open) dialog.close();
  }, [order]);
  const [publishTx, setPublishTx] = useState(false);
  const [sshKey, setSshKey] = useState("");
  const [access, setAccess] = useState<Record<number, string>>({});
  const live = renting === "live";
  const problem = rulesProblem(policy);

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
    call<{ renting: string; texelPaused?: boolean; sessions?: boolean }>(
      "/config",
      "",
    ).then(
      (config) => {
        setRenting(config.renting);
        setTexelPaused(config.texelPaused ?? false);
        setSessions(config.sessions ?? false);
      },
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

  // Every refresh of the rentals asks again for a machine that is not reachable yet.
  useEffect(() => {
    if (!live || !token) return;
    for (const job of rentals?.jobs ?? []) {
      if (job.status !== "running" || access[job.id]) continue;
      call<{ ssh: Ssh | null }>(`/jobs/${job.id}/ssh`, token).then(
        ({ ssh }) => {
          if (ssh)
            setAccess((shown) => ({
              ...shown,
              [job.id]: `ssh -p ${ssh.port} ${ssh.user}@${ssh.host}`,
            }));
        },
        (error: unknown) =>
          console.warn(`carat: no SSH details yet for job ${job.id}`, error),
      );
    }
  }, [live, token, rentals, access]);

  const load = useCallback(async (current: string) => {
    const saved = await call<{ policy: Policy | null; publishTx?: boolean }>(
      "/policy",
      current,
    );
    setPolicy(saved.policy ?? DEFAULTS);
    setPublishTx(saved.publishTx ?? false);
    setRentals(await call<Rentals>("/jobs", current));
    const list = await call<{ receipts: Receipt[] }>("/receipts", current);
    setReceipts(list.receipts);
  }, []);

  const remember = useCallback(
    (next: { token: string; address: string } | undefined) => {
      if (next) localStorage.setItem(SESSION_KEY, JSON.stringify(next));
      else localStorage.removeItem(SESSION_KEY);
      setSession(next);
    },
    [],
  );

  useEffect(() => {
    const kept = localStorage.getItem(SESSION_KEY);
    if (!kept) return;
    try {
      setSession(JSON.parse(kept));
    } catch (error) {
      console.warn("carat session in this browser is unreadable", error);
      localStorage.removeItem(SESSION_KEY);
    }
  }, []);

  useEffect(() => {
    if (!token) return;
    load(token).catch((error: unknown) => {
      if (error instanceof SessionEnded) remember(undefined);
      else toast(errorText(error));
    });
  }, [token, load, remember, toast]);

  const connect = () =>
    act(async () => {
      await authorize();
      setQuote(undefined);
    });

  // Only for a rental made in another browser: paying already signs this one in.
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
      remember({ token: next.token, address });
      setQuote(undefined);
    });

  const signOut = () =>
    act(async () => {
      await call("/auth/session", token, "DELETE");
      remember(undefined);
      setQuote(undefined);
      setPolicy(DEFAULTS);
    });

  const getQuotes = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const hours = String(form.get("hours"));
    act(async () => {
      const ceiling = String(form.get("ceiling"));
      const query = new URLSearchParams({
        gpu: String(form.get("gpu")),
        hours,
        ceiling,
      });
      // Lets the server say what this wallet's rules allow before it has signed in.
      if (live && !token && account) query.set("address", account);
      const result = await call<Quote>(`/quotes?${query}`, token);
      setQuote({ ...result, hours, ceiling });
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

  const choosePublishTx = (publish: boolean) =>
    act(async () => {
      await call("/publish-tx", token, "PUT", { publish });
      setPublishTx(publish);
    });

  const rent = (vendor: string) =>
    act(async () => {
      if (!quote) return;
      const { gpu: wanted, hours } = quote;
      if (live) {
        const asked = await call<Order>("/jobs/prepare", token, "POST", {
          gpu: wanted,
          hours,
          vendor,
          sshKey,
          address: account,
          ceiling: quote.ceiling,
        });
        setOrder({ ...asked, vendor, gpu: wanted, hours });
        return;
      }
      const body = { gpu: wanted, hours, vendor };
      setRentals(await call<Rentals>("/jobs", token, "POST", body));
      toast("Rental started");
    });

  const pay = () => {
    if (!order || !account) return;
    // Closed first: a toast cannot show above a modal dialog.
    setOrder(undefined);
    act(async () => {
      const address = account;
      try {
        setWaiting("Waiting for your two signatures, within 90 seconds");
        const paymentSignature = await signTyped(chain, address, order.payment);
        const feeSignature = await signTyped(chain, address, order.fee);
        const body = { id: order.id, paymentSignature, feeSignature };
        setWaiting("Waiting for the vendor to start the machine");
        const started = await call<Rentals & { token?: string }>(
          "/jobs",
          token,
          "POST",
          body,
        );
        setRentals(started);
        toast("Rental started");
        if (started.token) remember({ token: started.token, address });
      } finally {
        setWaiting("");
      }
    });
  };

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

  // Why an offer the rules allow still cannot be rented.
  const blocked = (offer: Offer) => {
    if (texelPaused && offer.vendor === "texel")
      return "Texel payments are paused";
    if (offer.maxMinutes !== undefined)
      return `Cannot rent: available for ${offer.maxMinutes} min at most`;
    if (renting !== "off" && offer.allowed && live && !sshKey.trim())
      return "To rent, paste your SSH key above";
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
    label: ReactNode,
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
        <div className={styles.hero}>
          <div>
            <h1>
              Carat<span style={{ color: "var(--em)" }}>.</span>
            </h1>
            <p>
              Your private compute agent. It checks GPU rental quotes against
              GRI before anything is spent.
            </p>
            <p>
              <Link href="/carat/docs">Docs: let your AI agent rent</Link>
            </p>
          </div>
          {/* Decoration only: it has no sound and says nothing the text does not. */}
          <video
            ref={mascot}
            className={styles.mascot}
            src="/agent-loop.mp4"
            poster="/agent-loop.jpg"
            width={1280}
            height={720}
            loop
            muted
            playsInline
            tabIndex={-1}
            aria-hidden="true"
          />
        </div>
        {renting === "demo" && (
          <Notice>
            Demo: no GPU is rented and no money moves. Rentals and receipts
            below are simulated.
          </Notice>
        )}
        {live && (
          <section className={`${styles.panel} ${styles.how}`}>
            <h2>How renting works</h2>
            <ol>
              <li>
                Connect your wallet. There is no separate sign-in: your first
                signature is the payment. Looking at prices needs nothing.
              </li>
              <li>
                Get quotes, paste your public SSH key, then press Rent on a
                vendor.
              </li>
              <li>
                Check the total, then sign twice in your wallet: once for the
                rental and once for the 2% Carat fee. You need USDG, not ETH.
                The fee is on the amount you buy, not on the time you use.
              </li>
              <li>
                The paid time counts from when the machine is ready: a few
                seconds at Texel, often several minutes at TensorGrid. The SSH
                command appears under your rentals once it is ready.
              </li>
              <li>
                It stops by itself when the time is up. Stop ends it sooner, but
                no USDG returns to your wallet: unused time becomes credit at
                that vendor.
              </li>
            </ol>
            <p>
              To take credit back, use Billing on the vendor's site, signed in
              with the same wallet:{" "}
              <a
                href="https://texel.run/billing"
                target="_blank"
                rel="noopener noreferrer"
              >
                Texel Billing ↗
              </a>{" "}
              or{" "}
              <a
                href="https://tensorgrid.run"
                target="_blank"
                rel="noopener noreferrer"
              >
                TensorGrid ↗
              </a>
              . Texel refunds from 1 USDG. TensorGrid reviews a withdrawal,
              usually within 24 hours. The Carat fee is not returned. TensorGrid
              rents at most 2 hours.
            </p>
          </section>
        )}

        <h2>Quote</h2>
        {/* leftMicro is only set for an account with saved rules. */}
        {renting === "demo" && !(token && rentals?.leftMicro) && (
          <Notice>
            To rent: {token ? "" : "1. sign in, 2. "}
            <a href="#rules">save your rules</a>
            {token ? ", then" : ", 3."} get quotes. Looking at prices needs
            neither.
          </Notice>
        )}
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
                // Follows the saved rules; the key resets the field when they change.
                key={policy.ceiling}
                name="ceiling"
                defaultValue={policy.ceiling}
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
          {waiting && (
            <p className={ui.loading} role="status">
              {waiting}
            </p>
          )}
        </form>
        {live && (
          <label className={`${styles.field} ${styles.sshKey}`}>
            <span className="label">Your public SSH key (the .pub file)</span>
            <input
              className={ui.input}
              value={sshKey}
              onChange={(e) => setSshKey(e.target.value)}
              placeholder="ssh-ed25519 AAAA..."
              maxLength={800}
            />
          </label>
        )}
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
                  <tr key={`${quote.gpu}-${offer.vendor}`}>
                    <td>{offer.vendor}</td>
                    <td>{usd(offer.microUsdPerHour)}</td>
                    <td>{usd(offer.totalMicroUsd)}</td>
                    <td>{(Number(offer.ratioBps) / 10_000).toFixed(2)}</td>
                    <td>{blocked(offer) ?? verdict(offer)}</td>
                    <td>
                      {renting !== "off" && offer.allowed && (
                        <button
                          type="button"
                          className={`${ui.btn} ${ui.small}`}
                          disabled={busy || blocked(offer) !== undefined}
                          onClick={() => rent(offer.vendor)}
                        >
                          Rent
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {/* A vendor with nothing to offer still gets a row, so its absence is explained. */}
                {quote.unavailable.map((entry) => {
                  const [vendor, why] = entry.split(": ");
                  return (
                    <tr key={`${quote.gpu}-${vendor}`}>
                      <td>{vendor}</td>
                      <td>-</td>
                      <td>-</td>
                      <td>-</td>
                      <td>
                        {why === "no comparable offer"
                          ? "Cannot rent: no machine live for this GPU now"
                          : "Cannot rent: its prices could not be read"}
                      </td>
                      <td />
                    </tr>
                  );
                })}
              </tbody>
            </DataTable>
            {/* The server judges offers only for a session with saved rules. */}
            {renting !== "off" && !quote.offers.some((o) => o.refused) && (
              <p>
                {live
                  ? "To rent, connect your wallet, then get quotes again."
                  : token
                    ? "To rent, save your rules below, then get quotes again."
                    : "To rent, sign in and save your rules below, then get quotes again."}
              </p>
            )}
          </>
        )}

        <div className={styles.split}>
          <section className={styles.panel}>
            <h2 id="rules" className={styles.anchor}>
              Your rules
            </h2>
            {token ? (
              <>
                <form onSubmit={saveRules}>
                  <div className={styles.row}>
                    {field("budgetUsdg", <>Budget, {coin} USDG</>)}
                    {field("perJobUsdg", <>Per job, {coin} USDG (max 20)</>)}
                    {field("ceiling", "Ceiling, x GRI")}
                  </div>
                  {choices("vendors", "Vendors", VENDORS)}
                  {choices("gpus", "GPUs", GPUS)}
                  {problem && (
                    <div role="alert">
                      <Notice>{problem}</Notice>
                    </div>
                  )}
                  <button
                    type="submit"
                    className={`${ui.btn} ${ui.primary}`}
                    disabled={busy || problem !== null}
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
            ) : live && account ? (
              <>
                <p>
                  You sign only when you pay. Limits until then: 100 USDG
                  budget, 20 USDG per job, and the ceiling you enter above. You
                  can change them after your first rental.
                </p>
                <button
                  type="button"
                  className={`${ui.btn} ${ui.small}`}
                  disabled={busy}
                  onClick={signIn}
                >
                  Recover a rental from another browser
                </button>
              </>
            ) : (
              <>
                <p>
                  {live
                    ? "Connect your wallet to rent. You sign only when you pay."
                    : "Sign in with your wallet to save rules. Signing moves no funds and costs no gas."}
                </p>
                <button
                  type="button"
                  className={`${ui.btn} ${ui.primary}`}
                  disabled={busy}
                  onClick={live ? connect : signIn}
                >
                  {account ? "Sign in" : "Connect wallet"}
                </button>
              </>
            )}
          </section>
          {sessions && (
            <AgentSession
              chain={chain}
              token={token}
              signIn={signIn}
              signingIn={busy}
            />
          )}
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
              {rentals?.leftMicro ? (
                <>
                  Left of your budget: {coin} {cents(rentals.leftMicro)} USDG.
                </>
              ) : (
                "Save your rules first."
              )}
            </p>
            <p>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={publishTx}
                  disabled={busy}
                  onChange={(e) => choosePublishTx(e.target.checked)}
                />
                Show my fee transaction on the public fill records, hosted agent
                included. The transaction shows the paying account.
              </label>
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
                    <th>{live ? "Time bought" : "Time left"}</th>
                    <th>
                      {live ? "Paid, " : "Cost so far, "}
                      {coin} USDG
                    </th>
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
                      <td>
                        {live
                          ? `${job.maxSeconds / 60} min from ready`
                          : `${Math.ceil(job.secondsLeft / 60)} min`}
                      </td>
                      <td>{usd(live ? job.paidMicro : job.costMicro)}</td>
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
                        {live && job.status === "running" && (
                          <>
                            {" "}
                            {access[job.id] ? (
                              <code>{access[job.id]}</code>
                            ) : (
                              <span className={ui.loading} role="status">
                                Starting the machine
                              </span>
                            )}
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            )}
            {live && rentals && rentals.jobs.length > 0 && (
              <p>
                Connect from your own terminal. If your SSH key is not the
                default one, add <code>-i path/to/your/key</code> after{" "}
                <code>ssh</code>. Stop does not return USDG to your wallet.
              </p>
            )}
            {receipts.length > 0 && (
              <DataTable caption="Receipts">
                <thead>
                  <tr>
                    <th>Rental</th>
                    <th>Started (UTC)</th>
                    <th>Minutes</th>
                    <th>Paid {coin} USDG</th>
                    <th>Fee {coin} USDG</th>
                    <th>GRI USD/h</th>
                    <th>vs GRI</th>
                    <th>Ended</th>
                    <th>Vendor billed</th>
                    <th>Vendor credit {coin} USDG</th>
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
                      <td>
                        {usd(r.feeMicro)}
                        {r.feeTx && (
                          <>
                            {" "}
                            <a href={explorerTx(chain, r.feeTx)}>tx</a>
                          </>
                        )}
                      </td>
                      <td>{usd(r.griMicro)}</td>
                      <td>{(Number(r.vsGriBps) / 100).toFixed(1)}%</td>
                      <td>{r.stopReason}</td>
                      <td>
                        {r.vendorSeconds === null || r.vendorMicro === null
                          ? "not reported"
                          : `${(r.vendorSeconds / 60).toFixed(1)} min, ${usd(r.vendorMicro)} USDG`}
                      </td>
                      <td>
                        {r.creditMicro ? usd(r.creditMicro) : "not reported"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            )}
          </>
        )}

        <dialog
          ref={confirm}
          className={dialogStyles.dialog}
          aria-labelledby="confirm-rental"
          onClose={() => setOrder(undefined)}
        >
          {order && (
            <>
              <h3 id="confirm-rental">Confirm rental</h3>
              <dl className={styles.summary}>
                <dt>GPU</dt>
                <dd>{GPUS.find(([value]) => value === order.gpu)?.[1]}</dd>
                <dt>Hours</dt>
                <dd>{order.hours}</dd>
                <dt>
                  {VENDORS.find(([value]) => value === order.vendor)?.[1]}
                </dt>
                <dd>
                  {coin} {usd(order.priceMicro)} USDG
                </dd>
                <dt>Carat fee 2%</dt>
                <dd>
                  {coin} {usd(order.feeMicro)} USDG
                </dd>
                <dt>Total</dt>
                <dd>
                  <strong>
                    {coin}{" "}
                    {usd(
                      String(BigInt(order.priceMicro) + BigInt(order.feeMicro)),
                    )}{" "}
                    USDG
                  </strong>
                </dd>
              </dl>
              <p>
                This is real money. Your wallet asks you to sign twice: the
                rental, then the fee. The price holds for 100 seconds. The fee
                is on the whole amount, even if you stop early.
              </p>
              <button
                type="button"
                className={`${ui.btn} ${ui.primary}`}
                disabled={busy}
                onClick={pay}
              >
                Confirm and pay
              </button>{" "}
              <button
                type="button"
                className={ui.btn}
                onClick={() => setOrder(undefined)}
              >
                Cancel
              </button>
            </>
          )}
        </dialog>

        <p className={styles.note}>
          Your rentals and receipts are visible only to you. Carat does not hold
          funds. Texel is a vendor here and also one of the price sources of the
          RTX 4090 index.
        </p>
      </div>
    </div>
  );
}
