import type { IndexValue } from "./gri.ts";

export const API_BASE = "https://api.siliqua.tech/v1";
export const METHODOLOGY_URL = "https://siliqua.tech/methodology";
export const STATUS_URL = "https://siliqua.tech/status";

export interface Snapshot {
  fetchedAt: number;
  indexes: IndexValue[];
}

export type GriReply =
  | { ok: true; snapshot: Snapshot }
  | { ok: false; error: string };

export const GET_SNAPSHOT = "trutina:get-snapshot";
