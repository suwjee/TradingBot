const tehranDateTime = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});
const titleFont = "600 15px system-ui, sans-serif";
const captureFont = "12px system-ui, sans-serif";
const rangeFont = "11px system-ui, sans-serif";
const directionFont = "600 10px system-ui, sans-serif";
const directionColors = { bullish: "#166534", bearish: "#b91c1c" };

function tehranTimestamp(date) {
  const parts = Object.fromEntries(tehranDateTime.formatToParts(date).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
}

export function drawScreenshotOverlay(context, { symbol, timeframe, capturedAt = new Date(), calculation, width }) {
  const inset = 16;
  const padding = 12;
  const left = inset + padding;
  const maxTextWidth = width - 2 * left;
  if (maxTextWidth <= 0) return;

  const title = `${symbol || "Chart"} · ${timeframe || "—"}`;
  const captureTime = tehranTimestamp(capturedAt);
  const { from, to, direction } = calculation || {};
  const directionColor = Object.hasOwn(directionColors, direction) ? directionColors[direction] : null;
  const range = directionColor && Number.isSafeInteger(from) && Number.isSafeInteger(to) && from <= to
    ? `${tehranTimestamp(new Date(from * 1000))} → ${tehranTimestamp(new Date(to * 1000))}`
    : "";
  const directionGap = 8;

  context.save();
  context.direction = "ltr";
  context.font = titleFont;
  const titleWidth = context.measureText(title).width;
  context.font = captureFont;
  const captureWidth = context.measureText(captureTime).width;
  let rangeWidth = 0;
  let tagWidth = 0;
  if (range) {
    context.font = directionFont;
    tagWidth = Math.min(context.measureText(direction).width, maxTextWidth / 4);
    context.font = rangeFont;
    rangeWidth = Math.min(context.measureText(range).width, Math.max(0, maxTextWidth - tagWidth - directionGap));
  }
  const contentWidth = Math.min(maxTextWidth,
    Math.max(titleWidth, captureWidth, rangeWidth + tagWidth + (range ? directionGap : 0)));
  context.fillStyle = "rgba(255,255,255,.3)";
  context.fillRect(inset, inset, contentWidth + 2 * padding, rangeWidth ? 76 : 58);
  context.font = titleFont;
  context.fillStyle = "#14213d";
  context.fillText(title, left, 39, contentWidth);
  context.font = captureFont;
  context.fillStyle = "#475569";
  context.fillText(captureTime, left, 61, contentWidth);
  if (rangeWidth) {
    context.font = rangeFont;
    context.fillText(range, left, 79, rangeWidth);
    context.font = directionFont;
    context.fillStyle = directionColor;
    context.fillText(direction, left + rangeWidth + directionGap, 79, tagWidth);
  }
  context.restore();
}
