import assert from "node:assert/strict";
import { test } from "node:test";
import { platformShares } from "./platformShare.ts";

test("shares are each platform's part of all posts, rounded down", () => {
  assert.deepEqual(
    platformShares([{ posts: 2 }, { posts: 1 }]).map((p) => p.shareBps),
    [6666, 3333],
  );
});

test("no posts give no share", () => {
  assert.deepEqual(platformShares([{ posts: 0 }]), [{ posts: 0, shareBps: 0 }]);
});
