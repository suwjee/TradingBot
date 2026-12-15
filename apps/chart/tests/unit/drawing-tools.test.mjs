import test from "node:test";
import assert from "node:assert/strict";

import { calculateMeasureStats, calculatePositionLevels } from "../../src/drawings/drawing-math.js";
import * as drawingMath from "../../src/drawings/drawing-math.js";
import * as chartState from "../../src/chart/state.js";
import { indicatorPositionDrawing, saveIndicatorPositionEdit } from "../../src/chart/indicator-positions.js";
import { symbolPipSize } from "../../src/ui/symbol-format.js";

test("the R:R drawing defaults to ten levels and honors saved level counts", () => {
  for (const sign of [-1, 1]) {
    const drawing = { a: { price: 100 }, b: { price: 100 - sign * 2 } };
    const levels = drawingMath.riskRewardLevels(drawing);
    assert.deepEqual(levels.slice(0, 3).map(({ label, price }) => [label, price]),
      [["EP", 100], ["SL", 100 - sign * 2], ["1", 100 + sign * 2]]);
    assert.equal(levels.at(-1).price, 100 + sign * 20);
    assert.equal(drawingMath.riskRewardLevels({ ...drawing, rrLevels: 0 }).length, 2);
    assert.equal(drawingMath.riskRewardLevels({ ...drawing, rrLevels: 15 }).at(-1).price, 100 + sign * 30);
    assert.equal(drawingMath.riskRewardLevels({ ...drawing, rrLevels: 20 }).at(-1).price, 100 + sign * 40);
    assert.equal(drawingMath.riskRewardLevels({ ...drawing, rrLevels: 40 }).at(-1).price, 100 + sign * 80);
  }
});

test("indicator positions stop at the first qualifying candle or at 200 bars", () => {
  for (const side of ["buy", "sell"]) {
    const sign = side === "buy" ? 1 : -1;
    const item = { side, time: 100, price: 100, targetPrice: 100 + sign * 20, stopPrice: 100 - sign * 5 };
    const candles = Array.from({ length: 205 }, (_, i) => ({ time: 100 + i * 5 + (i > 3 ? 3600 : 0), low: 98, high: 102 }));
    assert.equal(indicatorPositionDrawing(item, candles, 5).b.time, candles[200].time);
    const hit = side === "buy" ? ["low", 95] : ["high", 105];
    candles[0][hit[0]] = hit[1];
    candles[12][hit[0]] = hit[1];
    assert.equal(indicatorPositionDrawing(item, candles, 5).b.time, candles[12].time);
    const target = side === "buy" ? ["high", 120] : ["low", 80];
    candles[8][target[0]] = target[1];
    assert.equal(indicatorPositionDrawing(item, candles, 5).b.time, candles[8].time);
  }
});

test("manual indicator position handles can extend past the first hit and 200 candles", () => {
  const candles = Array.from({ length: 230 }, (_, i) => ({
    time: 100 + i * 5 + (i >= 30 ? 3600 : 0), low: 98, high: 102,
  }));
  candles[32].low = 94;
  candles[32].high = 106;
  for (const side of ["buy", "sell"]) {
    const sign = side === "buy" ? 1 : -1;
    const position = {
      side, time: candles[20].time, price: 100, targetPrice: 100 + sign * 20, stopPrice: 100 - sign * 5,
    };
    const automatic = indicatorPositionDrawing(position, candles, 5);
    assert.equal(automatic.b.time, candles[32].time);

    const right = drawingMath.editPositionTime(automatic, "end", candles[225].time);
    saveIndicatorPositionEdit(position, automatic, right, candles, 5);
    assert.equal(position.positionEdit.bars, 205);
    assert.deepEqual(indicatorPositionDrawing(position, candles, 5), right);

    const left = drawingMath.editPositionTime(right, "start", candles[0].time);
    saveIndicatorPositionEdit(position, right, left, candles, 5);
    assert.equal(position.positionEdit.bars, 225);
    assert.deepEqual(indicatorPositionDrawing(position, candles, 5), left);
  }
});

