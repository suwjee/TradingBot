import assert from "node:assert/strict";
import test from "node:test";
import { createRawUpdateGate, rawApplyPaused } from "../../server/raw-update-gate.js";

test("overlapping Applies hold the same RAW until both have released it", async () => {
  const gate = createRawUpdateGate();
  const current = new AbortController();
  const other = new AbortController();
  const finishCurrent = gate.startUpdate("selected", current);
  const finishOther = gate.startUpdate("other", other);

  const first = gate.pause("selected");
  const second = gate.pause("selected");
  assert.equal(current.signal.reason, rawApplyPaused);
  assert.equal(other.signal.aborted, false);
  assert.equal(gate.isPaused("other"), false);
  assert.equal(first.drained, second.drained);
  assert.equal(gate.isUpdating("selected"), true);
  finishCurrent();
  await first.drained;
  assert.equal(gate.isUpdating("selected"), false);

  first.release();
  assert.equal(gate.isPaused("selected"), true);
  second.release();
  assert.equal(gate.isPaused("selected"), false);
  finishOther();
  assert.equal(gate.hasUpdates(), false);
});

test("Apply drains both the Live write and independently running Full verification", async () => {
  const gate = createRawUpdateGate();
  const live = new AbortController();
  const verify = new AbortController();
  const finishLive = gate.startUpdate("chart", live);
  const finishVerify = gate.startUpdate("chart", verify, true);
  const pause = gate.pause("chart");
  assert.equal(live.signal.reason, rawApplyPaused);
  assert.equal(verify.signal.reason, rawApplyPaused);
  let drained = false;
  void pause.drained.then(() => { drained = true; });
  finishLive();
  await Promise.resolve();
  assert.equal(drained, false);
  finishVerify();
  await pause.drained;
  pause.release();
  assert.equal(gate.isPaused("chart"), false);
});
