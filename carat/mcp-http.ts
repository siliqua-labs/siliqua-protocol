// The hosted MCP server: the same tools as `npx siliqua-carat`, over HTTP, with no local install.
// Each tool calls this Carat server's own API with the caller's token, so the rules, limits and
// rate limits are the ones every other caller meets. Without a token only quotes are offered.
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";

const gpuClass = z.enum(["h100", "h200", "b200", "b300", "a100", "4090"]);

export function openMcpHttp(api: string, send = fetch) {
  return createMcpHandler((ctx) => {
    const auth = ctx.requestInfo?.headers.get("authorization") ?? undefined;
    async function call(path: string, method = "GET", body?: object) {
      const response = await send(api + path, {
        method,
        headers: {
          ...(auth && { authorization: auth }),
          ...(body && { "content-type": "application/json" }),
        },
        body: body && JSON.stringify(body),
        // A route may wait for the session to pay the wallet and for the vendor to start.
        signal: AbortSignal.timeout(150_000),
      });
      const data = await response.json().catch(() => {
        throw new Error(
          `${path}: answered ${response.status} without a reason`,
        );
      });
      if (!response.ok)
        throw new Error(`${path}: ${data.error ?? response.status}`);
      return data;
    }
    const answer = async (work: Promise<unknown>) => ({
      content: [{ type: "text" as const, text: JSON.stringify(await work) }],
    });

    const server = new McpServer({ name: "carat", version: "0.2.0" });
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
      ({ gpu, ceiling, hours }) =>
        answer(
          call(
            `/quotes?${new URLSearchParams({
              gpu,
              ...(ceiling && { ceiling }),
              ...(hours && { hours: String(hours) }),
            })}`,
          ),
        ),
    );
    if (!auth) return server;

    server.registerTool(
      "route",
      {
        description:
          "Rent the best GPU offer under the owner's rules in one call. Each offer is checked against GRI first, and the next vendor is tried when one cannot take payment. Pays in USDG from the agent wallet and spends real money that cannot be taken back. With no offer under the ceiling it returns the best quote and buys nothing. On an error, call list_rentals before trying again.",
        inputSchema: z.object({
          gpu: gpuClass,
          hours: z.number().int().min(1).max(24),
          sshKey: z
            .string()
            .describe("Public SSH key allowed on the machine, the .pub line"),
        }),
        annotations: { destructiveHint: true },
      },
      (wanted) => answer(call("/route", "POST", wanted)),
    );
    server.registerTool(
      "list_rentals",
      {
        description: "Running rentals and what is left of the budget.",
        inputSchema: z.object({}),
        annotations: { readOnlyHint: true },
      },
      () => answer(call("/jobs")),
    );
    server.registerTool(
      "receipt",
      {
        description:
          "Receipts of finished rentals: vendor, GPU, seconds, USDG paid, the fee, and the price against GRI at the start.",
        inputSchema: z.object({}),
        annotations: { readOnlyHint: true },
      },
      () => answer(call("/receipts")),
    );
    server.registerTool(
      "stop_rental",
      {
        description:
          "Stop a running rental. Time already paid for is not refunded to the wallet.",
        inputSchema: z.object({ jobId: z.number().int().positive() }),
        annotations: { destructiveHint: true },
      },
      ({ jobId }) => answer(call(`/jobs/${jobId}/stop`, "POST", {})),
    );
    return server;
  });
}
