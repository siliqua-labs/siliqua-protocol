// Carat's fee: the user signs a second USDG authorization when a rental starts, and Carat sends it,
// with its own gas, as soon as the machine is running. Nothing is taken for a rental that failed.
// The sooner it is sent, the less time the user has to move the money or cancel the signature.
import {
  type Account,
  type Address,
  type Chain,
  type Hex,
  type PublicClient,
  parseAbi,
  parseSignature,
  recoverTypedDataAddress,
  type Transport,
  type WalletClient,
} from "viem";
import { feeOn } from "./jobs.ts";
import type { Store } from "./store.ts";
import { PAYMENT, type TexelWallet, typedData } from "./texel.ts";

export const FEE_RECIPIENT = "0x02C68B0CC09E9Faf08B436C7f2a0F91EFeaBb35E";
// Time left to collect after the paid time ends, so a collector outage loses no fee.
const COLLECT_SECONDS = 24 * 3600;

export type Fee = ReturnType<typeof typedData>["message"] & {
  signature: string;
};

// boughtMicro is the price of the minutes bought, in USDG base units: the amount the vendor was paid.
export const feeData = (
  from: string,
  boughtMicro: bigint,
  seconds: number,
  nowSeconds = Math.floor(Date.now() / 1000),
) =>
  typedData(
    {
      scheme: "exact",
      network: PAYMENT.network,
      asset: PAYMENT.asset,
      payTo: FEE_RECIPIENT,
      amount: String(feeOn(boughtMicro)),
      extra: { name: "Global Dollar", version: "1" },
    },
    from,
    nowSeconds,
    undefined,
    seconds + COLLECT_SECONDS,
  );

// A signature the token would reject must be caught before anything is rented.
export async function isSignedByPayer(
  data: ReturnType<typeof typedData>,
  signature: string,
): Promise<boolean> {
  const signer = await recoverTypedDataAddress({
    ...data,
    signature: signature as Hex,
  } as Parameters<typeof recoverTypedDataAddress>[0]).catch(() => null);
  return signer?.toLowerCase() === data.message.from.toLowerCase();
}

export async function signFee(
  wallet: TexelWallet,
  boughtMicro: bigint,
  seconds: number,
  nowSeconds?: number,
): Promise<Fee> {
  const data = feeData(wallet.address, boughtMicro, seconds, nowSeconds);
  const signature = await wallet.sign(data);
  if (!(await isSignedByPayer(data, signature)))
    throw new Error("the fee signature is not from this wallet");
  return { ...data.message, signature };
}

export type FeeChain = {
  isUsed(from: string, nonce: string): Promise<boolean>;
  // Resolves with the transaction hash only after the transfer succeeded on chain.
  transfer(fee: Fee): Promise<string>;
};

const USDG = parseAbi([
  "function transferWithAuthorization(address from, address to, uint256 value, uint256 validAfter, uint256 validBefore, bytes32 nonce, uint8 v, bytes32 r, bytes32 s)",
  "function authorizationState(address authorizer, bytes32 nonce) view returns (bool)",
]);

// The writer holds Carat's own collector key, never a relayer or deployer key.
export function usdgChain(
  reader: Pick<PublicClient, "readContract" | "waitForTransactionReceipt">,
  writer: WalletClient<Transport, Chain, Account>,
): FeeChain {
  const address = PAYMENT.asset as Address;
  return {
    isUsed: (from, nonce) =>
      reader.readContract({
        address,
        abi: USDG,
        functionName: "authorizationState",
        args: [from as Address, nonce as Hex],
      }),
    async transfer(fee) {
      const { r, s, yParity } = parseSignature(fee.signature as Hex);
      const hash = await writer.writeContract({
        address,
        abi: USDG,
        functionName: "transferWithAuthorization",
        args: [
          fee.from as Address,
          fee.to as Address,
          BigInt(fee.value),
          BigInt(fee.validAfter),
          BigInt(fee.validBefore),
          fee.nonce as Hex,
          27 + yParity,
          r,
          s,
        ],
      });
      const receipt = await reader.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success")
        throw new Error(`fee transfer reverted: ${hash}`);
      return hash;
    },
  };
}

// "used": the signature is spent but Carat saw no transfer, either because an answer was lost or
// because the user cancelled it. A person compares it with the fee wallet.
export type FeeStatus = "pending" | "collected" | "used" | "expired";

// Needs the jobs table, so openJobs must run on this store first.
export function openFees(store: Store) {
  const db = store.db;
  db.exec(`
    CREATE TABLE IF NOT EXISTS fees (
      job_id INTEGER PRIMARY KEY REFERENCES jobs(id), fee TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending', tx TEXT);
  `);
  const mark = (jobId: number, status: FeeStatus, tx: string | null = null) =>
    db
      .prepare("UPDATE fees SET status = ?, tx = ? WHERE job_id = ?")
      .run(status, tx, jobId);

  // A second round while one waits for its receipt would send the same transfer twice.
  let collecting = false;

  return {
    add(jobId: number, fee: Fee): void {
      db.prepare("INSERT INTO fees (job_id, fee) VALUES (?, ?)").run(
        jobId,
        JSON.stringify(fee),
      );
      // The receipt and the budget show the amount that is actually signed.
      db.prepare("UPDATE jobs SET fee_micro = ? WHERE id = ?").run(
        fee.value,
        jobId,
      );
    },

    get: (jobId: number) =>
      db.prepare("SELECT status, tx FROM fees WHERE job_id = ?").get(jobId) as
        | { status: FeeStatus; tx: string | null }
        | undefined,

    // Only rentals that did start. One that failed or is unresolved is never charged here.
    async collect(chain: FeeChain, now = Date.now()): Promise<void> {
      if (collecting) return;
      collecting = true;
      const due = db
        .prepare(
          "SELECT fees.job_id, fees.fee FROM fees JOIN jobs ON jobs.id = fees.job_id WHERE fees.status = 'pending' AND jobs.status IN ('running', 'done')",
        )
        .all() as { job_id: number; fee: string }[];
      for (const row of due) {
        const fee = JSON.parse(row.fee) as Fee;
        try {
          if (await chain.isUsed(fee.from, fee.nonce)) mark(row.job_id, "used");
          else if (now >= Number(fee.validBefore) * 1000)
            mark(row.job_id, "expired");
          else mark(row.job_id, "collected", await chain.transfer(fee));
        } catch (error) {
          console.error(
            `job ${row.job_id}: fee not collected, will retry`,
            error,
          );
        }
      }
      collecting = false;
    },
  };
}
