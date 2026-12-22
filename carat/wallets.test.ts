import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { privateKeyToAccount } from "viem/accounts";
import { testStore } from "./testing.ts";
import { openWallets, parseMasterKey } from "./wallets.ts";

const master = () => randomBytes(32);

test("a created wallet signs as its public address and its key is not stored in the clear", async () => {
  const store = await testStore();
  const wallets = openWallets(store, master());
  const address = await wallets.create("0xOwner");
  const accountId = (await store.idOf(address)) as number;
  const key = await wallets.key(accountId);
  assert.equal(privateKeyToAccount(key).address, address);
  const [row] = await store.run<{ key_enc: string }>(
    "server",
    "SELECT key_enc FROM agent_wallets",
  );
  assert.ok(!row?.key_enc.includes(key.slice(2)));
});

test("an owner gets one wallet, however often it asks", async () => {
  const wallets = openWallets(await testStore(), master());
  assert.equal(
    await wallets.create("0xOwner"),
    await wallets.create("0xowner"),
  );
});

test("a row moved to another account does not open", async () => {
  const store = await testStore();
  const wallets = openWallets(store, master());
  const a = await wallets.create("0xA");
  const b = await wallets.create("0xB");
  const [idA, idB] = [
    (await store.idOf(a)) as number,
    (await store.idOf(b)) as number,
  ];
  await store.run(
    "server",
    "UPDATE agent_wallets SET key_enc = (SELECT key_enc FROM agent_wallets WHERE account_id = $1) WHERE account_id = $2",
    [idA, idB],
  );
  await assert.rejects(wallets.key(idB));
});

test("another master key cannot open the key", async () => {
  const store = await testStore();
  const address = await openWallets(store, master()).create("0xOwner");
  const accountId = (await store.idOf(address)) as number;
  await assert.rejects(openWallets(store, master()).key(accountId));
});

test("the saved session round trips and is sealed too", async () => {
  const store = await testStore();
  const wallets = openWallets(store, master());
  const accountId = (await store.idOf(
    await wallets.create("0xOwner"),
  )) as number;
  assert.equal(await wallets.session(accountId), undefined);
  await wallets.saveSession(accountId, '{"sessionId":"s1"}');
  assert.equal(await wallets.session(accountId), '{"sessionId":"s1"}');
  const [row] = await store.run<{ session_enc: string }>(
    "server",
    "SELECT session_enc FROM agent_wallets",
  );
  assert.ok(!row?.session_enc.includes("sessionId"));
});

test("the master key must be 32 bytes of base64", () => {
  assert.throws(() => parseMasterKey(undefined), /32 bytes/);
  assert.throws(() => parseMasterKey("abcd"), /32 bytes/);
  assert.equal(parseMasterKey(randomBytes(32).toString("base64")).length, 32);
});
