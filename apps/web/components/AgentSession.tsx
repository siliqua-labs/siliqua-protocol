"use client";

import { type FormEvent, useState } from "react";
import {
  type Address,
  concatHex,
  decodeFunctionData,
  encodeFunctionData,
  formatEther,
  formatUnits,
  type Hex,
  isAddress,
  parseAbi,
  parseEther,
  parseUnits,
} from "viem";
import {
  entryPoint07Address,
  getUserOperationHash,
} from "viem/account-abstraction";
import {
  connectWallet,
  errorText,
  isRejection,
  signTyped,
  UserError,
  type WalletChain,
  walletClients,
} from "../lib/wallet";
import { useAppState } from "./AppState";
import styles from "./CaratApp.module.css";
import { CopyButton } from "./CopyButton";
import { HostedAgent } from "./HostedAgent";
import ui from "./ui.module.css";

// The token Carat pays with, the same as PAYMENT.asset in carat/texel.ts.
const USDG = "0x5fc5360d0400a0fd4f2af552add042d716f1d168";
const SESSION_MODULE = "0x00000000000099de0bf6fa90deb851e2a2df7d83";
const ACCOUNT = parseAbi([
  "function execute(address target, uint256 value, bytes data)",
  "function executeBatch((address target, uint256 value, bytes data)[] calls)",
  "function uninstallValidation(bytes24 validationFunction, bytes uninstallData, bytes[] hookUninstallData)",
  "function incrementNonce(uint192 key)",
]);
const TOKEN = parseAbi([
  "function decimals() view returns (uint8)",
  "function balanceOf(address owner) view returns (uint256)",
  "function transfer(address to, uint256 value) returns (bool)",
]);

type Balances = {
  owner: Address;
  account: Address;
  usdg: bigint;
  eth: bigint;
  decimals: number;
};
type Prepared = { type: string; data: Record<string, string | undefined> };

