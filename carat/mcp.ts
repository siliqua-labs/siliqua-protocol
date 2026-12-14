// MCP server over stdio. stdout carries the protocol, so logs go to stderr.

import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import * as z from "zod";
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

serveStdio(() => {
  const server = new McpServer({ name: "gpu-quote", version: "0.1.0" });
  server.registerTool(
    "get_quotes",
    {
      description:
        "Quote GPU rental offers against the GRI index. Read only: nothing is bought. Prices are micro-USD per GPU-hour.",
      inputSchema: z.object({
        gpu: z.enum(["h100", "h200", "b200", "b300", "a100", "4090"]),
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
  return server;
});
