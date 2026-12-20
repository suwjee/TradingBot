import { formatTehranTimestamp } from "../ui/symbol-format.js";

const fontFamily = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const dateFont = `500 11px ${fontFamily}`;
const valueFont = `600 11px ${fontFamily}`;
const barFormat = new Intl.NumberFormat("en-US");
const priceFormats = new Map();
const changeFormat = new Intl.NumberFormat("en-US", { signDisplay: "exceptZero", minimumFractionDigits: 1, maximumFractionDigits: 1 });
const percentFormat = new Intl.NumberFormat("en-US", {
  signDisplay: "exceptZero", style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1,
});

export function measureRangeText(stats, precision) {
  if (!priceFormats.has(precision)) {
    priceFormats.set(precision, new Intl.NumberFormat("en-US", { minimumFractionDigits: precision, maximumFractionDigits: precision }));
  }
  const prices = priceFormats.get(precision);
  return {
    start: formatTehranTimestamp(stats.startTime),
    end: formatTehranTimestamp(stats.endTime),
    startPrice: prices.format(stats.startPrice),
    endPrice: prices.format(stats.endPrice),
  };
}

export function paintMeasureLabel(ctx, stats, { left, right, top, bottom }, plotWidth, plotHeight, precision,
  formatDate = formatTehranTimestamp, compact = false) {
  const margin = 4, padding = compact ? 8 : 11, height = compact ? 59 : 67, gap = compact ? 5 : 8;
  const dateY = compact ? 12 : 14, priceY = compact ? 28 : 33, detailsY = compact ? 47 : 55;
  const dateEnd = compact ? 20 : 23, priceEnd = compact ? 37 : 43;
  if (plotWidth <= margin * 2 || plotHeight < height + margin * 2) return;

  const { startPrice, endPrice } = measureRangeText(stats, precision);
  const start = formatDate(stats.startTime), end = formatDate(stats.endTime);
  const count = `${barFormat.format(stats.bars)} ${stats.bars === 1 ? "bar" : "bars"}`;
  const movement = stats.pips == null ? `Δ ${changeFormat.format(stats.priceDelta)}`
    : `${changeFormat.format(stats.pips)} pips`;
  const percentage = stats.percentage == null ? "—" : percentFormat.format(stats.percentage / 100);
  const change = `${movement}  ·  ${percentage}`;

  ctx.save();
  ctx.direction = "ltr";
  ctx.font = dateFont;
  const dateWidth = Math.max(ctx.measureText(start).width, ctx.measureText(end).width);
  ctx.font = valueFont;
  const column = Math.max(dateWidth, ctx.measureText(startPrice).width, ctx.measureText(endPrice).width);
  const arrowWidth = 24;
  const rangeWidth = column * 2 + arrowWidth;
  const contentWidth = Math.max(
    rangeWidth + 18 + ctx.measureText(count).width,
    ctx.measureText(stats.durationLabel).width + 18 + ctx.measureText(change).width,
  );
  const naturalWidth = compact ? 282 : Math.ceil(contentWidth + padding * 2);
  const width = Math.min(naturalWidth, plotWidth - margin * 2);
  const x = Math.max(margin, Math.min(plotWidth - width - margin, (left + right - width) / 2));
  const below = bottom + gap, above = top - gap - height;
  const first = stats.priceDelta < 0 ? above : below;
  const second = stats.priceDelta < 0 ? below : above;
  const maxY = plotHeight - height - margin;
  const fits = position => position >= margin && position <= maxY;
  const y = fits(first) ? first : fits(second) ? second : Math.max(margin, Math.min(first, maxY));
  ctx.translate(x, y);
  ctx.setLineDash([]);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(7, 0);
  ctx.arcTo(width, 0, width, height, 7);
  ctx.arcTo(width, height, 0, height, 7);
  ctx.arcTo(0, height, 0, 0, 7);
  ctx.arcTo(0, 0, width, 0, 7);
  ctx.closePath();
  const glass = ctx.createLinearGradient(0, 0, 0, height);
  glass.addColorStop(0, "rgba(248, 251, 255, .86)");
  glass.addColorStop(1, "rgba(239, 247, 255, .78)");
  ctx.fillStyle = glass;
  ctx.strokeStyle = "rgba(187, 206, 237, .9)";
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(padding, priceEnd + .5);
  ctx.lineTo(width - padding, priceEnd + .5);
  ctx.strokeStyle = "#e0e9f7";
  ctx.stroke();
  ctx.shadowColor = "rgba(255,255,255,.92)";
  ctx.shadowBlur = 1.5;

  if (compact) {
    const middle = width / 2;
    const columnWidth = Math.max(1, middle - padding - 12);
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillStyle = "#334863";
    ctx.font = `500 10.5px ${fontFamily}`;
    ctx.fillText(start, padding, dateY, columnWidth);
    ctx.textAlign = "right";
    ctx.fillText(end, width - padding, dateY, columnWidth);
    ctx.font = valueFont;
    ctx.fillText(endPrice, width - padding, priceY, columnWidth);
    ctx.textAlign = "left";
    ctx.fillText(startPrice, padding, priceY, columnWidth);
    ctx.fillText(`${count} · ${stats.durationLabel}`, padding, detailsY, Math.max(1, middle - padding - 4));
    ctx.textAlign = "center";
    ctx.fillStyle = "#526881";
    ctx.fillText("→", middle, dateY);
    ctx.textAlign = "right";
    ctx.fillStyle = stats.priceDelta > 0 ? "#08745e" : stats.priceDelta < 0 ? "#ad2945" : "#334863";
    ctx.fillText(change, width - padding, detailsY, Math.max(1, middle - padding - 4));
    ctx.restore();
    return { left: x, right: x + width, top: y, bottom: y + height, dateEnd: y + dateEnd, priceEnd: y + priceEnd };
  }

  // Keep the aligned timestamp and quote columns when a desktop panel is docked.
  ctx.scale(width / naturalWidth, 1);
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.font = dateFont;
  ctx.fillStyle = "#334863";
  const endX = padding + column + arrowWidth;
  ctx.fillText(start, padding, dateY);
  ctx.fillText(end, endX, dateY);
  ctx.textAlign = "center";
  ctx.fillStyle = "#526881";
  const arrowX = padding + column + arrowWidth / 2;
  ctx.fillText("→", arrowX, dateY);
  ctx.fillText("→", arrowX, priceY);
  ctx.font = valueFont;
  ctx.textAlign = "right";
  ctx.fillText(count, naturalWidth - padding, dateY);
  ctx.textAlign = "left";
  ctx.fillStyle = "#334863";
  ctx.fillText(startPrice, padding, priceY);
  ctx.fillText(endPrice, endX, priceY);
  ctx.fillText(stats.durationLabel, padding, detailsY);
  ctx.textAlign = "right";
  ctx.fillStyle = stats.priceDelta > 0 ? "#08745e" : stats.priceDelta < 0 ? "#ad2945" : "#334863";
  ctx.fillText(change, naturalWidth - padding, detailsY);
  ctx.restore();
  return { left: x, right: x + width, top: y, bottom: y + height, dateEnd: y + dateEnd, priceEnd: y + priceEnd };
}
