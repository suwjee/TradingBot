import {
  positionEndTime, positionLevels, positionRightTime, positionWidthBars,
} from "../drawings/drawing-math.js";
import { lowerBoundTime } from "./lod.js";

const MAX_AUTOMATIC_POSITION_BARS = 200;
const POSITION_TYPES = ["1.1", "1.2", "1.3", "2.1", "2.2", "2.3", "3.1", "3.2", "3.3"];
export const POSITION_VISIBILITY_GROUPS = [
  ["Buy", POSITION_TYPES.map(type => `${type}B`)],
  ["Sell", POSITION_TYPES.map(type => `${type}S`)],
];
const typesBySide = { buy: POSITION_VISIBILITY_GROUPS[0][1], sell: POSITION_VISIBILITY_GROUPS[1][1] };
const validTypes = new Set(POSITION_VISIBILITY_GROUPS.flatMap(([, types]) => types));
const POSITION_FONT = '500 10px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

export function positionVisibilityKey(type) {
  return `position${type.replace(".", "_")}Visible`;
}

export function isIndicatorPosition(item) {
  return item?.type === "indicator-position" && validTypes.has(item.positionType);
}

export function isPositionOverrideId(id) {
  return /^indicator:(bullish|bearish):position:/.test(id);
}

function positionObject(row, direction) {
  const side = row?.side;
  if ((side !== "buy" && side !== "sell") || !typesBySide[side].includes(row.type) || typeof row.id !== "string" || !row.id
    || [row.entryTime, row.entryPrice, row.targetPrice, row.stopPrice].some(value =>
      value == null || value === "" || !Number.isFinite(Number(value)))) return null;
  return {
    id: `indicator:${direction}:position:${encodeURIComponent(row.id)}`,
    type: "indicator-position",
    positionType: row.type,
    side,
    name: row.type,
    time: Number(row.entryTime),
    price: Number(row.entryPrice),
    targetPrice: Number(row.targetPrice),
    stopPrice: Number(row.stopPrice),
    color: "#2962ff",
  };
}

export function indicatorPositionObjects(group, direction) {
  const rows = [...(group.positions || []),
    ...(group.calculationSegments || []).flatMap(segment => segment.positions || [])];
  const unique = new Map();
  for (const row of rows) {
    const item = positionObject(row, direction);
    if (item && !unique.has(item.id)) unique.set(item.id, item);
  }
  return [...unique.values()];
}

export function indicatorPositionDrawing(item, candles, timeframe) {
  const edit = item.positionEdit;
  const time = edit?.time ?? item.time;
  const drawing = {
    type: item.side === "buy" ? "long" : "short",
    finalizedPosition: true,
    locked: item.locked,
    a: { time, price: edit?.entry ?? item.price },
    b: {
      time: positionEndTime(candles, time, timeframe, edit?.bars ?? MAX_AUTOMATIC_POSITION_BARS),
      price: edit?.target ?? item.targetPrice,
    },
    stopPrice: edit?.stop ?? item.stopPrice,
  };
  if (edit?.bars != null) return drawing;
  const levels = positionLevels(drawing);
  if (!levels) return drawing;
  const buy = item.side === "buy";
  // The entry candle's OHLC cannot identify extremes that occurred after entry.
  for (let index = lowerBoundTime(candles, time); index < candles.length; index++) {
    const candle = candles[index];
    if (candle.time <= time) continue;
    if (candle.time >= drawing.b.time) break;
    const hit = buy ? candle.low <= levels.stop || candle.high >= levels.target
      : candle.high >= levels.stop || candle.low <= levels.target;
    if (hit) {
      drawing.b.time = Number(candle.time);
      break;
    }
  }
  return drawing;
}

export function saveIndicatorPositionEdit(item, previous, edited, candles, timeframe) {
  const edit = { ...item.positionEdit };
  if (previous.a.time !== edited.a.time) edit.time = edited.a.time;
  if (previous.a.price !== edited.a.price) edit.entry = edited.a.price;
  if (previous.b.price !== edited.b.price) edit.target = edited.b.price;
  if (previous.stopPrice !== edited.stopPrice) edit.stop = edited.stopPrice;
  if (previous.a.time !== edited.a.time || previous.b.time !== edited.b.time) {
    const oldBars = positionWidthBars(candles, previous.a.time, previous.b.time, timeframe);
    const newBars = positionWidthBars(candles, edited.a.time, edited.b.time, timeframe);
    if (Math.abs(oldBars - newBars) > 1e-6) edit.bars = newBars;
  }
  item.positionEdit = edit;
}

