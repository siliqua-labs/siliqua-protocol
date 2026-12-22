import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { shadowBoardFromEnv, toleranceFromEnv } from "./env.ts";

const original = process.env.ORACLE_TOLERANCE_BPS;
afterEach(() => {
  if (original === undefined) delete process.env.ORACLE_TOLERANCE_BPS;
  else process.env.ORACLE_TOLERANCE_BPS = original;
});

test("an unset or empty tolerance means not configured, never zero", () => {
  delete process.env.ORACLE_TOLERANCE_BPS;
  assert.equal(toleranceFromEnv(), undefined);
  process.env.ORACLE_TOLERANCE_BPS = "";
  assert.equal(toleranceFromEnv(), undefined);
});

test("a valid tolerance is returned and a bad one fails loudly", () => {
  process.env.ORACLE_TOLERANCE_BPS = "100";
  assert.equal(toleranceFromEnv(), 100);
  process.env.ORACLE_TOLERANCE_BPS = "0";
  assert.equal(toleranceFromEnv(), 0);
  process.env.ORACLE_TOLERANCE_BPS = "20000";
  assert.throws(() => toleranceFromEnv(), /0\.\.10000/);
  process.env.ORACLE_TOLERANCE_BPS = "abc";
  assert.throws(() => toleranceFromEnv(), /0\.\.10000/);
});

test("the shadow board is off without SHADOW_OPERATORS and needs the oracle when on", () => {
  const saved = { ...process.env };
  try {
    delete process.env.SHADOW_OPERATORS;
    assert.equal(shadowBoardFromEnv(), undefined);

    process.env.SHADOW_OPERATORS = "0x00000000000000000000000000000000000000aa";
    delete process.env.CHAIN_ID;
    assert.throws(() => shadowBoardFromEnv(), /CHAIN_ID is required/);

    process.env.CHAIN_ID = "31337";
    process.env.ORACLE_ADDRESS = "0x5fbdb2315678afecb367f032d93f642f64180aa3";
    const config = shadowBoardFromEnv();
    assert.equal(config?.domain.chainId, 31337);
    assert.equal(config?.operators.size, 1);

    process.env.SHADOW_OPERATORS = "not-an-address";
    assert.throws(() => shadowBoardFromEnv(), /not an address/);
  } finally {
    process.env = saved;
  }
});