test("Measure orders the anchors by time and counts chart bars independently of market gaps", () => {
  const start = { time: 100, price: 3200 };
  const end = { time: start.time + 12 * 86400 + 3 * 3600 + 20 * 60, price: 3160 };
  const candles = Array.from({ length: 22_133 }, (_, index) => ({ time: index ? end.time - (22_132 - index) * 5 : start.time }));
  const stats = calculateMeasureStats(start, end, candles, 0.01);
  assert.deepEqual(stats, {
    startTime: start.time, endTime: end.time, startPrice: start.price, endPrice: end.price, durationSeconds: end.time - start.time,
    bars: 22_132, priceDelta: -40, pips: -4_000, percentage: -1.25, durationLabel: "12d 3h 20m",
  });
  assert.deepEqual(calculateMeasureStats(end, start, candles, 0.01), stats);
  assert.equal(calculateMeasureStats(start, { ...end, time: end.time + 5 }, candles, 0.01).bars, 22_132);
  assert.equal(calculateMeasureStats(start, { ...end, time: end.time - 1 }, candles, 0.01).bars, 22_131);
});

test("Measure keeps exact minute and second remainders and reports movement at a single time", () => {
  const start = { time: 100, price: 0 };
  const candles = [{ time: 100 }, { time: 101 }];
  for (const [seconds, label] of [[0, "0s"], [1, "1s"], [5_340, "1h 29m"], [5_341, "1h 29m 1s"]]) {
    const stats = calculateMeasureStats(start, { time: start.time + seconds, price: 0.015 }, candles, 0.01);
    assert.equal(stats.bars, Number(seconds > 0));
    assert.equal(stats.durationLabel, label);
    assert.equal(stats.pips, 1.5);
    assert.equal(stats.percentage, null);
  }
});

test("Measure divides signed quote moves by the chart's pip size, including fractional pips", () => {
  for (const [symbol, start, end, pips] of [
    ["FOREXCOM:XAUUSD", 3850.125, 3917.184, 6705.9],
    ["FXCM:USOIL", 73.123, 72.128, -99.5],
    ["FOREXCOM:EURUSD", 1.08523, 1.08401, -12.2],
    ["FOREXCOM:USDJPY", 155.012, 155.019, 0.7],
  ]) {
    const stats = calculateMeasureStats({ time: 100, price: start }, { time: 105, price: end }, [],
      symbolPipSize(symbol));
    assert.ok(Math.abs(stats.pips - pips) < 1e-8, symbol);
  }
});

test("Measure includes the entire elapsed weekend or holiday with no intervening candles", () => {
  for (const [from, to, elapsed, label] of [
    ["2026-11-20T21:45:00Z", "2026-11-22T23:00:00Z", 177_300, "2d 1h 15m"],
    ["2026-12-24T18:45:00Z", "2026-12-27T23:00:00Z", 274_500, "3d 4h 15m"],
  ]) {
    const start = { time: Date.parse(from) / 1000, price: 81 };
    const end = { time: Date.parse(to) / 1000, price: 82 };
    const stats = calculateMeasureStats(start, end, [start, end], 0.01);
    assert.equal(stats.durationSeconds, elapsed);
    assert.equal(stats.durationLabel, label);
    assert.equal(stats.bars, 1);
  }
});

test("long and short position levels expose target, stop, and risk reward", () => {
  assert.deepEqual(calculatePositionLevels("long", 100, 110), {
    entry: 100, target: 110, stop: 90, risk: 10, reward: 10, riskReward: 1,
  });
  assert.deepEqual(calculatePositionLevels("short", 100, 90), {
    entry: 100, target: 90, stop: 110, risk: 10, reward: 10, riskReward: 1,
  });
});

test("position levels retain independently supplied stops in both directions", () => {
  assert.deepEqual(calculatePositionLevels("long", 100, 120, 95), {
    entry: 100, target: 120, stop: 95, risk: 5, reward: 20, riskReward: 4,
  });
  assert.deepEqual(calculatePositionLevels("short", 100, 80, 105), {
    entry: 100, target: 80, stop: 105, risk: 5, reward: 20, riskReward: 4,
  });
  assert.equal(calculatePositionLevels("long", 100, 120, 100), null);
  assert.equal(calculatePositionLevels("short", 100, 80, 95), null);
});

