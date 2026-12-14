"use client";

import { useSyncExternalStore } from "react";
import {
  type Address,
  createPublicClient,
  createWalletClient,
  custom,
  defineChain,
  getAddress,
} from "viem";
import { isRejection, UserError } from "./walletError";

export { errorText, isRejection, UserError } from "./walletError";

// Everything the browser needs to talk to one verified chain and token. Built on the server from
// @siliqua/chain, so a value reaches the wallet only if its flag was set.
export type WalletChain = {
  chainId: number;
  chainName: string;
  rpcUrl: string;
  explorerUrl: string;
  nativeSymbol: string;
};

export type LiveConfig = WalletChain & {
  token: Address;
  tokenSymbol: string;
  decimals: number;
  feeBps: number;
  // True only for the open test token on the testnet, so the ticket may offer free tokens.
  testFaucet: boolean;
};

type Eip1193 = {
  request(args: { method: string; params?: unknown }): Promise<unknown>;
  on?(event: "accountsChanged", handler: (accounts: string[]) => void): void;
};

declare global {
  interface Window {
    ethereum?: Eip1193;
  }
}

function provider(): Eip1193 {
  if (!window.ethereum) {
    throw new UserError(
      "No browser wallet found. Install a wallet extension and reload.",
    );
  }
  return window.ethereum;
}

let current: Address | null = null;
const listeners = new Set<() => void>();
let watching = false;

function setAccount(next: Address | null) {
  current = next;
  for (const listener of listeners) listener();
}

function watch() {
  if (watching || !window.ethereum?.on) return;
  watching = true;
  window.ethereum.on("accountsChanged", (accounts) => {
    const first = accounts[0];
    setAccount(first ? getAddress(first) : null);
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  watch();
  // Pick up a wallet the user already authorized, without opening a prompt.
  if (current === null && window.ethereum) {
    window.ethereum
      .request({ method: "eth_accounts" })
      .then((accounts) => {
        const first = (accounts as string[])[0];
        if (first && current === null) setAccount(getAddress(first));
      })
      .catch(() => {
        // Not connected yet; the connect button is the way forward.
      });
  }
  return () => listeners.delete(listener);
}

export function useAccount(): Address | null {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
}

async function ensureChain(config: WalletChain): Promise<void> {
  try {
    await switchChain(config);
  } catch (error) {
    // Saying no here leaves the user on another network, so explain what is needed.
    if (!isRejection(error)) throw error;
    throw new UserError(
      `Wrong network. Switch your wallet to ${config.chainName} to continue.`,
    );
  }
}

async function switchChain(config: WalletChain): Promise<void> {
  const p = provider();
  const wanted = `0x${config.chainId.toString(16)}`;
  const have = (await p.request({ method: "eth_chainId" })) as string;
  if (have.toLowerCase() === wanted) return;
  try {
    await p.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: wanted }],
    });
  } catch (error) {
    // 4902: the wallet does not know this chain yet.
    if ((error as { code?: number }).code !== 4902) throw error;
    await p.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: wanted,
          chainName: config.chainName,
          rpcUrls: [config.rpcUrl],
          blockExplorerUrls: [config.explorerUrl],
          nativeCurrency: {
            name: config.nativeSymbol,
            symbol: config.nativeSymbol,
            decimals: 18,
          },
        },
      ],
    });
  }
}

/**
 * Revokes this site's permission in the wallet (EIP-2255, MetaMask and most others), so the
 * wallet itself shows it as disconnected. Returns false when the wallet lacks the method; the
 * page still forgets the account, but the wallet keeps its permission.
 */
export async function disconnectWallet(): Promise<boolean> {
  let revoked = true;
  try {
    await provider().request({
      method: "wallet_revokePermissions",
      params: [{ eth_accounts: {} }],
    });
  } catch (error) {
    if ((error as { code?: number }).code === 4001) throw error;
    revoked = false;
  }
  setAccount(null);
  return revoked;
}

export async function connectWallet(config: WalletChain): Promise<Address> {
  const accounts = (await provider().request({
    method: "eth_requestAccounts",
  })) as string[];
  const first = accounts[0];
  if (!first) throw new UserError("The wallet returned no account.");
  await ensureChain(config);
  const account = getAddress(first);
  setAccount(account);
  return account;
}

/** Clients bound to the wallet, after making sure it sits on the right chain. */
export async function walletClients(config: WalletChain) {
  await ensureChain(config);
  const chain = defineChain({
    id: config.chainId,
    name: config.chainName,
    nativeCurrency: {
      name: config.nativeSymbol,
      symbol: config.nativeSymbol,
      decimals: 18,
    },
    rpcUrls: { default: { http: [config.rpcUrl] } },
  });
  const transport = custom(provider());
  return {
    chain,
    publicClient: createPublicClient({ chain, transport }),
    walletClient: createWalletClient({ chain, transport }),
  };
}

/**
 * Asks the wallet which account this site may use, without changing networks. An address the
 * page remembers is not proof of permission: another wallet extension may be answering now.
 */
export async function authorize(): Promise<Address> {
  const accounts = (await provider().request({
    method: "eth_requestAccounts",
  })) as string[];
  const first = accounts[0];
  if (!first) throw new UserError("The wallet returned no account.");
  const account = getAddress(first);
  setAccount(account);
  return account;
}

/** Signs a text message. Nothing goes on chain, so the wallet may sit on any network. */
export function signText(account: Address, message: string) {
  return createWalletClient({ transport: custom(provider()) }).signMessage({
    account,
    message,
  });
}

/** Signs EIP-712 data the server built. The wallet refuses it on another network than its own. */
export async function signTyped(
  config: WalletChain,
  account: Address,
  data: object,
): Promise<string> {
  await ensureChain(config);
  return (await provider().request({
    method: "eth_signTypedData_v4",
    params: [account, JSON.stringify(data)],
  })) as string;
}

export function explorerTx(config: WalletChain, hash: string): string {
  return `${config.explorerUrl}/tx/${hash}`;
}
