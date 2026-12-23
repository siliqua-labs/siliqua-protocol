import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addAlert,
  alertMessage,
  createAlert,
  evaluate,
  MAX_ALERTS,
  removeAlert,
} from "./alerts.ts";
import type { IndexValue } from "./gri.ts";

const NOW = Date.parse("2026-12-23T12:00:00Z");

function index(
  slug: string,
  micro: number,
  overrides?: Partial<IndexValue>,
): IndexValue {
  return {
    slug,
    valueMicroUsd: String(micro),
    updatedAt: "2026-12-23T11:00:00Z",
    status: "LIVE",
    validSources: 7,
    change24hBps: 0,
    trend7d: [],
    ...overrides,
  };
}

test("a below alert fires once when the value reaches the line", () => {
  const alert = createAlert("a", "h100", "below", 4_000_000n, 4_190_000n);
  assert.equal(alert.armed, true);
  const first = evaluate([alert], [index("h100", 3_990_000)], NOW);
  assert.equal(first.fired.length, 1);
  assert.equal(
    alertMessage(first.fired[0] as never),
    "H100 GRI is $3.99, below your $4.00 line",
  );
  const second = evaluate(first.alerts, [index("h100", 3_950_000)], NOW);
  assert.equal(second.fired.length, 0);
});

test("a fired alert re-arms when the value goes back across the line", () => {
  const alert = createAlert("a", "h100", "below", 4_000_000n, 4_190_000n);
  const fired = evaluate([alert], [index("h100", 3_990_000)], NOW);
  const back = evaluate(fired.alerts, [index("h100", 4_100_000)], NOW);
  assert.equal(back.alerts[0]?.armed, true);
  const again = evaluate(back.alerts, [index("h100", 3_900_000)], NOW);
  assert.equal(again.fired.length, 1);
});

test("an above alert fires at or over the line", () => {
  const alert = createAlert("a", "b200", "above", 8_000_000n, 7_990_000n);
  assert.equal(
    evaluate([alert], [index("b200", 7_999_999)], NOW).fired.length,
    0,
  );
  assert.equal(
    evaluate([alert], [index("b200", 8_000_000)], NOW).fired.length,
    1,
  );
});

test("a line already crossed at creation stays quiet until it re-arms", () => {
  const alert = createAlert("a", "h100", "below", 4_000_000n, 3_900_000n);
  assert.equal(alert.armed, false);
  assert.equal(
    evaluate([alert], [index("h100", 3_800_000)], NOW).fired.length,
    0,
  );
});

test("a stale value neither fires nor re-arms", () => {
  const alert = createAlert("a", "h100", "below", 4_000_000n, 4_190_000n);
  const stale = index("h100", 3_000_000, { updatedAt: "2026-12-23T01:00:00Z" });
  const result = evaluate([alert], [stale], NOW);
  assert.equal(result.fired.length, 0);
  assert.equal(result.alerts[0]?.armed, true);
});

test("the list holds at most ten alerts and removes by id", () => {
  let list = [] as ReturnType<typeof createAlert>[];
  for (let i = 0; i < MAX_ALERTS; i++) {
    list = addAlert(
      list,
      createAlert(String(i), "h100", "below", 1_000_000n, null),
    );
  }
  assert.throws(() =>
    addAlert(list, createAlert("x", "h100", "below", 1_000_000n, null)),
  );
  assert.equal(removeAlert(list, "3").length, MAX_ALERTS - 1);
});

test("createAlert rejects a non-positive price", () => {
  assert.throws(() => createAlert("a", "h100", "below", 0n, null));
});
