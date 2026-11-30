import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { indicatorDigest, serializeLiveIndicator } from "../../server/live-engine-recovery.js";

test("Live publication preserves exact JSON and existing checkpoint digests", () => {
  const fields = { directions: { bullish: { report: [{ time: 123, price: "1.2500", text: "نرخ", timings: [7] }] } } };
  const timings = { bridgeTotalMs: 10, phasesMs: { stage: 9 } };
  const expectedDigest = createHash("sha256").update(JSON.stringify(fields)).digest("hex");
  for (const payload of [fields, { ...fields, timings }, { timings, ...fields }, { ...fields, timings: null }]) {
    assert.deepEqual(serializeLiveIndicator(payload), { output: JSON.stringify(payload), resultDigest: expectedDigest });
    assert.equal(indicatorDigest(payload), expectedDigest);
  }
  assert.equal(serializeLiveIndicator({ timings }).output, JSON.stringify({ timings }));
});
