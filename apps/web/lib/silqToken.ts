import { chains } from "@siliqua/chain";
import { isAddress } from "viem";

type Env = Readonly<Record<string, string | undefined>>;

/**
 * The SILQ contract address and its explorer page, or null while no address is configured.
 * A wrong value throws so that the build fails, instead of publishing a bad address or none.
 */
export function silqToken(env: Env): { address: string; href: string } | null {
  const address = env.SILQ_TOKEN_ADDRESS?.trim();
  if (!address) return null;
  if (!isAddress(address)) {
    throw new Error(`SILQ_TOKEN_ADDRESS is not a valid address: ${address}`);
  }
  const chainEnv = env.CHAIN_ENV;
  if (chainEnv !== "mainnet" && chainEnv !== "testnet") {
    throw new Error(
      `SILQ_TOKEN_ADDRESS needs CHAIN_ENV mainnet or testnet, got ${chainEnv}`,
    );
  }
  const explorer = chains[chainEnv].explorerUrl.value;
  return { address, href: `${explorer}/token/${address}` };
}
