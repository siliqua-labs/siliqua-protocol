// Stands in for the vendors until a real adapter exists. Rents nothing and pays nothing.
import { randomBytes } from "node:crypto";
import type { Vendor } from "./jobs.ts";

export const demoVendors: Vendor[] = (["texel", "tensorgrid"] as const).map(
  (name) => ({
    name,
    start: async () => ({
      instanceId: `demo-${randomBytes(4).toString("hex")}`,
    }),
    stop: async () => {},
  }),
);
