import type { FastifyInstance } from "fastify";

// A route may wait for the session to pay the agent wallet and for the vendor to start.
const WAIT_MS = 150_000;

/**
 * POST /v1/route is the public address of Carat's hosted `route`. Carat checks the token, the
 * owner's rules and the limits; nothing about money is decided here, and nothing is retried.
 */
export function registerRoute(
  app: FastifyInstance,
  caratUrl: string | undefined,
  send = fetch,
): void {
  // The address gets opened in a browser, where "not found" reads as a broken service.
  app.get("/v1/route", async (_request, reply) =>
    reply
      .code(405)
      .header("allow", "POST")
      .send({
        error: {
          code: "method_not_allowed",
          message:
            "Send POST with your agent token. Docs: https://siliqua.tech/carat/docs",
        },
      }),
  );

  app.post("/v1/route", { bodyLimit: 16_384 }, async (request, reply) => {
    const fail = (status: number, code: string, message: string) =>
      reply.code(status).send({ error: { code, message } });
    reply.header("cache-control", "no-store");
    if (!caratUrl) {
      return fail(
        503,
        "route_not_configured",
        "CARAT_API_URL is not set on this deployment",
      );
    }
    const { authorization } = request.headers;
    if (!authorization) {
      return fail(
        401,
        "unauthorized",
        "Send your hosted agent token as a Bearer token",
      );
    }
    const real = request.headers["x-real-ip"];
    let status: number;
    let body: { error?: unknown };
    try {
      const response = await send(`${caratUrl}/route`, {
        method: "POST",
        headers: {
          authorization,
          "content-type": "application/json",
          // Set here, never copied from the caller, so Carat's per-address limit cannot be dodged.
          "cf-connecting-ip": typeof real === "string" ? real : request.ip,
        },
        body: JSON.stringify(request.body ?? null),
        signal: AbortSignal.timeout(WAIT_MS),
      });
      status = response.status;
      body = (await response.json()) as { error?: unknown };
    } catch (error) {
      request.log.error({ err: error }, "route: no answer from Carat");
      // Not 502 or 504: a proxy in front replaces those bodies, and the warning would be lost.
      return fail(
        500,
        "route_unclear",
        "No answer from Carat. A rental may have started: check your rentals before trying again",
      );
    }
    if (status >= 400) return fail(status, "route_refused", String(body.error));
    return reply.code(status).send(body);
  });
}
