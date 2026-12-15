import { lowerBoundTime } from "../chart/lod.js";

const durationUnits = [[86400, "d"], [3600, "h"], [60, "m"], [1, "s"]];

function durationLabel(seconds) {
  let remaining = Math.round(seconds);
  const parts = [];
  for (const [unit, suffix] of durationUnits) {
    const count = Math.floor(remaining / unit);
    if (count) parts.push(`${count}${suffix}`);
    remaining %= unit;
  }
  return parts.join(" ") || "0s";
}

export function calculateMeasureStats(a, b, candles, pipSize) {
  const [start, end] = Number(a.time) <= Number(b.time) ? [a, b] : [b, a];
  const startTime = Number(start.time), endTime = Number(end.time);
  const durationSeconds = endTime - startTime;
  const base = Number(start.price);
  const priceDelta = Number(end.price) - base;
  // Count display candle openings in (start, end], independently of session time.
  const left = lowerBoundTime(candles, startTime);
  const right = lowerBoundTime(candles, endTime);
  const bars = right - left + Number(Number(candles[right]?.time) === endTime)
    - Number(Number(candles[left]?.time) === startTime);
  return {
    startTime,
    endTime,
    startPrice: base,
    endPrice: Number(end.price),
    durationSeconds,
    bars,
    priceDelta,
    pips: pipSize > 0 ? priceDelta / pipSize : null,
    percentage: base ? (priceDelta / base) * 100 : null,
    durationLabel: durationLabel(durationSeconds),
  };
}

export function calculatePositionLevels(type, entryPrice, targetPrice, stopPrice) {
  const entry = Number(entryPrice);
  const anchor = Number(targetPrice);
  if (!["long", "short"].includes(type) || !Number.isFinite(entry) || !Number.isFinite(anchor)) return null;
  const distance = Math.abs(anchor - entry) || Math.max(Math.abs(entry) * 0.01, Number.EPSILON);
  const sign = type === "long" ? 1 : -1;
  const target = (anchor - entry) * sign > 0 ? anchor : entry + sign * distance;
  const stop = stopPrice === undefined ? entry - sign * distance : Number(stopPrice);
  const risk = (entry - stop) * sign;
  if (!Number.isFinite(stop) || risk <= 0) return null;
  const reward = Math.abs(target - entry);
  return { entry, target, stop, risk, reward, riskReward: reward / risk };
}

export function positionLevels(drawing) {
  if (!drawing.finalizedPosition)
    return calculatePositionLevels(drawing.type, drawing.a?.price, drawing.b?.price, drawing.stopPrice);
  const entry = Number(drawing.a?.price), target = Number(drawing.b?.price), stop = Number(drawing.stopPrice);
  if (![entry, target, stop].every(Number.isFinite)) return null;
  const risk = Math.abs(entry - stop), reward = Math.abs(target - entry);
  return { entry, target, stop, risk, reward, riskReward: risk ? reward / risk : null };
}

export function initialPositionLevels(type, entryPrice, targetPrice) {
  const levels = calculatePositionLevels(type, entryPrice, targetPrice);
  if (!levels) return null;
  return calculatePositionLevels(type, levels.entry, levels.target,
    levels.entry + (type === "long" ? -1 : 1) * levels.reward / 4);
}

export function editPositionLevel(drawing, level, price) {
  const value = Number(price);
  const levels = positionLevels(drawing);
  if (!levels || !Number.isFinite(value)) return null;
  const sign = drawing.type === "long" ? 1 : -1;
  if (level === "entry") {
    if (value === levels.entry || (value - levels.stop) * sign <= 0 || (levels.target - value) * sign <= 0) return null;
    return {
      ...drawing,
      a: { ...drawing.a, price: value },
      b: { ...drawing.b, price: levels.target },
      stopPrice: levels.stop,
    };
  }
  if (level !== "target" && level !== "stop") return null;
  if ((value - levels.entry) * sign * (level === "target" ? 1 : -1) <= 0) return null;
  return {
    ...drawing,
    b: { ...drawing.b, price: level === "target" ? value : levels.target },
    stopPrice: level === "stop" ? value : levels.stop,
  };
}

