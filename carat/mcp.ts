// MCP server over stdio. stdout carries the protocol, so logs go to stderr.

import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import * as z from "zod";
import { agentFromEnv } from "./agent.ts";
import { getQuote, parseRequest } from "./service.ts";
import { openStore } from "./store.ts";

// With QUOTE_TOKEN set, the owner's policy is applied to every quote.
async function ownPolicy() {
  const token = process.env.QUOTE_TOKEN;
  if (!token) return undefined;
  const url = process.env.CARAT_DATABASE_URL;
  if (!url) throw new Error("QUOTE_TOKEN needs CARAT_DATABASE_URL");
  const store = openStore(url);
  try {
    const accountId = await store.accountId(token);
    if (accountId === undefined)
      throw new Error("QUOTE_TOKEN is not a live session");
    return await store.policy(accountId);
  } finally {
    await store.close();
  }
}

const agent = agentFromEnv();
const gpuClass = z.enum(["h100", "h200", "b200", "b300", "a100", "4090"]);
const answer = async (work: Promise<unknown>) => ({
  content: [{ type: "text" as const, text: JSON.stringify(await work) }],
});

serveStdio(() => {
  const server = new McpServer({ name: "gpu-quote", version: "0.2.0" });
  server.registerTool(
    "get_quotes",
    {
      description:
        "Quote GPU rental offers against the GRI index. Read only: nothing is bought. Prices are micro-USD per GPU-hour.",
      inputSchema: z.object({
        gpu: gpuClass,
        ceiling: z
          .string()
          .optional()
          .describe(
            "Highest acceptable price as a multiple of GRI, default 1.2",
          ),
        hours: z.number().int().min(1).max(9999).optional(),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ gpu, ceiling, hours }) => ({
      content: [
        {
          type: "text",
          text: await getQuote(
            parseRequest(gpu, ceiling, hours?.toString()),
            await ownPolicy(),
          ),
        },
      ],
    }),
  );
  if (!agent) return server;
  const rental = {
    inputSchema: z.object({
      gpu: gpuClass,
      hours: z.number().int().min(1).max(24),
      sshKey: z
        .string()
        .describe("Public SSH key allowed on the machine, the .pub line"),
    }),
    annotations: { destructiveHint: true },
  };
  server.registerTool(
    "route",
    {
      description:
        "Rent the best GPU offer under the owner's rules in one call and pay for it in USDG from the agent wallet. This spends real money that cannot be taken back. With no offer under the rules it returns the best quote and buys nothing. On an error, call list_rentals before trying again.",
      ...rental,
    },
    async (wanted) => answer(agent.route(wanted)),
  );
  // Kept for one release for agents that already call it.
  server.registerTool(
    "rent_gpu",
    {
      description: "Old name of route; use route. Spends real money.",
      ...rental,
    },
    async (wanted) => answer(agent.rent(wanted)),
  );
  server.registerTool(
    "receipt",
    {
      description:
        "Receipts of finished rentals: vendor, GPU, seconds, USDG paid, the fee, and the price against GRI at the start.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true },
    },
    async () => answer(agent.receipts()),
  );
  server.registerTool(
    "list_rentals",
    {
      description:
        "Running rentals with SSH access, receipts, the owner's rules and what is left of the budget.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true },
    },
    async () => answer(agent.status()),
  );
  server.registerTool(
    "stop_rental",
    {
      description:
        "Stop a running rental. Time already paid for is not refunded to the wallet.",
      inputSchema: z.object({ jobId: z.number().int().positive() }),
      annotations: { destructiveHint: true },
    },
    async ({ jobId }) => answer(agent.stop(jobId)),
  );
  return server;
});
