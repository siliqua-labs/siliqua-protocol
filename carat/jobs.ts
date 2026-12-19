// Rentals: who may start one, when it must stop, and what is recorded. This file signs and sends
// no money: the vendor is paid through start(). Rental rules are checked by this server only, not
// on chain, and the amount paid is computed from the quoted price, not from the vendor's bill.
import { applyPolicy, perJobCap } from "./policy.ts";
import { type Offer, type quote, toMicro } from "./quote.ts";
import { type Policy, policyIn, type Query, type Store } from "./store.ts";

// Carat's fee on a rental, paid by the user (brief, "Decisions").
const FEE_BPS = 200n;
// Stop this long before the paid time ends, so one monitor tick cannot overrun it.
const STOP_MARGIN_S = 60;
// A machine that is still not running this long after its paid time is stopped anyway.
const BOOT_LIMIT_S = 15 * 60;
// Any number: it keeps Carat's per-account locks apart from other advisory locks.
const LOCK_SPACE = 7_424_002;

export class NotStarted extends Error {}
export class Refused extends Error {}

export type Vendor = {
  name: Offer["vendor"];
  // The whole rental is paid at the start, so stopping early does not lower what was paid.
  prepaid?: boolean;
  // Throws NotStarted only when nothing can be running. Any other error leaves that open.
  start(gpu: string): Promise<{ instanceId: string }>;
  stop(instanceId: string): Promise<void>;
  // Given by a vendor that ends the rental itself once the paid time is over. Its clock starts when
  // the machine is ready, so stopping by ours would cut off paid time.
  ended?(instanceId: string): Promise<boolean>;
  // When the machine started running, in milliseconds, or null while it boots. Given by a vendor
  // that bills from then but leaves the stopping to Carat.
  readyAt?(instanceId: string): Promise<number | null>;
  // What the vendor says it billed for an ended rental, or null while it is still counting.
  bill?(instanceId: string): Promise<Bill | null>;
};

export type Bill = { seconds: number; micro: bigint };

// Vendors keep an ended rental readable for about a day.
const BILL_WAIT_MS = 24 * 3600_000;

export type Job = {
  id: number;
  accountId: number;
  vendor: string;
  gpu: string;
  instanceId: string | null;
  // "unknown": the start failed in a way that may have left a machine running. A person must check.
  status: "running" | "done" | "failed" | "unknown";
  priceMicro: bigint;
  griMicro: bigint;
  reservedMicro: bigint;
  maxSeconds: number;
  startedAt: number;
  seconds: number | null;
  paidMicro: bigint | null;
  feeMicro: bigint | null;
  stopReason: string | null;
  vendorSeconds: number | null;
  vendorMicro: bigint | null;
};

// A jobs table row: Postgres returns bigint as text.
type Row = {
  id: number;
  account_id: number;
  vendor: string;
  gpu: string;
  instance_id: string | null;
  status: Job["status"];
  price_micro: string;
  gri_micro: string;
  reserved_micro: string;
  max_seconds: number;
  started_at: string;
  seconds: number | null;
  paid_micro: string | null;
  fee_micro: string | null;
  stop_reason: string | null;
  vendor_seconds: number | null;
  vendor_micro: string | null;
};

export const feeOn = (micro: bigint) => (micro * FEE_BPS + 5_000n) / 10_000n;
// Rounded up: a user is never told a rental cost less than it did.
const costOf = (priceMicro: bigint, seconds: number) =>
  (priceMicro * BigInt(seconds) + 3_599n) / 3_600n;

const read = (row: Row): Job => ({
  id: row.id,
  accountId: row.account_id,
  vendor: row.vendor,
  gpu: row.gpu,
  instanceId: row.instance_id,
  status: row.status,
  priceMicro: BigInt(row.price_micro),
  griMicro: BigInt(row.gri_micro),
  reservedMicro: BigInt(row.reserved_micro),
  maxSeconds: row.max_seconds,
  startedAt: Number(row.started_at),
  seconds: row.seconds,
  paidMicro: row.paid_micro === null ? null : BigInt(row.paid_micro),
  feeMicro: row.fee_micro === null ? null : BigInt(row.fee_micro),
  stopReason: row.stop_reason,
  vendorSeconds: row.vendor_seconds,
  vendorMicro: row.vendor_micro === null ? null : BigInt(row.vendor_micro),
});