async function ask<T>(path: string, body?: object): Promise<T> {
  const response = await fetch(`/carat-api/session/${path}`, {
    method: body ? "POST" : "GET",
    headers: body && { "content-type": "application/json" },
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

// Gas comes out of the account, so a server may not name a fee that drains it.
const MOST_GAS_WEI = 500_000_000_000_000n;

// The most the account can be charged for an operation; it must hold this before anything runs.
function gasCost({ data }: Prepared): bigint {
  const big = (name: string) => BigInt(data[name] ?? 0);
  return (
    (big("callGasLimit") +
      big("verificationGasLimit") +
      big("preVerificationGas")) *
    big("maxFeePerGas")
  );
}

const executeData = (target: Address, value: bigint, data: Hex) =>
  encodeFunctionData({
    abi: ACCOUNT,
    functionName: "execute",
    args: [target, value, data],
  });

// A revocation may only remove session keys and burn their nonces: nothing that moves money.
function onlyRevokes(callData: Hex, account: Address): boolean {
  const call = (target: string, value: bigint, data: Hex): boolean => {
    const inner = decodeFunctionData({ abi: ACCOUNT, data });
    if (value !== 0n) return false;
    if (inner.functionName === "incrementNonce")
      return target.toLowerCase() === entryPoint07Address.toLowerCase();
    return (
      inner.functionName === "uninstallValidation" &&
      target.toLowerCase() === account.toLowerCase() &&
      inner.args[0].toLowerCase().startsWith(SESSION_MODULE)
    );
  };
  const outer = decodeFunctionData({ abi: ACCOUNT, data: callData });
  if (outer.functionName === "executeBatch")
    return outer.args[0].every((c) => call(c.target, c.value, c.data));
  if (outer.functionName === "execute") return call(...outer.args);
  // One removal is sent to the account itself, without execute around it.
  return call(account, 0n, callData);
}

// The wallet shows only a hash, so the hash is computed here from an operation that was checked
// here. The server's word is not taken.
function operationHash(
  prepared: Prepared,
  account: Address,
  callData: Hex,
  chainId: number,
): Hex {
  const d = prepared.data;
  const big = (name: string) => BigInt(d[name] ?? 0);
  if (
    d.sender?.toLowerCase() !== account.toLowerCase() ||
    d.callData?.toLowerCase() !== concatHex([callData]).toLowerCase() ||
    d.paymaster !== undefined ||
    gasCost(prepared) > MOST_GAS_WEI
  )
    throw new UserError("The operation did not match. Nothing was signed.");
  return getUserOperationHash({
    chainId,
    entryPointAddress: entryPoint07Address,
    entryPointVersion: "0.7",
    userOperation: {
      sender: account,
      nonce: big("nonce"),
      factory: d.factory as Address | undefined,
      factoryData: d.factoryData as Hex | undefined,
      callData,
      callGasLimit: big("callGasLimit"),
      verificationGasLimit: big("verificationGasLimit"),
      preVerificationGas: big("preVerificationGas"),
      maxFeePerGas: big("maxFeePerGas"),
      maxPriorityFeePerGas: big("maxPriorityFeePerGas"),
      signature: "0x",
    },
  });
}

// A smart account owned by the user's wallet. A session key, held by the agent, may move USDG from
// it up to a total and until a date, both enforced on chain.
export function AgentSession({
  chain,
  token,
  signIn,
  signingIn,
}: {
  chain: WalletChain;
  // The signed-in Carat session, empty when signed out.
  token: string;
  signIn: () => void;
  signingIn: boolean;
}) {
  const { toast } = useAppState();
  const [busy, setBusy] = useState(false);
  const [balances, setBalances] = useState<Balances>();
  const [code, setCode] = useState("");
  const [done, setDone] = useState("");
  const [revoked, setRevoked] = useState(false);
  const [hostedAddress, setHostedAddress] = useState("");

  async function read(): Promise<Balances> {
    const owner = await connectWallet(chain);
    const { publicClient } = await walletClients(chain);
    const { account } = await ask<{ account: Address }>("account", { owner });
    const token = { address: USDG, abi: TOKEN } as const;
    const [usdg, eth, decimals] = await Promise.all([
      publicClient.readContract({
        ...token,
        functionName: "balanceOf",
        args: [account],
      }),
      publicClient.getBalance({ address: account }),
      publicClient.readContract({ ...token, functionName: "decimals" }),
    ]);
    const next = { owner, account, usdg, eth, decimals };
    setBalances(next);
    return next;
  }

  async function act(run: () => Promise<void>) {
    setBusy(true);
    setDone("");
    setRevoked(false);
    try {
      await run();
    } catch (error) {
      if (!isRejection(error)) toast(errorText(error));
    }
    setBusy(false);
  }

  const field = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    return (name: string) => String(form.get(name) ?? "").trim();
  };

  function deposit(event: FormEvent<HTMLFormElement>) {
    const value = field(event);
    act(async () => {
      const { owner, account, decimals } = await read();
      const {
        publicClient,
        walletClient,
        chain: on,
      } = await walletClients(chain);
      const usdg = parseUnits(value("usdg") || "0", decimals);
      const eth = parseEther(value("eth") || "0");
      if (usdg === 0n && eth === 0n)
        throw new UserError("Enter an amount to send.");
      const hashes: Hex[] = [];
      if (usdg > 0n)
        hashes.push(
          await walletClient.writeContract({
            account: owner,
            chain: on,
            address: USDG,
            abi: TOKEN,
            functionName: "transfer",
            args: [account, usdg],
          }),
        );
      if (eth > 0n)
        hashes.push(
          await walletClient.sendTransaction({
            account: owner,
            chain: on,
            to: account,
            value: eth,
          }),
        );
      for (const hash of hashes)
        await publicClient.waitForTransactionReceipt({ hash });
      await read();
      setDone("Sent to your smart account.");
    });
  }

  function grant(event: FormEvent<HTMLFormElement>) {
    const value = field(event);
    act(async () => {
      const agent = value("agent");
      if (!isAddress(agent))
        throw new UserError("That is not a wallet address.");
      const { owner, account } = await read();
      const made = await ask<{ sessionId: Hex; request: object }>("grant", {
        owner,
        agent,
        limitUsdg: value("limit"),
        days: Number(value("days")),
      });
      const authorization = await signTyped(chain, owner, made.request);
      setCode(
        btoa(
          JSON.stringify({
            owner,
            account,
            sessionId: made.sessionId,
            authorization,
          }),
        )
          .replaceAll("+", "-")
          .replaceAll("/", "_")
          .replaceAll("=", ""),
      );
    });
  }

  async function send(
    prepared: Prepared,
    { owner, account }: Balances,
    callData: Hex,
  ) {
    const { walletClient } = await walletClients(chain);
    const signature = await walletClient.signMessage({
      account: owner,
      message: {
        raw: operationHash(prepared, account, callData, chain.chainId),
      },
    });
    const { id } = await ask<{ id: string }>("submit", {
      prepared,
      signature,
    });
    for (let tries = 0; tries < 45; tries++) {
      await new Promise((wait) => setTimeout(wait, 2000));
      const { state } = await ask<{ state: string }>(`status?id=${id}`);
      if (state === "failed") throw new UserError("It failed on chain.");
      if (state === "done") return;
    }
    throw new UserError("No result yet. Check the balance again shortly.");
  }

  function withdraw() {
    act(async () => {
      const current = await read();
      if (current.usdg === 0n)
        throw new UserError("The smart account holds no USDG.");
      const prepared = await ask<Prepared>("prepare", {
        owner: current.owner,
        to: current.owner,
        amountMicro: String(current.usdg),
      });
      const transfer = encodeFunctionData({
        abi: TOKEN,
        functionName: "transfer",
        args: [current.owner, current.usdg],
      });
      await send(prepared, current, executeData(USDG, 0n, transfer));
      await read();
      setDone("USDG is back in your wallet.");
    });
  }

  function withdrawEth() {
    act(async () => {
      const current = await read();
      const ask1 = (wei: bigint) =>
        ask<Prepared>("prepare", {
          owner: current.owner,
          to: current.owner,
          amountWei: String(wei),
        });
      // The withdrawal pays its own gas from the same ETH, so that much stays behind. One wei is
      // asked for first, only to learn the price; a fifth more covers a price that moves.
      const reserve =
        current.eth > 0n ? (gasCost(await ask1(1n)) * 12n) / 10n : 0n;
      const amount = current.eth - reserve;
      if (amount <= 0n)
        throw new UserError(
          "There is not enough ETH to pay for its own withdrawal.",
        );
      const prepared = await ask1(amount);
      if (amount + gasCost(prepared) > current.eth)
        throw new UserError("The gas price moved. Try again.");
      await send(prepared, current, executeData(current.owner, amount, "0x"));
      await read();
      setDone(`${formatEther(amount)} ETH is back in your wallet.`);
    });
  }

  function revoke() {
    act(async () => {
      const current = await read();
      const prepared = await ask<Prepared>("revoke", { owner: current.owner });
      const callData = prepared.data.callData as Hex;
      if (!onlyRevokes(callData, current.account))
        throw new UserError("The operation did not match. Nothing was signed.");
      await send(prepared, current, callData);
      await read();
      setCode("");
      setRevoked(true);
    });
  }

  const command = `npx -y siliqua-carat session ${code}`;
  const input = (label: string, name: string, initial: string) => (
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
    <section className={styles.panel}>
      <h2 id="agent-session" className={styles.anchor}>
        Agent session
      </h2>
      <div className={styles.steps}>
        <p>
          Give an AI agent a limited budget for GPUs. It takes USDG from a smart
          account that only your wallet owns, up to a total and until a date,
          both enforced on chain. It can send that USDG to any address, so set
          only what you are willing to let it spend.
        </p>
        <p>
          <strong>Hosted agent</strong> (Carat runs the wallet, no computer
          needed): do steps 1 to 5. <strong>Your own computer</strong>: do steps
          1, 2 and 4, and paste your agent's wallet address in step 4.
        </p>

        <div className={styles.step}>
          <p className="label">1 · Your smart account</p>
          {balances && (
            <>
              <p className={styles.address}>
                <code>{balances.account}</code>
              </p>
              <p>
                {formatUnits(balances.usdg, balances.decimals)} USDG and{" "}
                {formatEther(balances.eth)} ETH for gas
              </p>
            </>
          )}
          <button
            type="button"
            className={ui.btn}
            disabled={busy}
            onClick={() => act(async () => void (await read()))}
          >
            {balances ? "Refresh balances" : "Show my smart account"}
          </button>
        </div>

        <form className={styles.step} onSubmit={deposit}>
          <p className="label">2 · Money</p>
          <div className={styles.pair}>
            {input("USDG to add", "usdg", "5")}
            {input("ETH to add, for gas", "eth", "0.0002")}
          </div>
          <div className={styles.actions}>
            <button type="submit" className={ui.btn} disabled={busy}>
              Add money
            </button>
            <button
              type="button"
              className={ui.btn}
              disabled={busy}
              onClick={withdraw}
            >
              Withdraw all USDG
            </button>
            <button
              type="button"
              className={ui.btn}
              disabled={busy}
              onClick={withdrawEth}
            >
              Withdraw ETH
            </button>
          </div>
          <p>
            Withdraw ETH leaves a little behind: the withdrawal pays its own
            gas.
          </p>
          {done && <p role="status">{done}</p>}
        </form>

        <HostedAgent
          token={token}
          code={code}
          onAddress={setHostedAddress}
          signIn={signIn}
          signingIn={signingIn}
        >
          <form className={styles.step} onSubmit={grant}>
            <p className="label">4 · Session</p>
            <p>
              How much the agent may take and until when. The chain enforces
              both, so nothing else can go past them.
            </p>
            <div className={styles.pair}>
              <label className={`${styles.field} ${styles.wide}`}>
                <span className="label">Agent wallet address</span>
                <input
                  key={hostedAddress}
                  name="agent"
                  className={ui.input}
                  defaultValue={hostedAddress}
                  maxLength={42}
                  required
                />
              </label>
              {input("Total limit, USDG", "limit", "5")}
              {input("Valid for, days", "days", "7")}
            </div>
            <div className={styles.actions}>
              <button
                type="submit"
                className={`${ui.btn} ${ui.primary}`}
                disabled={busy}
              >
                Create session
              </button>
              <button
                type="button"
                className={ui.btn}
                disabled={busy}
                onClick={revoke}
              >
                Revoke all sessions
              </button>
            </div>
            {revoked && <p role="status">All sessions are revoked.</p>}
            {code && (
              <div role="status" className={styles.pair}>
                <div className={styles.wide}>
                  <p>Run this on the computer of your agent:</p>
                  <p className={styles.address}>
                    <code>{command}</code>
                  </p>
                  <CopyButton text={command} />
                </div>
              </div>
            )}
            <p>
              To stop a session: wait for its date, withdraw the USDG so there
              is nothing to take, or revoke all sessions, which ends every one
              of this account at once and costs a little gas.
            </p>
          </form>
        </HostedAgent>
      </div>
    </section>
  );
}
