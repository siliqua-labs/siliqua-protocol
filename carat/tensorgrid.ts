// TensorGrid over x402: each rental is paid by one signature of the user's own wallet, with no API
// key. Source: https://api.tensorgrid.run/openapi.json and an unpaid price request on 14 Dec 2026.
// No paid rental has been made through this code yet.
// Its clock starts when the machine is ready and it ends the rental itself. Unused paid time goes
// to the wallet's TensorGrid credits. The job id and rental token together are the key to the
// machine: never show them to anyone.
// shortcut: a machine that never boots is refunded by TensorGrid after Carat has taken its fee.
import { NotStarted, type Vendor } from "./jobs.ts";
import { isGpuClass, tensorgridMatches, toMicro } from "./quote.ts";
import {
  checkPrice,
  type Price,
  readSsh,
  type TexelOrder,
  typedData,
} from "./texel.ts";

const BASE_URL = "https://api.tensorgrid.run/api/v1/gpu";
// The payee of the 402 answer, and where an in-app top-up went, on 14 Dec 2026.
export const PAY_TO = "0x787b6dde608ce1af50789b39825234e398715b51";
// Longest a payment signature may stay usable.
const MAX_VALID_SECONDS = 900;

const call = (send: typeof fetch, path: string, init: RequestInit = {}) =>
  send(BASE_URL + path, {
    ...init,
    headers: { "content-type": "application/json", ...init.headers },
    signal: AbortSignal.timeout(90_000),
  });

type Listed = {
  rentable: boolean;
  num_gpus: number;
  gpu: string;
  instance_type: string;
  our_usdc_per_hour: string;
  cloud: string;
  regions: string[];
  max_minutes_now: number;
};

type Accepted = {
  scheme: string;
  network: string;
  maxAmountRequired: string;
  asset: string;
  payTo: string;
  extra: {
    name: string;
    version: string;
    quote_id?: string;
    quote_token?: string;
    typed_data?: {
      message: { validAfter: string; validBefore: string; nonce: string };
    };
  };
};

