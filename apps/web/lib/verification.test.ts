import assert from "node:assert/strict";
import { test } from "node:test";
import {
  blockscoutResult,
  blockscoutWithConfirmed,
  describeVerification,
  sourcifyResult,
} from "./verification.ts";

test("sourcify: a match is verified, a null match or 404 is not", () => {
  assert.equal(sourcifyResult(200, { match: "match" }), "verified");
  assert.equal(sourcifyResult(200, { match: "exact_match" }), "verified");
  assert.equal(sourcifyResult(200, { match: null }), "not verified");
  assert.equal(sourcifyResult(404, null), "not verified");
  assert.equal(sourcifyResult(503, null), "unknown");
});

test("blockscout: partial is reported as partial, not as full", () => {
  assert.equal(
    blockscoutResult(200, { is_verified: true, is_fully_verified: false }),
    "partial",
  );
  assert.equal(
    blockscoutResult(200, { is_verified: true, is_fully_verified: true }),
    "verified",
  );
  assert.equal(blockscoutResult(200, { is_verified: false }), "not verified");
  assert.equal(blockscoutResult(504, null), "unknown");
});

test("the line names every place the source is verified", () => {
  assert.equal(
    describeVerification([
      { verifier: "Sourcify", result: "verified" },
      { verifier: "Blockscout", result: "unknown" },
    ]),
    "verified on Sourcify",
  );
  assert.equal(
    describeVerification([
      { verifier: "Sourcify", result: "not verified" },
      { verifier: "Blockscout", result: "partial" },
    ]),
    "verified on Blockscout (partial)",
  );
  assert.equal(
    describeVerification([
      { verifier: "Sourcify", result: "not verified" },
      { verifier: "Blockscout", result: "not verified" },
    ]),
    "not verified",
  );
  assert.equal(
    describeVerification([
      { verifier: "Sourcify", result: "not verified" },
      { verifier: "Blockscout", result: "unknown" },
    ]),
    "unknown, check the explorer",
  );
});

test("a Blockscout check that cannot be read uses the hand-confirmed list on mainnet only", () => {
  const factory = "0xF3696C79C40F8c3A2D1197CE8F9e0b64C04cE4Bd";
  assert.equal(
    blockscoutWithConfirmed("unknown", "mainnet", factory.toLowerCase()),
    "verified",
  );
  assert.equal(
    blockscoutWithConfirmed("unknown", "testnet", factory),
    "unknown",
  );
  assert.equal(
    blockscoutWithConfirmed(
      "unknown",
      "mainnet",
      "0x0000000000000000000000000000000000000001",
    ),
    "unknown",
  );
  assert.equal(
    blockscoutWithConfirmed("not verified", "mainnet", factory),
    "not verified",
  );
  assert.equal(
    blockscoutWithConfirmed("partial", "mainnet", factory),
    "partial",
  );
});
