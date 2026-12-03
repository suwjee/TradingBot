import test from "node:test";
import assert from "node:assert/strict";

import { MIN_SAFE_BAR_SPACING, zoomOutCapacityGain } from "../../src/chart/zoom-config.js";

test("minimum bar spacing allows two to three times the previous 0.05px viewport span", () => {
  assert.ok(Number.isFinite(MIN_SAFE_BAR_SPACING) && MIN_SAFE_BAR_SPACING > 0);
  const gain = zoomOutCapacityGain(0.05, MIN_SAFE_BAR_SPACING);
  assert.ok(gain >= 2 && gain <= 3);
});