export function editPositionTime(drawing, edge, time, rightTime = drawing.b?.time) {
  const value = Number(time);
  if (!Number.isFinite(value) || value <= 0) return null;
  if (edge === "end" && value > Number(drawing.a.time))
    return { ...drawing, b: { ...drawing.b, time: value } };
  if (edge === "start" && value < Number(rightTime))
    return { ...drawing, a: { ...drawing.a, time: value }, b: { ...drawing.b, time: Number(rightTime) } };
  return null;
}

export function positionRightTime(drawing, candles, timeframe) {
  return Number(drawing.b?.time) > Number(drawing.a.time)
    ? Number(drawing.b.time) : positionEndTime(candles, drawing.a.time, timeframe);
}

export function translatePosition(drawing, candles, timeframe, deltaBars, deltaPrice) {
  if (!drawing.a || !drawing.b || !Number.isFinite(Number(deltaBars)) || !Number.isFinite(Number(deltaPrice))) return null;
  const moved = {
    ...drawing,
    a: { ...drawing.a, time: positionEndTime(candles, drawing.a.time, timeframe, Number(deltaBars)), price: Number(drawing.a.price) + Number(deltaPrice) },
    b: { ...drawing.b, time: positionEndTime(candles, positionRightTime(drawing, candles, timeframe), timeframe, Number(deltaBars)), price: Number(drawing.b.price) + Number(deltaPrice) },
  };
  if (drawing.stopPrice !== undefined) moved.stopPrice = Number(drawing.stopPrice) + Number(deltaPrice);
  if (!(moved.a.time > 0) || !(moved.b.time > moved.a.time) ||
      ![moved.a.time, moved.b.time, moved.a.price, moved.b.price].every(Number.isFinite)) return null;
  return moved;
}

// Count actual chart candles, including across closed-market gaps. Beyond the
// supplied data, extend using the current chart timeframe into future space.
function positionCandleIndex(candles, time, timeframe) {
  const anchor = Number(time);
  const step = Math.max(1, Number(timeframe) || 1);
  if (!candles.length) return anchor / step;
  let lo = 0, hi = candles.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (Number(candles[mid].time) < anchor) lo = mid + 1;
    else hi = mid;
  }
  const first = Number(candles[0].time), last = Number(candles.at(-1).time);
  return lo === 0 ? (anchor - first) / step
    : lo === candles.length ? candles.length - 1 + (anchor - last) / step
      : lo - 1 + (anchor - Number(candles[lo - 1].time)) /
        (Number(candles[lo].time) - Number(candles[lo - 1].time));
}

export function positionWidthBars(candles, start, end, timeframe) {
  if (!candles.length) return (Number(end) - Number(start)) / Math.max(1, Number(timeframe) || 1);
  return positionCandleIndex(candles, end, timeframe) - positionCandleIndex(candles, start, timeframe);
}

export function positionEndTime(candles, time, timeframe, bars = 20) {
  const step = Math.max(1, Number(timeframe) || 1);
  if (!candles.length) return Number(time) + bars * step;
  const first = Number(candles[0].time), last = Number(candles.at(-1).time);
  const end = positionCandleIndex(candles, time, timeframe) + bars;
  if (end < 0) return first + end * step;
  if (end >= candles.length - 1) return last + (end - candles.length + 1) * step;
  const left = Math.floor(end);
  return Number(candles[left].time) + (end - left) *
    (Number(candles[left + 1].time) - Number(candles[left].time));
}
export const DEFAULT_RISK_REWARD_LEVELS = 10;

export function riskRewardLevels(drawing) {
  const entry = Number(drawing.a.price);
  const stop = Number(drawing.b.price);
  const risk = entry - stop;
  const levels = [
    { label: "EP", price: entry, color: "#000000" },
    { label: "SL", price: stop, color: "#d00020" },
  ];
  if (!Number.isFinite(risk) || risk === 0) return levels.slice(0, 1);
  const count = drawing.rrLevels ?? DEFAULT_RISK_REWARD_LEVELS;
  for (let multiple = 1; multiple <= count; multiple++) {
    levels.push({ label: String(multiple), price: entry + risk * multiple, color: "#008238" });
  }
  return levels;
}