test("new positions start at four R and resizing either region preserves the other", () => {
  assert.equal(typeof drawingMath.initialPositionLevels, "function");
  assert.equal(typeof drawingMath.editPositionLevel, "function");
  for (const type of ["long", "short"]) {
    const sign = type === "long" ? 1 : -1;
    const initial = drawingMath.initialPositionLevels(type, 100, 100 + sign * 20);
    assert.equal(initial.riskReward, 4);
    const drawing = { type, a: { time: 1000, price: 100 }, b: { time: 1600, price: initial.target }, stopPrice: initial.stop };
    const targetEdit = drawingMath.editPositionLevel(drawing, "target", 100 + sign * 10);
    assert.equal(targetEdit.stopPrice, initial.stop);
    assert.equal(calculatePositionLevels(type, 100, targetEdit.b.price, targetEdit.stopPrice).riskReward, 2);
    const stopEdit = drawingMath.editPositionLevel(targetEdit, "stop", 100 - sign * 10);
    assert.equal(stopEdit.b.price, targetEdit.b.price);
    assert.equal(calculatePositionLevels(type, 100, stopEdit.b.price, stopEdit.stopPrice).riskReward, 1);
    assert.equal(drawingMath.editPositionLevel(drawing, "stop", 100), null);
    assert.equal(drawingMath.editPositionLevel(drawing, "target", 100 - sign), null);
    assert.equal(drawing.b.price, initial.target, "Editing must not mutate the prior undo snapshot");
  }
});

test("position width counts actual candles across market gaps and supports future space", () => {
  assert.equal(typeof drawingMath.positionEndTime, "function");
  const candles = Array.from({ length: 30 }, (_, i) => ({ time: 1000 + i * 30 + (i >= 10 ? 3600 : 0) }));
  assert.equal(drawingMath.positionEndTime(candles, candles[2].time, 30), candles[22].time);
  assert.equal(drawingMath.positionEndTime(candles, candles[25].time, 30), candles[29].time + 16 * 30);
  assert.equal(drawingMath.positionEndTime([], 1000, 30), 1600);
});

test("editing the position entry preserves visible stops, targets and times", () => {
  for (const type of ["long", "short"]) {
    const sign = type === "long" ? 1 : -1;
    const manual = { type, a: { time: 1000, price: 100 }, b: { time: 1600, price: 100 + 20 * sign }, stopPrice: 100 - 5 * sign };
    const legacy = { ...manual, b: { ...manual.b, price: 100 - 20 * sign }, stopPrice: undefined };
    for (const drawing of [manual, legacy, { ...manual, finalizedPosition: true }]) {
      const { target, stop } = drawingMath.positionLevels(drawing);
      for (const entry of [100 + 2 * sign, 100 - 2 * sign]) {
        const edited = drawingMath.editPositionLevel(drawing, "entry", entry);
        assert.ok(edited);
        assert.deepEqual(edited.a, { time: 1000, price: entry });
        assert.deepEqual(edited.b, { time: 1600, price: target });
        const levels = drawingMath.positionLevels(edited);
        assert.equal(levels.stop, stop);
        assert.equal(levels.target, target);
        assert.equal(levels.riskReward, Math.abs(target - entry) / Math.abs(entry - stop));
      }
      for (const invalid of [stop - sign, stop, target, target + sign, NaN]) {
        assert.equal(drawingMath.editPositionLevel(drawing, "entry", invalid), null);
      }
      assert.equal(drawing.a.price, 100);
    }
  }
  const short = { type: "short", a: { price: 0.15 }, b: { price: 0.1 }, stopPrice: 2 };
  const edited = drawingMath.editPositionLevel(short, "entry", 1);
  assert.equal(drawingMath.positionLevels(edited).target, 0.1);
});

