// Validation of everything a caller sends.
import { getAddress, isAddress } from "viem";
import { BETA_PER_JOB_USDG } from "./policy.ts";
import { isGpuClass, toMicro } from "./quote.ts";
import type { Kind, Policy } from "./store.ts";

export class BadRequest extends Error {}

const VENDORS = ["texel", "tensorgrid"];

export function parseKind(value: unknown): Kind {
  if (value !== "person" && value !== "agent")
    throw new BadRequest("kind must be person or agent");
  return value;
}

export function parseContact(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length > 120 ||
    !/^(@\w{2,30}|[^@\s]+@[^@\s]+\.[^@\s]+)$/.test(value)
  ) {
    throw new BadRequest("contact must be an email address or an @handle");
  }
  return value;
}

export function parseAmount(value: unknown, name: string): string {
  if (
    typeof value !== "string" ||
    !/^\d{1,9}(\.\d{1,6})?$/.test(value) ||
    toMicro(value) === 0n
  ) {
    throw new BadRequest(
      `${name} must be a positive USDG amount such as "20" or "12.5"`,
    );
  }
  return value;
}

function subset(
  value: unknown,
  name: string,
  allowed: (item: string) => boolean,
): string[] {
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    !value.every((v) => typeof v === "string" && allowed(v))
  ) {
    throw new BadRequest(`${name} must be a non-empty list of known values`);
  }
  return [...new Set(value as string[])];
}

export function parsePolicy(body: Record<string, unknown> | null): Policy {
  if (
    typeof body?.ceiling !== "string" ||
    !/^\d{1,3}(\.\d{1,4})?$/.test(body.ceiling)
  ) {
    throw new BadRequest('ceiling must be a multiple of GRI such as "1.2"');
  }
  const policy = {
    budgetUsdg: parseAmount(body.budgetUsdg, "budgetUsdg"),
    perJobUsdg: parseAmount(body.perJobUsdg, "perJobUsdg"),
    ceiling: body.ceiling,
    vendors: subset(body.vendors, "vendors", (v) => VENDORS.includes(v)),
    gpus: subset(body.gpus, "gpus", isGpuClass),
  };
  if (toMicro(policy.perJobUsdg) > BETA_PER_JOB_USDG * 1_000_000n) {
    throw new BadRequest(
      `Per job (perJobUsdg) cannot be larger than ${BETA_PER_JOB_USDG} USDG during the beta`,
    );
  }
  if (toMicro(policy.perJobUsdg) > toMicro(policy.budgetUsdg)) {
    throw new BadRequest(
      "Per job (perJobUsdg) cannot be larger than Budget (budgetUsdg)",
    );
  }
  return policy;
}

export function parseAddress(value: unknown): string {
  if (typeof value !== "string" || !isAddress(value, { strict: false }))
    throw new BadRequest("address must be a wallet address");
  return getAddress(value);
}
