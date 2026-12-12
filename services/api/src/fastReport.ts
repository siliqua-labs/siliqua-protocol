import {
  type Address,
  type Hex,
  isHex,
  recoverTypedDataAddress,
  size,
} from "viem";
import {
  assertCanonical,
  type OracleDomain,
  ReportRejected,
} from "./report.ts";

// A fast value is not an hourly report. It has its own type name and an observedAt instead of a
// slot, so a fast signature can never be replayed as a report for SiliquaOracle.report().
export const fastReportTypes = {
  FastReport: [
    { name: "indexId", type: "bytes32" },
    { name: "observedAt", type: "uint64" },
    { name: "value", type: "uint256" },
    { name: "sources", type: "uint8" },
    { name: "methodologyVersion", type: "uint32" },
  ],
} as const;

export type FastReport = {
  indexId: Hex;
  observedAt: bigint;
  value: bigint;
  sources: number;
  methodologyVersion: number;
};

export type SignedFastReport = { report: FastReport; signature: Hex };

const MAX_VALUE = 2n ** 128n - 1n;
const UINT64_MAX = 2n ** 64n - 1n;
const UINT32_MAX = 2 ** 32 - 1;

function decimal(raw: unknown, field: string): bigint {
  if (typeof raw !== "string" || !/^\d{1,78}$/.test(raw)) {
    throw new ReportRejected(
      "bad_field",
      `${field} must be a decimal string of digits`,
    );
  }
  return BigInt(raw);
}

function bounded(raw: unknown, field: string, max: number): number {
  if (!Number.isInteger(raw) || (raw as number) < 0 || (raw as number) > max) {
    throw new ReportRejected(
      "bad_field",
      `${field} must be an integer in 0..${max}`,
    );
  }
  return raw as number;
}

export function parseSignedFastReport(raw: unknown): SignedFastReport {
  if (typeof raw !== "object" || raw === null) {
    throw new ReportRejected("bad_field", "report entry must be an object");
  }
  const entry = raw as Record<string, unknown>;
  const body = entry.report as Record<string, unknown> | undefined;
  if (typeof body !== "object" || body === null) {
    throw new ReportRejected("bad_field", "report is required");
  }
  const indexId = body.indexId;
  if (typeof indexId !== "string" || !isHex(indexId) || size(indexId) !== 32) {
    throw new ReportRejected("bad_field", "indexId must be 32 bytes of hex");
  }
  const observedAt = decimal(body.observedAt, "observedAt");
  const value = decimal(body.value, "value");
  if (observedAt === 0n || observedAt > UINT64_MAX) {
    throw new ReportRejected("bad_field", "observedAt out of range");
  }
  if (value === 0n || value > MAX_VALUE) {
    throw new ReportRejected("bad_field", "value must be in 1..2^128-1");
  }
  const signature = entry.signature;
  if (
    typeof signature !== "string" ||
    !isHex(signature) ||
    size(signature) !== 65
  ) {
    throw new ReportRejected("bad_signature", "signature must be 65 bytes");
  }
  return {
    report: {
      indexId: indexId.toLowerCase() as Hex,
      observedAt,
      value,
      sources: bounded(body.sources, "sources", 255),
      methodologyVersion: bounded(
        body.methodologyVersion,
        "methodologyVersion",
        UINT32_MAX,
      ),
    },
    signature: signature.toLowerCase() as Hex,
  };
}

export async function fastSignerOf(
  domain: OracleDomain,
  signed: SignedFastReport,
): Promise<Address> {
  assertCanonical(signed.signature);
  try {
    const signer = await recoverTypedDataAddress({
      domain: {
        name: "SiliquaOracle",
        version: "1",
        chainId: domain.chainId,
        verifyingContract: domain.oracle,
      },
      types: fastReportTypes,
      primaryType: "FastReport",
      message: signed.report,
      signature: signed.signature,
    });
    return signer.toLowerCase() as Address;
  } catch (cause) {
    throw new ReportRejected(
      "bad_signature",
      `signature does not recover: ${cause instanceof Error ? cause.message : String(cause)}`,
    );
  }
}