test("horizontal position handles change only their own time boundary", () => {
  assert.equal(typeof drawingMath.editPositionTime, "function");
  for (const type of ["long", "short"]) {
    const drawing = { type, a: { time: 1000, price: 100 }, b: { time: 1600, price: type === "long" ? 120 : 80 }, stopPrice: type === "long" ? 95 : 105 };
    const extended = drawingMath.editPositionTime(drawing, "end", 2200);
    assert.equal(extended.a.time, 1000);
    assert.equal(extended.b.time, 2200);
    const shortened = drawingMath.editPositionTime(extended, "start", 1300);
    assert.equal(shortened.a.time, 1300);
    assert.equal(shortened.b.time, 2200);
    for (const edited of [extended, shortened]) {
      assert.equal(edited.a.price, drawing.a.price);
      assert.equal(edited.b.price, drawing.b.price);
      assert.equal(edited.stopPrice, drawing.stopPrice);
    }
    assert.equal(drawingMath.editPositionTime(drawing, "end", 1000), null);
    assert.equal(drawingMath.editPositionTime(drawing, "start", 1600), null);
    assert.equal(drawing.b.time, 1600);
  }
});

test("editable position width measures candles rather than elapsed gap time", () => {
  assert.equal(typeof drawingMath.positionWidthBars, "function");
  const candles = Array.from({ length: 30 }, (_, i) => ({ time: 1000 + i * 30 + (i >= 10 ? 3600 : 0) }));
  assert.equal(drawingMath.positionWidthBars(candles, candles[2].time, candles[22].time, 30), 20);
  assert.equal(drawingMath.positionWidthBars(candles, candles[25].time, candles[29].time + 16 * 30, 30), 20);
  assert.equal(drawingMath.positionWidthBars([], 1000, 2200, 30), 40);
});

test("moving a resized position across a market gap preserves its candle width and price offsets", () => {
  assert.equal(typeof drawingMath.translatePosition, "function");
  const candles = Array.from({ length: 30 }, (_, i) => ({ time: 1000 + i * 30 + (i >= 10 ? 3600 : 0) }));
  const drawing = { type: "long", a: { time: candles[1].time, price: 100 }, b: { time: candles[9].time, price: 120 }, stopPrice: 95 };
  const moved = drawingMath.translatePosition(drawing, candles, 30, 1, 2);
  assert.equal(moved.a.time, candles[2].time);
  assert.equal(moved.b.time, candles[10].time);
  assert.equal(drawingMath.positionWidthBars(candles, moved.a.time, moved.b.time, 30), 8);
  assert.deepEqual([moved.a.price,moved.b.price,moved.stopPrice],[102,122,97]);
  assert.equal(drawing.b.time,candles[9].time);
  const back = drawingMath.translatePosition(moved,candles,30,-1,-2);
  assert.deepEqual(back,drawing);
});

test("legacy reversed position endpoints use one effective right edge for controls and editing", () => {
  assert.equal(typeof drawingMath.positionRightTime, "function");
  const legacy = { type: "long", a: { time: 1600, price: 100 }, b: { time: 1000, price: 120 } };
  const right = drawingMath.positionRightTime(legacy, [], 30);
  assert.equal(right,2200);
  assert.equal(drawingMath.positionWidthBars([],legacy.a.time,right,30),20);
  const edited = drawingMath.editPositionTime(legacy,"start",1630,right);
  assert.equal(edited.a.time,1630);
  assert.equal(edited.b.time,2200);
  assert.equal(legacy.b.time,1000);
});

test("saved toolbar order keeps custom tools and places positions immediately after Measure", () => {
  assert.equal(typeof chartState.drawingToolOrder, "function");
  const definitions = [["cursor"], ["line"], ["long"], ["short"], ["rect"], ["measure"]];
  const saved = ["rect", "long", "cursor", "measure", "line", "short"];
  assert.deepEqual(chartState.drawingToolOrder(definitions, saved), ["rect", "cursor", "line", "measure", "long", "short"]);
  assert.deepEqual(chartState.drawingToolOrder(definitions, ["line", "cursor", "rect", "measure"]), ["line", "cursor", "rect", "measure", "long", "short"]);
  assert.deepEqual(chartState.drawingToolOrder(definitions, null), ["cursor", "line", "rect", "measure", "long", "short"]);
  assert.deepEqual(saved, ["rect", "long", "cursor", "measure", "line", "short"]);
});
