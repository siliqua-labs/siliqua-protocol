import assert from "node:assert/strict";
import { test } from "node:test";
import { isTeamOperator, operatorRunBy, sortOperators } from "./operators.ts";

const TEAM = "0x7a324b340Da9ea8c3EcF8F40e2E057CE4c7C9D62";
const BELL = "0x775005Ee410EcDfB0D3bAAEA1eb6d66C9928EB19";
const UNKNOWN = `0x${"0".repeat(39)}1`;

test("an operator is named whatever the case of its address", () => {
  assert.equal(operatorRunBy(BELL), "Bell");
  assert.equal(operatorRunBy(BELL.toLowerCase()), "Bell");
  assert.equal(isTeamOperator(TEAM), true);
  assert.equal(isTeamOperator(BELL), false);
});

test("an address we have not named gets no name and is not ours", () => {
  assert.equal(operatorRunBy(UNKNOWN), null);
  assert.equal(isTeamOperator(UNKNOWN), false);
});

test("team operators come first and unnamed addresses last", () => {
  const sorted = sortOperators(
    [UNKNOWN, BELL, TEAM].map((address) => ({ address })),
  );
  assert.deepEqual(
    sorted.map((o) => o.address),
    [TEAM, BELL, UNKNOWN],
  );
});