// Asks for the price. Until pay() is called, no money can move and nothing can be running.
export async function tensorgridOrder(order: TexelOrder, send = fetch) {
  const { gpu, from, minutes, sshKey, maxAmount } = order;
  if (!isGpuClass(gpu)) throw new Error(`unknown GPU ${gpu}`);
  const listed = await call(send, "/offers");
  if (!listed.ok) throw new Error(`tensorgrid offers: ${listed.status}`);
  const { offers } = (await listed.json()) as { offers: Listed[] };
  const [offer] = tensorgridMatches(offers, gpu)
    .filter((o) => o.max_minutes_now >= minutes && o.regions[0])
    .sort((a, b) => Number(a.our_usdc_per_hour) - Number(b.our_usdc_per_hour));
  if (!offer) throw new Error("tensorgrid has no machine for this time");

  const body = JSON.stringify({
    payer: from,
    instance_type: offer.instance_type,
    cloud: offer.cloud,
    region: offer.regions[0],
    minutes,
    ssh_public_key: sshKey,
  });
  const asked = await call(send, "/rentals", { method: "POST", body });
  if (asked.status !== 402)
    throw new Error(`tensorgrid gave no price (${asked.status})`);
  const { accepts } = (await asked.json()) as { accepts: Accepted[] };
  // The answer also offers payment in their own token, which is not used.
  const wanted = accepts.find(
    (a) => a.scheme === "exact" && a.extra.typed_data && a.extra.quote_token,
  );
  if (!wanted) throw new Error("tensorgrid gave no USDG price");
  const price: Price = checkPrice(
    { ...wanted, amount: wanted.maxAmountRequired },
    maxAmount,
    PAY_TO,
  );
  const { validAfter, validBefore, nonce } = (
    wanted.extra.typed_data as NonNullable<Accepted["extra"]["typed_data"]>
  ).message;
  const now = Math.floor(Date.now() / 1000);
  if (
    !/^0x[0-9a-fA-F]{64}$/.test(nonce) ||
    !/^\d+$/.test(validAfter) ||
    !/^\d+$/.test(validBefore) ||
    Number(validBefore) > now + MAX_VALID_SECONDS
  )
    throw new Error("refusing to sign tensorgrid's time window or nonce");
  // Built here from checked values; only the window and nonce of their quote are taken over.
  const data = typedData(price, from, now, nonce);
  data.message.validAfter = validAfter;
  data.message.validBefore = validBefore;

  return {
    amountMicro: BigInt(price.amount),
    data,
    // Throws NotStarted only when nothing can be running.
    async pay(signature: string): Promise<{ instanceId: string }> {
      const payment = {
        x402Version: 1,
        scheme: "exact",
        network: price.network,
        payload: {
          signature,
          authorization: data.message,
          quote_id: wanted.extra.quote_id,
          quote_token: wanted.extra.quote_token,
        },
      };
      const response = await call(send, "/rentals", {
        method: "POST",
        body,
        headers: {
          "x-payment": Buffer.from(JSON.stringify(payment)).toString("base64"),
        },
      });
      const { status } = response;
      // 503 is documented as refused before payment. A 4xx rejected the payment. A timeout or
      // another 5xx may have left a machine running.
      if (status === 503 || (status >= 400 && status < 500 && status !== 408))
        throw new NotStarted(`tensorgrid refused the rental (${status})`);
      if (!response.ok) {
        // Their reason, for the log. The rental token is the key to a machine and is cut out.
        const why = (await response.text())
          .replace(/("rental_token"\s*:\s*")[^"]*/g, "$1[removed]")
          .slice(0, 600);
        throw new Error(`tensorgrid rent answered ${status}: ${why}`);
      }
      const answer = (await response.json()) as {
        job_id?: unknown;
        rental_token?: unknown;
        run_failed?: boolean;
      };
      if (answer.run_failed)
        throw new NotStarted(
          "tensorgrid could not start it; the payment is in your TensorGrid credits",
        );
      const { job_id, rental_token } = answer;
      if (typeof job_id !== "string" || typeof rental_token !== "string")
        throw new Error("tensorgrid gave no job id or rental token");
      return { instanceId: `${job_id} ${rental_token}` };
    },
  };
}

function rentalRequest(send: typeof fetch, instanceId: string, method = "GET") {
  const [jobId, token] = instanceId.split(" ");
  return call(send, `/rentals/${encodeURIComponent(jobId as string)}`, {
    method,
    headers: { "x-rental-token": token as string },
  });
}

async function readRental(send: typeof fetch, instanceId: string) {
  const response = await rentalRequest(send, instanceId);
  if (!response.ok) throw new Error(`tensorgrid answered ${response.status}`);
  const { rental } = (await response.json()) as {
    rental: {
      terminated_at?: string | null;
      ssh?: unknown;
      meter?: {
        seconds?: unknown;
        settled?: unknown;
        charged?: unknown;
      } | null;
    };
  };
  return rental;
}

export async function tensorgridBill(instanceId: string, send = fetch) {
  const { meter } = await readRental(send, instanceId);
  if (!meter?.settled) return null;
  if (!Number.isInteger(meter.seconds))
    throw new Error("tensorgrid gave an unreadable bill");
  return {
    seconds: meter.seconds as number,
    micro: toMicro(meter.charged),
  };
}

export async function tensorgridSsh(instanceId: string, send = fetch) {
  return readSsh((await readRental(send, instanceId)).ssh, "tensorgrid");
}

export function tensorgridVendor(send = fetch) {
  return {
    name: "tensorgrid" as const,
    prepaid: true,
    ended: async (instanceId: string) =>
      Boolean((await readRental(send, instanceId)).terminated_at),
    async stop(instanceId: string): Promise<void> {
      const response = await rentalRequest(send, instanceId, "DELETE");
      if (response.ok) return;
      // TensorGrid may have ended it first.
      if ((await readRental(send, instanceId)).terminated_at) return;
      throw new Error(`tensorgrid did not end the rental (${response.status})`);
    },
  } satisfies Omit<Vendor, "start">;
}
