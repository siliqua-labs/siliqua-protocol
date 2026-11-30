import assert from "node:assert/strict";
import { test } from "node:test";
import { FLOW, flowRibbons } from "./narrativeFlow.ts";

test("ribbons split the mouth and the bar in proportion to the shares", () => {
  const ribbons = flowRibbons(["A", "OTHER"], { A: 2500, OTHER: 7500 });
  assert.deepEqual(
    ribbons.map((r) => r.name),
    ["A", "OTHER"],
  );
  // 425 is the left edge of the mouth; a quarter of it ends at 462.5.
  assert.equal(
    ribbons[0]?.path,
    "M425 0C425 55 0 55 0 110H250C250 55 462.5 55 462.5 0Z",
  );
  assert.equal(ribbons[0]?.spine, "M443.8 0C443.8 55 125 55 125 110");
  assert.ok(ribbons[1]?.path.includes(`H${FLOW.width}`));
});

test("a day with no shares draws nothing", () => {
  assert.deepEqual(flowRibbons(["A"], { A: 0 }), []);
});
