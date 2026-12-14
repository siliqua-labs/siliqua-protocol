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
  const server = new McpServer({ name: "gpu-quote", version: "0.1.0" });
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
  server.registerTool(
    "rent_gpu",
    {
      description:
        "Rent a GPU now and pay for it in USDG from the agent wallet, within the owner's rules. This spends real money that cannot be taken back. On an error, call list_rentals before trying again.",
      inputSchema: z.object({
        gpu: gpuClass,
        hours: z.number().int().min(1).max(24),
        sshKey: z
          .string()
          .describe("Public SSH key allowed on the machine, the .pub line"),
      }),
      annotations: { destructiveHint: true },
    },
    async (wanted) => answer(agent.rent(wanted)),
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
