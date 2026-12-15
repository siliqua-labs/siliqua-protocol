"use client";

import { type FormEvent, useState } from "react";
import {
  type Address,
  concatHex,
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
import ui from "./ui.module.css";

// The token Carat pays with, the same as PAYMENT.asset in carat/texel.ts.
const USDG = "0x5fc5360d0400a0fd4f2af552add042d716f1d168";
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
  const data = await response.json();
  if (!response.ok) throw new UserError(data.error);
  return data as T;
}

// The wallet shows only a hash when it withdraws, so the hash is computed here and the operation
// must be exactly one transfer of USDG back to the owner. The server's word is not taken.
function withdrawalHash(
  prepared: Prepared,
  { account, owner, usdg }: Balances,
  chainId: number,
): Hex {
  const transfer = encodeFunctionData({
    abi: TOKEN,
    functionName: "transfer",
    args: [owner, usdg],
  });
  const callData = encodeFunctionData({
    abi: parseAbi([
      "function execute(address target, uint256 value, bytes data)",
    ]),
    functionName: "execute",
    args: [USDG, 0n, transfer],
  });
  const d = prepared.data;
  const big = (name: string) => BigInt(d[name] ?? 0);
  if (
    d.sender?.toLowerCase() !== account.toLowerCase() ||
    d.callData?.toLowerCase() !== concatHex([callData]).toLowerCase() ||
    d.paymaster !== undefined
  )
    throw new UserError("The withdrawal did not match. Nothing was signed.");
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
export function AgentSession({ chain }: { chain: WalletChain }) {
  const { toast } = useAppState();
  const [busy, setBusy] = useState(false);
  const [balances, setBalances] = useState<Balances>();
  const [code, setCode] = useState("");
  const [done, setDone] = useState("");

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

  function withdraw() {
    act(async () => {
      const current = await read();
      if (current.usdg === 0n)
        throw new UserError("The smart account holds no USDG.");
      const { walletClient } = await walletClients(chain);
      const prepared = await ask<Prepared>("prepare", {
        owner: current.owner,
        to: current.owner,
        amountMicro: String(current.usdg),
      });
      const signature = await walletClient.signMessage({
        account: current.owner,
        message: { raw: withdrawalHash(prepared, current, chain.chainId) },
      });
      const { id } = await ask<{ id: string }>("submit", {
        prepared,
        signature,
      });
      for (let tries = 0; tries < 45; tries++) {
        await new Promise((wait) => setTimeout(wait, 2000));
        const { state } = await ask<{ state: string }>(`status?id=${id}`);
        if (state === "failed")
          throw new UserError("The withdrawal failed on chain.");
        if (state === "done") {
          await read();
          setDone("USDG is back in your wallet.");
          return;
        }
      }
      throw new UserError("No result yet. Check the balance again shortly.");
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
      <p>
        Put USDG in a smart account that only your wallet owns. Your agent gets
        a session key: it may take USDG from the account up to a total, until a
        date, both enforced on chain. It can send that USDG to any address, so
        set only what you are willing to let it spend.
      </p>
      <button
        type="button"
        className={ui.btn}
        disabled={busy}
        onClick={() => act(async () => void (await read()))}
      >
        {balances ? "Refresh balances" : "Show my smart account"}
      </button>
      {balances && (
        <p>
          <code>{balances.account}</code>
          <br />
          {formatUnits(balances.usdg, balances.decimals)} USDG and{" "}
          {formatEther(balances.eth)} ETH for gas
        </p>
      )}
      <form onSubmit={deposit}>
        <div className={styles.row}>
          {input("USDG to add", "usdg", "5")}
          {input("ETH to add, for gas", "eth", "0.0002")}
        </div>
        <button type="submit" className={ui.btn} disabled={busy}>
          Add money
        </button>{" "}
        <button
          type="button"
          className={ui.btn}
          disabled={busy}
          onClick={withdraw}
        >
          Withdraw all USDG
        </button>
      </form>
      <form onSubmit={grant}>
        <div className={styles.row}>
          <label className={styles.field}>
            <span className="label">Agent wallet address</span>
            <input name="agent" className={ui.input} maxLength={42} required />
          </label>
          {input("Total limit, USDG", "limit", "5")}
          {input("Valid for, days", "days", "7")}
        </div>
        <button
          type="submit"
          className={`${ui.btn} ${ui.primary}`}
          disabled={busy}
        >
          Create session
        </button>
      </form>
      {done && <p role="status">{done}</p>}
      {code && (
        <div role="status">
          <p>Run this on the computer of your agent:</p>
          <p className={styles.sshKey}>
            <code style={{ wordBreak: "break-all" }}>{command}</code>
          </p>
          <CopyButton text={command} />
        </div>
      )}
      <p>
        A session ends on its date. To stop it sooner, withdraw the USDG: there
        is then nothing left for it to take.
      </p>
    </section>
  );
}
