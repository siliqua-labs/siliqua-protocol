import assert from "node:assert/strict";
import { test } from "node:test";
import { silqToken } from "./silqToken.ts";

// Any well-formed address; not a real contract.
const ADDRESS = "0x1111111111111111111111111111111111111111";

test("nothing is shown until the address is configured", () => {
  assert.equal(silqToken({ CHAIN_ENV: "mainnet" }), null);
  assert.equal(silqToken({ SILQ_TOKEN_ADDRESS: " " }), null);
});

test("links to the token page of the configured chain", () => {
  const token = silqToken({
    SILQ_TOKEN_ADDRESS: ` ${ADDRESS} `,
    CHAIN_ENV: "mainnet",
  });
  assert.equal(token?.address, ADDRESS);
  assert.match(token?.href ?? "", new RegExp(`^https://.+/token/${ADDRESS}$`));
});

test("a bad address or an unknown chain fails", () => {
  assert.throws(
    () => silqToken({ SILQ_TOKEN_ADDRESS: "0x12", CHAIN_ENV: "mainnet" }),
    /not a valid address/,
  );
  assert.throws(
    () => silqToken({ SILQ_TOKEN_ADDRESS: ADDRESS }),
    /needs CHAIN_ENV/,
  );
});
