"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { Address } from "viem";
import {
  marketAbi,
  STATUS_OPEN,
  STATUS_SETTLED,
  STATUS_VOID,
} from "../lib/marketAbi";
import { formatUnitsText } from "../lib/tradeMath";
import {
  connectWallet,
  errorText,
  explorerTx,
  isRejection,
  type LiveConfig,
  UserError,
  useAccount,
  walletClients,
} from "../lib/wallet";
import styles from "./LivePosition.module.css";
import { ProbabilityBar } from "./primitives";
import { StatusText } from "./StatusText";
import ui from "./ui.module.css";

type Holding = {
  state: number;
  expired: boolean;
  yes: bigint;
  no: bigint;
  claimable: bigint;
};

export function LivePosition({
  market,
  config,
}: {
  market: Address;
  config: LiveConfig;
}) {
  const account = useAccount();
  const [holding, setHolding] = useState<Holding | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [failed, setFailed] = useState(false);

  const refresh = useCallback(async () => {
    if (!account) return;
    const { publicClient } = await walletClients(config);
    const [state, expiresAt, yes, no, claimable, block] = await Promise.all([
      publicClient.readContract({
        address: market,
        abi: marketAbi,
        functionName: "status",
      }),
      publicClient.readContract({
        address: market,
        abi: marketAbi,
        functionName: "expiresAt",
      }),
      publicClient.readContract({
        address: market,
        abi: marketAbi,
        functionName: "yesStake",
        args: [account],
      }),
      publicClient.readContract({
        address: market,
        abi: marketAbi,
        functionName: "noStake",
        args: [account],
      }),
      publicClient.readContract({
        address: market,
        abi: marketAbi,
        functionName: "claimable",
        args: [account],
      }),
      publicClient.getBlock(),
    ]);
    setHolding({
      state,
      // An open market past its expiry turns void on the first refund call.
      expired: state === STATUS_OPEN && block.timestamp >= expiresAt,
      yes,
      no,
      claimable,
    });
  }, [account, config, market]);

  useEffect(() => {
    refresh().catch((error) => {
      setFailed(!isRejection(error));
      setStatus(errorText(error));
    });
  }, [refresh]);

  async function send(functionName: "claim" | "refundIfVoid") {
    if (!account) return;
    setBusy(true);
    setFailed(false);
    try {
      const { publicClient, walletClient, chain } = await walletClients(config);
      const { request } = await publicClient.simulateContract({
        account,
        address: market,
        abi: marketAbi,
        functionName,
      });
      setStatus("Confirm in your wallet.");
      const hash = await walletClient.writeContract({ ...request, chain });
      setStatus("Waiting for confirmation…");
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success")
        throw new UserError("The transaction failed on chain.");
      setStatus(`Confirmed: ${explorerTx(config, hash)}`);
      await refresh();
    } catch (error) {
      setFailed(!isRejection(error));
      setStatus(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function connect() {
    setBusy(true);
    setFailed(false);
    try {
      await connectWallet(config);
      setStatus("");
    } catch (error) {
      setFailed(!isRejection(error));
      setStatus(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  const fmt = (v: bigint) =>
    `${formatUnitsText(v, config.decimals)} ${config.tokenSymbol}`;
  const refundable =
    holding !== null &&
    (holding.state === STATUS_VOID || holding.expired) &&
    (holding.yes > 0n || holding.no > 0n);
  const claimableNow =
    holding !== null &&
    holding.state === STATUS_SETTLED &&
    holding.claimable > 0n;

  function body() {
    if (!account) {
      return (
        <>
          <p className={styles.message}>
            Connect a wallet to see your position.
          </p>
          <button
            type="button"
            className={`${ui.btn} ${ui.primary} ${ui.small} ${styles.action}`}
            disabled={busy}
            onClick={connect}
          >
            {busy ? "Connecting…" : "Connect wallet"}
          </button>
        </>
      );
    }
    if (holding === null) {
      return (
        <p className={styles.message}>
          {status
            ? "Your position is not loaded. Reload the page to try again."
            : "Loading your position…"}
        </p>
      );
    }
    const collect = claimableNow
      ? holding.claimable
      : refundable
        ? holding.yes + holding.no
        : 0n;
    return (
      <>
        <dl className={styles.tiles}>
          <div data-tone="yes">
            <dt>Staked on YES</dt>
            <dd>{fmt(holding.yes)}</dd>
          </div>
          <div data-tone="no">
            <dt>Staked on NO</dt>
            <dd>{fmt(holding.no)}</dd>
          </div>
          <div data-tone="collect" data-ready={collect > 0n}>
            <dt>{refundable ? "Refundable" : "Claimable"}</dt>
            <dd>{fmt(collect)}</dd>
            {claimableNow || refundable ? (
              <button
                type="button"
                className={`${ui.btn} ${ui.primary} ${ui.small} ${styles.action}`}
                disabled={busy}
                onClick={() => send(claimableNow ? "claim" : "refundIfVoid")}
              >
                {claimableNow ? "Claim" : "Refund"}
              </button>
            ) : (
              <dd className={styles.waiting}>Nothing to collect yet.</dd>
            )}
          </div>
        </dl>
        {holding.yes + holding.no > 0n ? (
          <div className={styles.split}>
            <span>Your split</span>
            <ProbabilityBar yes={holding.yes} no={holding.no} />
          </div>
        ) : null}
      </>
    );
  }

  return (
    <div className={styles.card}>
      <div className={styles.main}>
        {body()}
        <p className={ui.status} role="status">
          {failed ? "■ " : ""}
          <StatusText status={status} />
        </p>
      </div>
      <div className={styles.aside}>
        <b>All your markets</b>
        <p>Every stake, result and payout of this wallet in one place.</p>
        <Link href="/portfolio">
          View portfolio <span aria-hidden="true">→</span>
        </Link>
      </div>
    </div>
  );
}
