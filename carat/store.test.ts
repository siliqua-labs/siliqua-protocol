import assert from "node:assert/strict";
import { test } from "node:test";
import { openJobs } from "./jobs.ts";
import { startingRules } from "./policy.ts";
import { testStore } from "./testing.ts";

test("row level security hides another account's rows, even from a query without a filter", async () => {
  const store = await testStore();
  openJobs(store);
  const mine = await store.account("0xa", "person");
  const other = await store.account("0xb", "person");
  for (const id of [mine, other]) {
    await store.savePolicy(id, startingRules());
    await store.run(
      id,
      "INSERT INTO jobs (account_id, vendor, gpu, status, price_micro, gri_micro, reserved_micro, max_seconds, started_at) VALUES ($1, 'texel', '4090', 'running', 1, 1, 1, 600, 0)",
      [id],
    );
  }
  for (const table of ["jobs", "policies"]) {
    const rows = await store.run(mine, `SELECT account_id FROM ${table}`);
    assert.deepEqual(
      rows.map((r) => r.account_id),
      [mine],
      table,
    );
  }
  assert.equal((await store.run(mine, "SELECT 1 FROM accounts")).length, 1);
  assert.equal((await store.run("server", "SELECT 1 FROM jobs")).length, 2);
  // Nothing set, nothing visible.
  assert.equal((await store.run(0, "SELECT 1 FROM jobs")).length, 0);
  assert.equal(
    (
      await store.run(
        mine,
        "UPDATE jobs SET status = 'done' WHERE account_id = $1 RETURNING id",
        [other],
      )
    ).length,
    0,
  );
  await assert.rejects(
    store
      .savePolicy(mine, startingRules())
      .then(() =>
        store.run(
          mine,
          "INSERT INTO stopped_accounts (account_id) VALUES ($1)",
          [other],
        ),
      ),
    /row-level security/,
  );
  await assert.rejects(store.run(mine, "DROP TABLE jobs"), /must be owner/);
});