export function positionGeometry(drawing, { candles, timeframe, timeToX, priceToY }) {
  const levels = positionLevels(drawing);
  if (!levels) return null;
  const left = timeToX(drawing.a.time);
  const right = timeToX(positionRightTime(drawing, candles, timeframe));
  const entry = priceToY(levels.entry), target = priceToY(levels.target), stop = priceToY(levels.stop);
  if (![left, right, entry, target, stop].every(Number.isFinite)) return null;
  const handles = [
    { x: left, y: target, level: "target" },
    { x: right, y: target, level: "target" },
    { x: left, y: stop, level: "stop" },
    { x: right, y: stop, level: "stop" },
    { x: left, y: entry, level: "start" },
    { x: right, y: entry, level: "end" },
  ];
  return { left, right, entry, target, stop, levels, handles };
}

export function paintPositionBoxes(ctx, { left, right, entry, target, stop }, { stroke, width, entryDash = [4, 3] }) {
  const reward = [left, Math.min(entry, target), right - left, Math.abs(entry - target)];
  const risk = [left, Math.min(entry, stop), right - left, Math.abs(entry - stop)];
  ctx.fillStyle = "rgba(8, 153, 129, 0.10)";
  ctx.fillRect(...reward);
  ctx.fillStyle = "rgba(242, 54, 69, 0.10)";
  ctx.fillRect(...risk);
  ctx.lineWidth = width;
  ctx.strokeStyle = "#089981";
  ctx.strokeRect(...reward);
  ctx.strokeStyle = "#f23645";
  ctx.strokeRect(...risk);
  ctx.strokeStyle = stroke;
  ctx.setLineDash(entryDash);
  ctx.beginPath();
  ctx.moveTo(left, entry);
  ctx.lineTo(right, entry);
  ctx.stroke();
}

export function paintPositionRatio(ctx, { entry, target, levels }, x, stroke) {
  const label = `R:R ${Number(levels.riskReward.toFixed(2))}`;
  const y = target < entry ? target - 8 : target + 8;
  ctx.setLineDash([]);
  ctx.font = POSITION_FONT;
  const labelWidth = ctx.measureText(label).width + 4;
  ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
  ctx.fillRect(x - labelWidth / 2, y - 5, labelWidth, 10);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1;
  ctx.strokeRect(x - labelWidth / 2, y - 5, labelWidth, 10);
  ctx.fillStyle = "#171a21";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x, y);
}

export function drawIndicatorPositions(ctx, rows, {
  direction, candles, timeframe, timeToX, priceToY, rightBoundary, settings, objectFor, hits, dash,
}) {
  for (const row of rows) {
    const base = positionObject(row, direction);
    if (!base || settings[positionVisibilityKey(base.positionType)] === false) continue;
    const item = objectFor(base.id) ?? base;
    if (item.hidden) continue;
    const drawing = indicatorPositionDrawing(item, candles, timeframe);
    const geometry = positionGeometry(drawing, { candles, timeframe, timeToX, priceToY });
    if (!geometry) continue;
    const { left, right, entry, target, stop, handles } = geometry;
    const visibleLeft = Math.max(left, 0), visibleRight = Math.min(right, rightBoundary);
    if (visibleRight <= visibleLeft) continue;
    const buy = base.side === "buy";
    const labelY = buy ? Math.max(entry, stop) + 3 : Math.min(entry, stop) - 3;
    const labelX = (visibleLeft + visibleRight) / 2;
    hits.push({
      objectId: base.id, shape: "rect", area: true, left, right: visibleRight,
      top: Math.min(entry, target, stop), bottom: Math.max(entry, target, stop),
      clipRight: rightBoundary, handles: handles.filter(handle => handle.x >= 0 && handle.x <= rightBoundary),
    });
    ctx.save();
    paintPositionBoxes(ctx, geometry, {
      stroke: item.color ?? base.color,
      width: item.width ?? 0.5,
      entryDash: item.lineStyle ? dash(item.lineStyle) : undefined,
    });
    paintPositionRatio(ctx, geometry, labelX, item.color ?? base.color);
    ctx.fillStyle = "#171a21";
    ctx.font = POSITION_FONT;
    ctx.textAlign = "center";
    ctx.textBaseline = buy ? "top" : "bottom";
    ctx.fillText(base.positionType, labelX, labelY);
    ctx.restore();
  }
}

export function drawPositionBreakout(ctx, breakout, { timeToX, priceToY, width, height }) {
  const source = timeToX(breakout.sourceTime);
  const end = timeToX(breakout.endTime);
  const y = priceToY(Number(breakout.price));
  if (![source, end, y].every(Number.isFinite) || y < 0 || y > height) return;
  const left = Math.max(0, source), right = Math.min(width, end);
  if (right <= left) return;
  ctx.save();
  ctx.strokeStyle = "#6d28d9";
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(left, y);
  ctx.lineTo(right, y);
  ctx.stroke();
  ctx.restore();
}
