"use client";

import { useCallback, useEffect, useState } from "react";
import type { Address } from "viem";
import type { Market } from "../lib/api/types";
import { type Holding, hasStake, readHolding } from "../lib/holding";
import { marketAbi } from "../lib/marketAbi";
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
import { PortfolioBoard, type Position } from "./PortfolioBoard";
import { ButtonLink } from "./primitives";
import { StatusText } from "./StatusText";
import ui from "./ui.module.css";
import { WalletCard } from "./WalletCard";

export function LivePortfolio({
  markets,
  config,
}: {
  markets: Market[];
  config: LiveConfig;
}) {
  const account = useAccount();
  const [rows, setRows] = useState<Position[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [failed, setFailed] = useState(false);

  const refresh = useCallback(async () => {
    if (!account) return;
    const { publicClient } = await walletClients(config);
    const block = await publicClient.getBlock();
    const holdings = await Promise.all(
      markets.map((market) =>
        readHolding(
          publicClient,
          market.id as Address,
          account,
          block.timestamp,
        ),
      ),
    );
    setRows(
      markets
        .map((market, i) => ({ market, holding: holdings[i] as Holding }))
        .filter((r) => hasStake(r.holding)),
    );
  }, [account, config, markets]);

  useEffect(() => {
    refresh().catch((error) => {
      setFailed(!isRejection(error));
      setStatus(errorText(error));
    });
  }, [refresh]);

  async function send(market: Market, functionName: "claim" | "refundIfVoid") {
    if (!account) return;
    setBusy(true);
    setFailed(false);
    try {
      const { publicClient, walletClient, chain } = await walletClients(config);
      const { request } = await publicClient.simulateContract({
        account,
        address: market.id as Address,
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

  if (!account) {
    return (
      <div className={ui.card}>
        <p>Connect a wallet to see your positions.</p>
        <button
          type="button"
          className={`${ui.btn} ${ui.primary} ${ui.small}`}
          disabled={busy}
          onClick={connect}
        >
          {busy ? "Connecting…" : "Connect wallet"}
        </button>
        <p className={ui.status} role="status">
          {failed ? "■ " : ""}
          <StatusText status={status} />
        </p>
      </div>
    );
  }

  return (
    <>
      <WalletCard
        address={account}
        chainName={config.chainName}
        explorerUrl={config.explorerUrl}
        positions={rows?.length ?? null}
      />
      {rows === null ? (
        status ? (
          <p>Your positions are not loaded. Reload the page to try again.</p>
        ) : (
          <div className={ui.card} aria-busy="true">
            <p>Loading your positions…</p>
            <div className={ui.skeleton} />
            <div className={ui.skeleton} />
          </div>
        )
      ) : rows.length === 0 ? (
        <div className={ui.card}>
          <p>No positions on this wallet yet.</p>
          <ButtonLink href="/markets" primary>
            Browse markets
          </ButtonLink>
        </div>
      ) : (
        <PortfolioBoard
          positions={rows}
          decimals={config.decimals}
          symbol={config.tokenSymbol}
          busy={busy}
          onSend={send}
        />
      )}
      <p className={ui.status} role="status">
        {failed ? "■ " : ""}
        <StatusText status={status} />
      </p>
    </>
  );
}
