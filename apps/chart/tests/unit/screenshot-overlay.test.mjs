import test from "node:test";
import assert from "node:assert/strict";
import { drawScreenshotOverlay } from "../../src/features/screenshot-overlay.js";

function captureOverlay(options) {
  const text = [];
  const rectangles = [];
  drawScreenshotOverlay({
    save() {}, restore() {},
    fillRect(...rect) { rectangles.push(rect); },
    fillText(value, x, y, maxWidth) {
      text.push({ value, x, y, maxWidth, font: this.font, color: this.fillStyle });
    },
    measureText(value) { return { width: value.length * 6 }; },
  }, {
    symbol: "XAUUSD", timeframe: "5s", capturedAt: new Date("2026-09-15T06:30:01Z"), width: 800, ...options,
  });
  return { text, rectangles };
}

test("screenshot overlay writes chart identity and capture time when no indicator is displayed", () => {
  const { text } = captureOverlay();
  assert.deepEqual(text.map(item => item.value), ["XAUUSD · 5s", "2026-09-15 10:00:01"]);
});

for (const [direction, color] of [["bullish", "#166534"], ["bearish", "#b91c1c"]]) {
  test(`screenshot overlay fits the exact indicator times and ${direction} tag below the capture time`, () => {
    const width = 300;
    const { text, rectangles } = captureOverlay({
      width,
      calculation: {
        from: Date.parse("2026-09-14T20:29:55Z") / 1000,
        to: Date.parse("2026-09-15T06:24:30Z") / 1000,
        direction,
      },
    });
    const [, capture, range, tag] = text;
    assert.equal(range.value, "2026-09-14 23:59:55 → 2026-09-15 09:54:30");
    assert.ok(range.y > capture.y);
    assert.ok(parseInt(range.font) < parseInt(capture.font));
    assert.deepEqual([tag.value, tag.color, tag.y], [direction, color, range.y]);
    assert.match(tag.font, /\b10px\b/);
    assert.ok(tag.x > range.x + range.maxWidth);
    const [[left, , backgroundWidth]] = rectangles;
    assert.ok(tag.x + tag.maxWidth < left + backgroundWidth);
    assert.ok(left + backgroundWidth <= width);
  });
}

test("screenshot overlay omits a calculation row when an actual endpoint is missing", () => {
  const { text } = captureOverlay({ calculation: { from: 1_795_000_020, to: null, direction: "bullish" } });
  assert.equal(text.length, 2);
});
