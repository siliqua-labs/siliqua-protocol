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
