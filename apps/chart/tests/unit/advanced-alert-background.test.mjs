import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createAdvancedAlertBackground } from "../../server/advanced-alert-background.js";

test("background cache observations persist only new scoped rule matches", { timeout: 15_000 }, async () => {
  const cacheRoot = await fs.mkdtemp(path.join(os.tmpdir(), "advanced-alert-test-"));
  const chartId = "d8b9d091-945f-4a8d-8a1a-52e7ff93a1a7", cacheId = "a".repeat(32);
  const tail = Math.floor(Date.now() / 1000) - 30;
  const scope = { chartId, cacheId, timeframe: 1, chartTimeframe: 1, direction: "bullish", chartName: "TEST:ALERT" };
  const rule = { id: "alert", name: "Alert", enabled: true, sound: false, seconds: 3, scope,
    tone: "beacon", playback: "unlimited", message: "Check the latest confirmation",
    steps: [{ behavior: "s", action: "verify" }, { behavior: "a", action: "verify" }], operators: ["OR"] };
  let rules = [rule], raw = { chartId, id: "raw.json", broker: "TEST", symbol: "ALERT", to: tail, metadata: { dataSha256: "old" } };
  let metadata = { ...scope, calculationId: "seed", to: tail };
  const sourceRevision = () => ({ sourceFingerprint: "source", workerFingerprint: "worker" });
  const proof = (tabId, sha = raw.metadata.dataSha256, to = raw.to) => ({ chartId, cacheId, tabId, rawSha256: sha,
    to, request: scope, workerFingerprint: "worker" });
  const output = to => ({ timeframe: 1, directions: { bullish: { aZones: [
    { sourceTime: tail - 10, reactionBreakTime: tail - 5 },
    ...(to > tail ? [{ sourceTime: tail + 1, reactionBreakTime: to }] : []),
  ] } } });
  const calls = [];
  const fetcher = async (url, options) => {
    const parsed = new URL(url, "http://localhost");
    if (parsed.pathname === "/api/candle-files/realtime") {
      if (raw.to === tail) raw = { ...raw, to: tail + 5, metadata: { dataSha256: "new" } };
      return Response.json({ file: raw, candles: [], verification: { status: "verified" } });
    }
    if (parsed.pathname === "/api/reactions/cached") {
      const tabId = parsed.searchParams.get("tabId");
      return Response.json({ snapshot: { calculation: metadata }, payload: output(metadata.to),
        sourceFingerprint: "source", proof: proof(tabId, metadata.to === tail ? "old" : "new", metadata.to) });
    }
    if (parsed.pathname === "/api/reactions/release") return new Response(null, { status: 204 });
    assert.equal(parsed.pathname, "/api/reactions/continue");
    const request = JSON.parse(options.body);
    calls.push(request);
    metadata = { ...metadata, to: raw.to, calculationId: "continued" };
    return Response.json(output(raw.to), { headers: {
      "X-QG-Live-Proof": JSON.stringify(proof(request.tabId)), "X-QG-Source-Fingerprint": "source",
      "X-QG-Live-Session": "1".repeat(32), "X-QG-Calculation-Id": "continued",
    } });
  };
  const args = { cacheRoot, readPreferences: () => ({ "alert-rules": rules, "realtime-default": { intervalMs: 1000 } }),
    getChart: id => id === chartId ? raw : null, getCache: () => metadata, isAppend: () => true, rawSeconds: () => 1,
    sourceRevision, fetcher };
  const background = createAdvancedAlertBackground(args);
  try {
    background.start();
    const deadline = Date.now() + 8000;
    while (!background.state(0).events.length && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 50));
    const state = background.state(0);
    assert.equal(state.events.length, 1);
    assert.equal(state.events[0].ruleId, rule.id);
    assert.equal(state.events[0].ruleName, rule.name);
    assert.equal(state.events[0].message, rule.message);
    assert.equal(state.events[0].tone, rule.tone);
    assert.equal(state.events[0].playback, rule.playback);
    assert.deepEqual(state.events[0].scope, scope);
    assert.equal(state.events[0].time, tail + 5);
    assert.equal(state.events[0].events[0].label, "Bullish A");
    assert.equal(state.events[0].events[0].step, 2);
    assert.equal(state.events[0].events[0].sourceTime, tail + 1);
    assert.equal(state.events[0].events[0].action, "verify");
    assert.ok(calls.length > 0);
    assert.ok(calls.every(request => request.proof.cacheId === cacheId && request.chartId === chartId));
    assert.deepEqual(background.state(state.cursor).events, []);
    rules = [{ ...rule, enabled: false }];
    background.stop();
    const restored = createAdvancedAlertBackground(args);
    try { assert.deepEqual(restored.state(0).events, state.events); }
    finally { restored.stop(); }
  } finally {
    background.stop();
    await fs.rm(cacheRoot, { recursive: true, force: true });
  }
});
