// What a smart account is asked to do, and the check an agent makes before signing it. Shared by the
// server, which builds the operation with Alchemy, and the agent, which does not trust the server.
import {
  type Address,
  concatHex,
  encodeFunctionData,
  type Hex,
  parseAbi,
} from "viem";
import {
  entryPoint07Address,
  getUserOperationHash,
} from "viem/account-abstraction";
import { PAYMENT } from "./texel.ts";

export const CHAIN_ID = 4663;
// Modular Account v2: execute() runs one call; a session operation is wrapped in executeUserOp.
const EXECUTE = parseAbi([
  "function execute(address target, uint256 value, bytes data)",
]);
const EXECUTE_USER_OP = "0x8dd7712f";
// Gas is paid by the user's account, so a server may not name a fee that drains it.
export const MOST_GAS_WEI = 500_000_000_000_000n;

export const usdgTransfer = (to: Address, amount: bigint) => ({
  to: PAYMENT.asset as Address,
  data: encodeFunctionData({
    abi: parseAbi(["function transfer(address to, uint256 value)"]),
    functionName: "transfer",
    args: [to, amount],
  }),
});

export type Prepared = {
  type: string;
  data: Record<string, string | undefined> & {
    sender: string;
    callData: string;
  };
};

// Returns the hash to sign, computed here: the operation must be exactly this one transfer.
export function hashOfTransfer(
  prepared: Prepared,
  wanted: { account: Address; to: Address; amount: bigint; session: boolean },
): Hex {
  const call = usdgTransfer(wanted.to, wanted.amount);
  const execute = encodeFunctionData({
    abi: EXECUTE,
    functionName: "execute",
    args: [call.to, 0n, call.data],
  });
  const callData = wanted.session
    ? concatHex([EXECUTE_USER_OP, execute])
    : execute;
  const d = prepared.data;
  const big = (name: string) => BigInt(d[name] ?? 0);
  const gas =
    (big("callGasLimit") +
      big("verificationGasLimit") +
      big("preVerificationGas")) *
    big("maxFeePerGas");
  if (
    prepared.type !== "user-operation-v070" ||
    d.sender.toLowerCase() !== wanted.account.toLowerCase() ||
    d.callData.toLowerCase() !== callData.toLowerCase() ||
    d.paymaster !== undefined ||
    gas > MOST_GAS_WEI
  )
    throw new Error(`refusing to sign: ${JSON.stringify(prepared)}`);
  return getUserOperationHash({
    chainId: CHAIN_ID,
    entryPointAddress: entryPoint07Address,
    entryPointVersion: "0.7",
    userOperation: {
      sender: wanted.account,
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
