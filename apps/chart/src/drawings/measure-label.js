import { formatTehranTimestamp } from "../ui/symbol-format.js";

const fontFamily = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const dateFont = `400 9.5px ${fontFamily}`;
const valueFont = `500 10px ${fontFamily}`;
const barFormat = new Intl.NumberFormat("en-US");
const priceFormats = new Map();
const changeFormat = new Intl.NumberFormat("en-US", { signDisplay: "exceptZero", maximumFractionDigits: 3 });
const percentFormat = new Intl.NumberFormat("en-US", {
  signDisplay: "exceptZero", style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 4,
});

export function paintMeasureLabel(ctx, stats, { left, right, top, bottom }, plotWidth, plotHeight, pipSize) {
  const margin = 4, padding = 9, height = 55, gap = 6;
  if (plotWidth <= margin * 2 || plotHeight < height + margin * 2) return;

  const start = formatTehranTimestamp(stats.startTime, "  ");
  const end = formatTehranTimestamp(stats.endTime, "  ");
  const maximumFractionDigits = pipSize ? Math.max(2, 3 - Math.round(Math.log10(pipSize))) : 5;
  if (!priceFormats.has(maximumFractionDigits)) {
    priceFormats.set(maximumFractionDigits, new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits }));
  }
  const priceFormat = priceFormats.get(maximumFractionDigits);
  const startPrice = priceFormat.format(stats.startPrice);
  const endPrice = priceFormat.format(stats.endPrice);
  const count = `${barFormat.format(stats.bars)} bar`;
  const movement = stats.pips == null ? `Δ ${changeFormat.format(stats.priceDelta)}`
    : `${changeFormat.format(stats.pips)} pip`;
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
  const naturalWidth = Math.ceil(contentWidth + padding * 2);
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
  ctx.fillStyle = "#f7faff";
  ctx.strokeStyle = "#c8d7f0";
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(padding, 35.5);
  ctx.lineTo(width - padding, 35.5);
  ctx.strokeStyle = "#e0e9f7";
  ctx.stroke();

  // Keep the aligned timestamp and quote columns on narrow viewports.
  ctx.scale(width / naturalWidth, 1);
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.font = dateFont;
  ctx.fillStyle = "#334863";
  const endX = padding + column + arrowWidth;
  ctx.fillText(start, padding, 11);
  ctx.fillText(end, endX, 11);
  ctx.textAlign = "center";
  ctx.fillStyle = "#526881";
  const arrowX = padding + column + arrowWidth / 2;
  ctx.fillText("→", arrowX, 11);
  ctx.fillText("→", arrowX, 26);
  ctx.font = valueFont;
  ctx.textAlign = "right";
  ctx.fillText(count, naturalWidth - padding, 11);
  ctx.textAlign = "left";
  ctx.fillStyle = "#334863";
  ctx.fillText(startPrice, padding, 26);
  ctx.fillText(endPrice, endX, 26);
  ctx.fillText(stats.durationLabel, padding, 45);
  ctx.textAlign = "right";
  ctx.fillStyle = stats.priceDelta > 0 ? "#08745e" : stats.priceDelta < 0 ? "#ad2945" : "#334863";
  ctx.fillText(change, naturalWidth - padding, 45);
  ctx.restore();
  return { left: x, right: x + width, top: y, bottom: y + height };
}
