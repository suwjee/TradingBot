import assert from "node:assert/strict";
import test from "node:test";
import { advancePriceRules, uniquePriceAlertName } from "../../src/features/alerts/price-rules.js";

const rule = { id: "alert", enabled: true, expiresAt: null, armedAfter: 10, lastTriggeredAt: null,
  repeat: "every", price: 100 };
const candles = [99, 100, 99, 101, 100, 99, 101].map((close, index) => ({ time: 10 + index * 5, close }));

test("price alert names and subsequent copies are unique regardless of case", () => {
  assert.equal(uniquePriceAlertName(["ALERT-1", "alert-3"]), "alert-2");
  assert.equal(uniquePriceAlertName(["alert-1", "ALERT-1 - COPY"], "alert-1"), "alert-1 - copy 2");
  assert.equal(uniquePriceAlertName([], "a".repeat(80)).length, 80);
});

test("price alerts cross strictly in either direction, including saved directional alerts", () => {
  const results = advancePriceRules([rule, { ...rule, id: "once", repeat: "once", condition: "above" },
    { ...rule, id: "down", condition: "below" }], candles, { after: 10, now: 45, timeframe: 5 });
  assert.deepEqual(results.triggered.map(({ rule, candle }) => [rule.id, candle.time]), [
    ["alert", 25], ["once", 25], ["down", 25], ["alert", 35], ["down", 35], ["alert", 40], ["down", 40],
  ]);
  assert.equal(results.rules[1].enabled, false);
  assert.equal(results.rules[0].enabled, true);
  assert.equal(advancePriceRules(results.rules, candles, { after: 35, now: 45, timeframe: 5 }).triggered.length, 0);
});

test("a legacy upward-only alert can trigger once on a downward crossing", () => {
  const saved = { ...rule, repeat: "once", condition: "above", armedAfter: 25 };
  const result = advancePriceRules([saved], candles, { after: 25, now: 45, timeframe: 5 });
  assert.deepEqual(result.triggered.map(({ candle }) => candle.time), [35]);
  assert.equal(result.rules[0].enabled, false);
});

test("price alerts skip expired, unclosed, disabled and historical candles", () => {
  assert.deepEqual(advancePriceRules([
    { ...rule, expiresAt: 27 }, { ...rule, enabled: false }, { ...rule, armedAfter: 25 }, rule,
  ], candles, { after: 20, now: 29, timeframe: 5 }).triggered, []);
  const result = advancePriceRules([{ ...rule, armedAfter: 25 }], candles,
    { after: 25, now: 45, timeframe: 5 });
  assert.deepEqual(result.triggered.map(({ candle }) => candle.time), [35, 40]);
});
