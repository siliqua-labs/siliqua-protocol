import assert from "node:assert/strict";
import { test } from "node:test";
import { openSessions } from "./session.ts";

const owner = "0x1111111111111111111111111111111111111111";

test("ETH leaves only by the owner, as a plain transfer", async () => {
  const calls: any[] = [];
  const send = (async (_url: string, init: RequestInit) => {
    const { method, params } = JSON.parse(String(init.body));
    if (method === "wallet_prepareCalls") calls.push(params[0].calls[0]);
    return Response.json({ result: { accountAddress: owner } });
  }) as typeof fetch;
  const sessions = openSessions("key", send);

  await sessions.prepare({ owner, to: owner, amountWei: "1000" });
  assert.deepEqual(calls, [{ to: owner, data: "0x", value: "0x3e8" }]);
  await assert.rejects(
    sessions.prepare({
      owner,
      to: owner,
      amountWei: "1000",
      session: { id: "0x01", authorization: "0x02" },
    }),
    /only the owner/,
  );
  await assert.rejects(
    sessions.prepare({ owner, to: owner, amountWei: "0" }),
    /positive whole number/,
  );
  assert.equal(calls.length, 1);
});

test("revoking removes a session in use and burns the nonce of an unused one", async () => {
  let calls: { to: string; data: string }[] = [];
  const send = (async (url: string, init: RequestInit) => {
    const { method, params } = JSON.parse(String(init.body));
    // Session 2 is installed, 1 is not; the next one would be number 3.
    if (method === "eth_call") {
      const installed = params[0].data.includes("00000002");
      return Response.json({
        result: `0x${"0".repeat(63)}2${"0".repeat(63)}${installed ? 1 : 0}`,
      });
    }
    if (method === "wallet_createSession")
      return Response.json({
        result: {
          sessionId: "0x01",
          signatureRequest: {
            data: { message: { nonce: `0x302${"0".repeat(16)}` } },
          },
        },
      });
    if (method === "wallet_prepareCalls") calls = params[0].calls;
    return Response.json({ result: { accountAddress: owner } });
  }) as typeof fetch;

  await openSessions("key", send).revoke({ owner });
  assert.equal(calls.length, 2);
  assert.equal(calls[0]!.to, owner);
  assert.match(calls[1]!.data, /^0x0bd28e3b0+102$/);
});
