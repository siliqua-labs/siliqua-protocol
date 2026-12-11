import pg from "pg";
import { oracleChain } from "./chain.ts";
import { oracleEnv } from "./env.ts";
import { relayOnce, unfinalizedSlots } from "./relayer.ts";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

const env = oracleEnv();
const relayerKey = requireEnv("RELAYER_PRIVATE_KEY");
if (!/^0x[0-9a-fA-F]{64}$/.test(relayerKey)) {
  throw new Error("RELAYER_PRIVATE_KEY must be 32 bytes of hex");
}
const intervalSeconds = Number(process.env.RELAYER_INTERVAL_SECONDS ?? 30);
if (!Number.isInteger(intervalSeconds) || intervalSeconds <= 0) {
  throw new Error("RELAYER_INTERVAL_SECONDS must be a positive integer");
}

const backupDelaySeconds = Number(
  process.env.RELAYER_BACKUP_DELAY_SECONDS ?? 0,
);
if (!Number.isInteger(backupDelaySeconds) || backupDelaySeconds < 0) {
  throw new Error(
    "RELAYER_BACKUP_DELAY_SECONDS must be zero or a positive integer",
  );
}

const pool = new pg.Pool({
  connectionString: requireEnv("DATABASE_URL"),
  max: 2,
});
const chain = oracleChain({
  rpcUrl: requireEnv("RPC_URL"),
  chainId: env.chainId,
  oracle: env.oracle,
  relayerKey: relayerKey as `0x${string}`,
});
const config = {
  expectedOperators: env.operators.length,
  backupDelaySeconds,
  now: () => Math.floor(Date.now() / 1000),
};

function emit(level: string, message: string, fields: object = {}): void {
  const line = JSON.stringify({ level, message, ...fields });
  if (level === "info") console.info(line);
  else if (level === "warn") console.warn(line);
  else console.error(line);
}
const log = {
  info: (fields: object, message: string) => emit("info", message, fields),
  warn: (fields: object, message: string) => emit("warn", message, fields),
};
const checked = new Set<string>();
// Its query returns every slot of the last two days, so it must not run on every pass.
const UNFINALIZED_CHECK_SECONDS = 600;
let nextUnfinalizedCheck = 0;

for (;;) {
  try {
    await relayOnce(pool, chain, config, log);
    if (config.now() >= nextUnfinalizedCheck) {
      const missing = await unfinalizedSlots(
        pool,
        chain,
        config.now(),
        checked,
      );
      for (const slot of missing) {
        emit("error", "slot not finalized after its late window", {
          indexId: slot.indexId,
          timestamp: String(slot.timestamp),
        });
      }
      nextUnfinalizedCheck = config.now() + UNFINALIZED_CHECK_SECONDS;
    }
  } catch (error) {
    emit("error", "relayer pass failed", {
      error: error instanceof Error ? error.message : String(error),
    });
  }
  await new Promise((resolve) => setTimeout(resolve, intervalSeconds * 1000));
}