const jobsOf = async (query: Query, accountId: number): Promise<Job[]> =>
  (
    await query<Row>("SELECT * FROM jobs WHERE account_id = $1 ORDER BY id", [
      accountId,
    ])
  ).map(read);

// Paid for finished jobs, still reserved for the ones that may be running.
const committedOf = (jobs: Job[]) =>
  jobs.reduce((sum, job) => {
    if (job.status === "done")
      return sum + (job.paidMicro as bigint) + (job.feeMicro as bigint);
    return job.status === "failed" ? sum : sum + job.reservedMicro;
  }, 0n);

const stoppedIn = async (query: Query, accountId: number) =>
  (
    await query("SELECT 1 FROM stopped_accounts WHERE account_id = $1", [
      accountId,
    ])
  ).length > 0;

export function openJobs(store: Store) {
  const byAccount = (accountId: number): Promise<Job[]> =>
    store.tx(accountId, (query) => jobsOf(query, accountId));
  const committed = async (accountId: number) =>
    committedOf(await byAccount(accountId));
  const isStopped = (accountId: number) =>
    store.tx(accountId, (query) => stoppedIn(query, accountId));

  // The receipt can wait: a bill that cannot be read never undoes a stop.
  async function readBill(job: Job, vendor: Vendor): Promise<void> {
    if (!vendor.bill) return;
    try {
      const bill = await vendor.bill(job.instanceId as string);
      if (!bill) return;
      await store.run(
        job.accountId,
        "UPDATE jobs SET vendor_seconds = $1, vendor_micro = $2 WHERE id = $3",
        [bill.seconds, String(bill.micro), job.id],
      );
    } catch (error) {
      console.error(`job ${job.id}: vendor bill not read, will retry`, error);
    }
  }

  async function stop(
    job: Job,
    vendor: Vendor,
    reason: string,
    now: number,
  ): Promise<void> {
    await vendor.stop(job.instanceId as string);
    const seconds = Math.max(0, Math.ceil((now - job.startedAt) / 1000));
    const paid = costOf(
      job.priceMicro,
      vendor.prepaid ? job.maxSeconds : seconds,
    );
    // The fee is on the time bought, not the time used. A signed fee is already on the row and wins.
    const fee = feeOn(costOf(job.priceMicro, job.maxSeconds));
    await store.run(
      job.accountId,
      "UPDATE jobs SET status = 'done', seconds = $1, paid_micro = $2, fee_micro = COALESCE(fee_micro, $3), stop_reason = $4 WHERE id = $5",
      [seconds, String(paid), String(fee), reason, job.id],
    );
    await readBill(job, vendor);
  }

  // Refuses what the account's rules do not allow. Returns the offer and what it would reserve.
  async function checkIn(
    query: Query,
    accountId: number,
    gpu: string,
    hours: bigint,
    quoted: ReturnType<typeof quote>,
    vendorName: Offer["vendor"],
    given?: Policy,
  ) {
    const policy = given ?? (await policyIn(query, accountId));
    if (!policy) throw new Refused("set your rules first");
    if (await stoppedIn(query, accountId))
      throw new Refused("renting is stopped for this account");
    const offer = applyPolicy(gpu, quoted, policy).offers.find(
      (o) => o.vendor === vendorName,
    );
    if (!offer) throw new Refused("no offer from this vendor");
    if (!offer.allowed) throw new Refused(offer.refused.join(", "));

    const cost = offer.microUsdPerHour * hours;
    const reserved = cost + feeOn(cost);
    if (reserved > perJobCap(policy))
      throw new Refused("above your per-job cap with the fee");
    const spent = committedOf(await jobsOf(query, accountId));
    if (spent + reserved > toMicro(policy.budgetUsdg))
      throw new Refused("above what is left of your budget");
    return { offer, reserved };
  }

  return {
    check: (
      accountId: number,
      gpu: string,
      hours: bigint,
      quoted: ReturnType<typeof quote>,
      vendorName: Offer["vendor"],
      policy?: Policy,
    ) =>
      store.tx(accountId, (query) =>
        checkIn(query, accountId, gpu, hours, quoted, vendorName, policy),
      ),
    byAccount,
    committed,
    isStopped,

    // What may still be running, with what it has cost so far.
    open: async (accountId: number, now = Date.now()) =>
      (await byAccount(accountId))
        .filter((job) => job.status === "running" || job.status === "unknown")
        .map((job) => {
          const elapsed = Math.max(0, Math.ceil((now - job.startedAt) / 1000));
          return {
            id: job.id,
            vendor: job.vendor,
            gpu: job.gpu,
            status: job.status,
            secondsLeft: Math.max(0, job.maxSeconds - elapsed),
            // What a prepaid rental costs, whenever it is stopped.
            maxSeconds: job.maxSeconds,
            paidMicro: costOf(job.priceMicro, job.maxSeconds),
            costMicro: costOf(
              job.priceMicro,
              Math.min(elapsed, job.maxSeconds),
            ),
          };
        }),

    async stopJob(
      accountId: number,
      jobId: number,
      vendors: Vendor[],
      now = Date.now(),
    ): Promise<void> {
      const job = (await byAccount(accountId)).find(
        (j) => j.id === jobId && j.status === "running",
      );
      const vendor = vendors.find((v) => v.name === job?.vendor);
      if (!job || !vendor) throw new Refused("no running rental with this id");
      await stop(job, vendor, "stopped by the user", now);
    },

    async resume(accountId: number): Promise<void> {
      await store.run(
        accountId,
        "DELETE FROM stopped_accounts WHERE account_id = $1",
        [accountId],
      );
    },

    async start(
      accountId: number,
      gpu: string,
      hours: bigint,
      quoted: ReturnType<typeof quote>,
      griMicro: bigint,
      vendor: Vendor,
      now = Date.now(),
    ): Promise<Job> {
      // The lock makes the requests of one account take turns, so two cannot both spend the same
      // money. The row is committed before the vendor is called, so a crash leaves a trace.
      const id = await store.tx(accountId, async (query) => {
        await query("SELECT pg_advisory_xact_lock($1, $2)", [
          LOCK_SPACE,
          accountId,
        ]);
        const { offer, reserved } = await checkIn(
          query,
          accountId,
          gpu,
          hours,
          quoted,
          vendor.name,
        );
        const [row] = await query<{ id: number }>(
          `INSERT INTO jobs (account_id, vendor, gpu, status, price_micro, gri_micro, reserved_micro, max_seconds, started_at)
         VALUES ($1, $2, $3, 'unknown', $4, $5, $6, $7, $8) RETURNING id`,
          [
            accountId,
            vendor.name,
            gpu,
            String(offer.microUsdPerHour),
            String(griMicro),
            String(reserved),
            Number(hours) * 3600,
            now,
          ],
        );
        return (row as { id: number }).id;
      });
      try {
        const { instanceId } = await vendor.start(gpu);
        await store.run(
          accountId,
          "UPDATE jobs SET status = 'running', instance_id = $1 WHERE id = $2",
          [instanceId, id],
        );
      } catch (error) {
        if (error instanceof NotStarted) {
          await store.run(
            accountId,
            "UPDATE jobs SET status = 'failed', stop_reason = $1 WHERE id = $2",
            [error.message, id],
          );
        }
        throw error;
      }
      return (await byAccount(accountId)).find((job) => job.id === id) as Job;
    },

    // Call at least every STOP_MARGIN_S seconds. A stop that fails is retried on the next tick.
    async tick(vendors: Vendor[], now = Date.now()): Promise<void> {
      const { unbilled, running } = await store.tx("server", async (query) => ({
        unbilled: (
          await query<Row>(
            "SELECT * FROM jobs WHERE status = 'done' AND vendor_seconds IS NULL AND started_at > $1",
            [now - BILL_WAIT_MS],
          )
        ).map(read),
        running: (
          await query<Row>("SELECT * FROM jobs WHERE status = 'running'")
        ).map(read),
      }));
      for (const job of unbilled) {
        const vendor = vendors.find((v) => v.name === job.vendor);
        if (vendor) await readBill(job, vendor);
      }
      for (const job of running) {
        const vendor = vendors.find((v) => v.name === job.vendor);
        const age = now - job.startedAt;
        try {
          let reason: string | null = null;
          if (await isStopped(job.accountId)) reason = "stopped by the user";
          else if (vendor?.ended) {
            // It cannot be over before the paid time has passed, so it is not asked earlier.
            if (
              age >= job.maxSeconds * 1000 &&
              (await vendor.ended(job.instanceId as string))
            )
              reason = "time limit";
          } else if (age >= (job.maxSeconds - STOP_MARGIN_S) * 1000) {
            // The hard limit first: it does not depend on the vendor answering.
            if (
              !vendor?.readyAt ||
              age >= (job.maxSeconds + BOOT_LIMIT_S) * 1000
            )
              reason = "time limit";
            else {
              const ready = await vendor.readyAt(job.instanceId as string);
              if (
                ready !== null &&
                now - ready >= (job.maxSeconds - STOP_MARGIN_S) * 1000
              )
                reason = "time limit";
            }
          }
          if (!reason) continue;
          if (!vendor) throw new Error(`no adapter for ${job.vendor}`);
          await stop(job, vendor, reason, now);
        } catch (error) {
          console.error(`job ${job.id}: stop failed, will retry`, error);
        }
      }
    },

    // Ends all spending for the account at once: new rentals are refused, running ones are stopped.
    async stopAll(
      accountId: number,
      vendors: Vendor[],
      now = Date.now(),
    ): Promise<void> {
      await store.run(
        accountId,
        "INSERT INTO stopped_accounts (account_id) VALUES ($1) ON CONFLICT DO NOTHING",
        [accountId],
      );
      await this.tick(vendors, now);
    },

    async receipts(accountId: number) {
      const sent = await store.run<{ job_id: number; tx: string }>(
        "server",
        "SELECT fees.job_id, fees.tx FROM fees JOIN jobs ON jobs.id = fees.job_id WHERE jobs.account_id = $1 AND fees.tx IS NOT NULL",
        [accountId],
      );
      const feeTx = new Map(sent.map((row) => [row.job_id, row.tx]));
      return (await byAccount(accountId))
        .filter((job) => job.status === "done")
        .map((job) => ({
          // Null until Carat's fee transfer has succeeded on chain.
          feeTx: feeTx.get(job.id) ?? null,
          vendor: job.vendor,
          gpu: job.gpu,
          startedAt: job.startedAt,
          seconds: job.seconds as number,
          paidMicro: job.paidMicro as bigint,
          feeMicro: job.feeMicro as bigint,
          griMicro: job.griMicro,
          // Price paid against GRI at the start of the job, in basis points above (+) or below (-).
          vsGriBps: ((job.priceMicro - job.griMicro) * 10_000n) / job.griMicro,
          stopReason: job.stopReason as string,
          vendorSeconds: job.vendorSeconds,
          vendorMicro: job.vendorMicro,
          // Prepaid time the vendor did not use stays with it. Null until its bill is read.
          creditMicro:
            job.vendorMicro === null
              ? null
              : job.vendorMicro < (job.paidMicro as bigint)
                ? (job.paidMicro as bigint) - job.vendorMicro
                : 0n,
        }));
    },
  };
}
