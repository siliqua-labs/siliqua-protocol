import { chains } from "@siliqua/chain";

export type Verification = "verified" | "partial" | "not verified" | "unknown";
export type Verifier = "Sourcify" | "Blockscout";
export type VerifierResult = { verifier: Verifier; result: Verification };

const SOURCIFY = "https://sourcify.dev/server/v2/contract";

// Blockscout answers server requests with a Cloudflare challenge (HTTP 403), so its status
// cannot be read here. These mainnet contracts were checked by hand in the explorer on
// 2026-12-02. A later market is not listed until someone verifies it there and adds it.
const CONFIRMED_ON_BLOCKSCOUT = new Set(
  [
    "0xB42CeA618e0fF2B964ED7919aef71B4ac8CA4f35",
    "0x7e5caD996B0c84EFD503A9D13BaD332e13CcdeAe",
    "0x29e27243cB06441427d06bc3b5639496c9F6219c",
    "0xF3696C79C40F8c3A2D1197CE8F9e0b64C04cE4Bd",
    "0x4830f199b24F2b3261bc09eF8Fb875905a643421",
    "0x12ef53b622a5e8ecee3f1ab5284aa9dd91781241",
    "0x3fac2b83f4506f42e6937d335fac269956a26604",
    "0x7b8fe1cab878147477c4873dd9bb3224216ab11f",
    "0xaf83f568e2e5c0087596c8317cfb81306bd9738b",
  ].map((address) => address.toLowerCase()),
);

/** A check that could not be read falls back to the hand-confirmed list; a real answer wins. */
export function blockscoutWithConfirmed(
  result: Verification,
  chainEnv: "testnet" | "mainnet",
  address: string,
): Verification {
  const confirmed =
    chainEnv === "mainnet" &&
    CONFIRMED_ON_BLOCKSCOUT.has(address.toLowerCase());
  return result === "unknown" && confirmed ? "verified" : result;
}

/** Sourcify answers 404, or 200 with a null match, for a contract it has never verified. */
export function sourcifyResult(
  status: number,
  body: { match?: string | null } | null,
): Verification {
  if (status === 404) return "not verified";
  if (status !== 200 || !body) return "unknown";
  if (body.match === "match" || body.match === "exact_match") return "verified";
  return body.match === null || body.match === undefined
    ? "not verified"
    : "unknown";
}

/** A partial match is the best a build with bytecode hash none can get on Blockscout. */
export function blockscoutResult(
  status: number,
  body: {
    is_verified?: boolean | null;
    is_fully_verified?: boolean | null;
  } | null,
): Verification {
  if (status === 404) return "not verified";
  if (status !== 200 || !body) return "unknown";
  if (body.is_fully_verified) return "verified";
  return body.is_verified ? "partial" : "not verified";
}

async function check(
  url: string,
  label: string,
  parse: (status: number, body: never) => Verification,
): Promise<Verification> {
  try {
    const res = await fetch(url, {
      next: { revalidate: 600 },
      signal: AbortSignal.timeout(8000),
    });
    const body = res.ok ? await res.json() : null;
    return parse(res.status, body as never);
  } catch (error) {
    console.error(`${label} check failed for ${url}`, error);
    return "unknown";
  }
}

export async function verificationFor(
  chainEnv: "testnet" | "mainnet",
  address: string,
): Promise<VerifierResult[]> {
  const chain = chains[chainEnv];
  const [sourcify, blockscout] = await Promise.all([
    check(
      `${SOURCIFY}/${chain.chainId.value}/${address}`,
      "sourcify",
      sourcifyResult,
    ),
    check(
      `${chain.explorerUrl.value}/api/v2/smart-contracts/${address}`,
      "blockscout",
      blockscoutResult,
    ),
  ]);
  return [
    { verifier: "Sourcify", result: sourcify },
    {
      verifier: "Blockscout",
      result: blockscoutWithConfirmed(blockscout, chainEnv, address),
    },
  ];
}

/** One line for the table: what is verified where, or why that is not known. */
export function describeVerification(results: VerifierResult[]): string {
  const good = results
    .filter((r) => r.result === "verified" || r.result === "partial")
    .map((r) =>
      r.result === "partial" ? `${r.verifier} (partial)` : r.verifier,
    );
  if (good.length > 0) return `verified on ${good.join(", ")}`;
  if (results.some((r) => r.result === "unknown"))
    return "unknown, check the explorer";
  return "not verified";
}
