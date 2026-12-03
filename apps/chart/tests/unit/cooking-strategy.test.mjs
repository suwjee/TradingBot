import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { cookingExample, parseCookingStrategy, CookingSyntaxError } from "../../src/features/cooking/strategy.js";

const catalog = JSON.parse(readFileSync(new URL("../../../../engine/bridge/cooking_catalog.json", import.meta.url), "utf8"));
const parse = source => parseCookingStrategy(source, catalog);

test("the Cooking example resolves chronological stages and native candle prices", () => {
  const strategy = parse(cookingExample.replace("sl: a.low,", "sl: a.low, # the comment cannot change the stop"));
  assert.equal(strategy.from, "*");
  assert.equal(strategy.to, "*");
  assert.equal(strategy.tf, 30);
  const [path] = strategy.paths;
  assert.deepEqual(path.stages.map(stage => stage.alternatives[0][0].behavior), ["a", "s"]);
  assert.deepEqual(path.stages[1].alternatives[0][0].filters, [{ field: "color", operator: "eq", value: "red" }]);
  assert.deepEqual(path.trade, {
    ep: { index: 1, field: "candle.close" },
    sl: { index: 0, field: "candle.low" },
    tp: "*",
  });
});

test("parenthesized OR paths share captures and preserve numbered behavior and Decimal filters", () => {
  const strategy = parse(cookingExample
    .replace("a AND red.s", "(a OR (blue.e1 OR red.e2)) AND red.s[trueFalse=T, close>open, price>1.000000000000000001] AS entry")
    .replace("ep: red.s.close", "ep: entry.close")
    .replace("sl: a.low", "sl: 0.000000000000000001")
    .replace("tp: *", "tp: 3R"));
  assert.equal(strategy.paths.length, 3);
  assert.deepEqual(strategy.paths[1].stages[0].alternatives[0][0].filters, [
    { field: "color", operator: "eq", value: "blue" }, { field: "number", operator: "eq", value: "1" },
  ]);
  assert.deepEqual(strategy.paths[2].stages[1].alternatives[0][0].filters.slice(-3), [
    { field: "trueFalse", operator: "eq", value: "T" },
    { field: "candle.close", operator: "gt", valueField: "candle.open" },
    { field: "price", operator: "gt", value: "1.000000000000000001" },
  ]);
  assert.deepEqual(strategy.paths[2].trade, {
    ep: { index: 1, field: "candle.close" }, sl: { literal: "0.000000000000000001" }, tp: "3",
  });
});

test("wildcards cover native behaviors, timeframes, and directions", () => {
  const strategy = parse(cookingExample.split("Stage-3")[0]
    .replace("30s", "*").replace("bullish", "*").replace("a AND red.s", "* AND blue.e*"));
  assert.equal(strategy.tf, "*");
  assert.equal(strategy.direction, "*");
  assert.equal(strategy.paths[0].stages[0].alternatives.length, 9);
  assert.deepEqual(strategy.paths[0].stages[1].alternatives[0][0].filters, [
    { field: "color", operator: "eq", value: "blue" },
  ]);
  assert.equal(strategy.paths[0].trade, null);
});

test("explicit Tehran endpoints retain elapsed seconds and reject invalid dates", () => {
  const source = cookingExample.replace("from: *", "from: 2026-02-21 22:33:11")
    .replace("to: *", "to: 2026-04-22 00:00:00");
  assert.equal(parse(source).from, Date.parse("2026-02-21T22:33:11+03:30") / 1000);
  assert.equal(parse(source).to, Date.parse("2026-04-22T00:00:00+03:30") / 1000);
  assert.throws(() => parse(source.replace("02-21", "02-31")), /Line 2, column 9 · This Tehran date/);
});

test("ambiguous and unavailable assignments fail at the price reference", () => {
  for (const expression of ["a AND a AND red.s", "(a OR blue.e1) AND red.s"]) {
    assert.throws(() => parse(cookingExample.replace("a AND red.s", expression)), error =>
      error instanceof CookingSyntaxError && error.line === 14 && /exactly one matched behavior/.test(error.message));
  }
  assert.throws(() => parse(cookingExample.replace("sl: a.low", "sl: a.reactionNumber")), /exactly one matched behavior/);
  assert.throws(() => parse(cookingExample.replace("red.s\n}", "red.s[unmapped > 3]\n}")), /Unknown field "unmapped"/);
});
