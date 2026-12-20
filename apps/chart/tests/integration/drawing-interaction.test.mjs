import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { createRawResourceStore } from "../../server/raw-resource-store.js";

const chart = fileURLToPath(new URL("../../", import.meta.url));
const browserPaths = [
  process.env.TRADINGBOT_TEST_CHROMIUM,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
];
const executablePath = browserPaths.find(candidate => candidate && existsSync(candidate));

test("indicator copies retain all painted parts at their chart coordinates after disabling and reloading", {
  skip: !executablePath && "Chromium or Edge is required for browser drawing tests",
  timeout: 35_000,
}, async () => {
  const tempRoot = path.join(chart, "state", "tmp");
  await fs.mkdir(tempRoot, { recursive: true });
  const stateRoot = await fs.mkdtemp(path.join(tempRoot, "indicator-copy-"));
  const previous = process.env.TRADINGBOT_LOCAL_STATE_ROOT;
  process.env.TRADINGBOT_LOCAL_STATE_ROOT = stateRoot;
  let server, browser;
  try {
    const candles = Array.from({ length: 240 }, (_, index) => {
      const close = 100 + index * 13 % 41;
      return { time: 1_798_000_020 + index * 5, open: close, high: close + 1, low: close - 1, close };
    });
    const store = createRawResourceStore({ rootDir: path.join(stateRoot, "data", "raw") });
    const raw = store.write({ broker: "TEST", symbol: "COPIES", timeframe: "5S", candles });
    server = await createServer({ root: chart, configFile: path.join(chart, "vite.config.js"), configLoader: "native",
      cacheDir: path.join(stateRoot, "vite-cache"), server: { port: 0, host: "127.0.0.1", ws: false } });
    await server.listen();
    const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
    browser = await chromium.launch({ executablePath });
    const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
    await page.route("https://fonts.googleapis.com/**", route => route.fulfill({ contentType: "text/css", body: "" }));
    const from = candles[0].time, to = candles.at(-1).time;
    const payload = { timeframe: 5, actualFrom: from, actualTo: to, directions: { bullish: { reactions: [],
      eZones: [{ number: 5, family: "red", sourceIndex: 175, sourceTime: candles[175].time, price: "132",
        trueFalse: "F", trueFalseRepeated: true, trueFalseRepeatCount: 2, trueFalseRepeatF: true }],
      stopAlls: [{ number: 1, sourceIndex: 195, sourceTime: candles[195].time, price: "114", trueFalse: "T", trueFalseRepeated: true }],
    } } };
    const calculation = { calculationId: "test", chartId: raw.chartId, direction: "bullish", timeframe: 5, from, to };
    let hasCalculation = true;
    await page.route("**/api/reactions/cached?*", route =>
      route.fulfill(hasCalculation ? { json: { payload, snapshot: { calculation } } } : { status: 404 }));
    await page.addInitScript(() => {
      window.copiedMarks = [];
      const { clearRect, fillText } = CanvasRenderingContext2D.prototype;
      CanvasRenderingContext2D.prototype.clearRect = function (...args) {
        if (this.canvas.id === "draw") window.copiedMarks = [];
        return clearRect.apply(this, args);
      };
      CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...args) {
        if (this.canvas.id === "draw" && ["E5", "F", "**", "X", "1", "T", "N/A"].includes(text)) {
          window.copiedMarks.push({ text, x, y, font: this.font, color: this.fillStyle, baseline: this.textBaseline });
        }
        return fillText.call(this, text, x, y, ...args);
      };
    });
    await page.goto(`${origin}/?chartId=${raw.chartId}&tf=5`);
    await page.locator('#cacheStatusFooter[data-state="cache"]').waitFor();
    const labels = ["E5", "F", "**", "X", "1", "T", "N/A"];
    await page.waitForFunction(texts => texts.every(text => window.copiedMarks.some(mark => mark.text === text)), labels);
    await page.evaluate(() => document.fonts.ready);
    const marks = () => page.evaluate(() => window.copiedMarks);
    const before = await marks();
    const bounds = await page.locator("#chart").boundingBox();
    const duplicate = page.locator("#copyDrawing");
    page.setDefaultTimeout(7_000);
    const params = new URLSearchParams({ chartId: raw.chartId, id: raw.id });
    const getDrawings = async () => (await fetch(`${origin}/api/drawings?${params}`)).json();
    for (const [chosen, expected] of [["X", ["E5", "F", "**", "X"]], ["N/A", ["1", "T", "N/A"]]]) {
      const { x, y, baseline } = before.find(mark => mark.text === chosen);
      await page.mouse.click(bounds.x + x, bounds.y + y + (baseline === "top" ? 3 : -3));
      await duplicate.locator(".duplicate-label").waitFor();
      assert.equal(await duplicate.innerText(), "Duplicate");
      const saved = page.waitForResponse(response => new URL(response.url()).pathname === "/api/drawings"
        && response.request().method() === "PUT");
      await duplicate.click();
      assert.ok((await saved).ok());
      const copy = (await getDrawings()).at(-1);
      assert.equal(copy.type, "indicator-copy");
      assert.equal(copy.locked, true);
      assert.equal(copy.a.time, chosen === "X" ? candles[175].time : candles[195].time);
      assert.deepEqual(copy.operations.filter(operation => operation.op === "fillText").map(operation => operation.text), expected);
      await page.waitForFunction(texts => texts.every(text => window.copiedMarks.filter(mark => mark.text === text).length === 2), expected);
    }
    const copies = await getDrawings();
    assert.equal(new Set(copies.map(copy => copy.id)).size, 2);
    await page.mouse.move(bounds.x + bounds.width * .55, bounds.y + bounds.height * .45);
    await page.mouse.wheel(0, -180);
    await page.waitForFunction(original => window.copiedMarks.some(mark => mark.text === "X" && Math.abs(mark.x - original) > 2),
      before.find(mark => mark.text === "X").x);
    await page.mouse.move(bounds.x + bounds.width * .55, bounds.y + bounds.height * .35);
    await page.mouse.down();
    await page.mouse.move(bounds.x + bounds.width * .55 + 38, bounds.y + bounds.height * .35, { steps: 6 });
    await page.mouse.up();
    const zoomed = await marks();
    for (const text of labels) {
      const [original, copy] = zoomed.filter(mark => mark.text === text);
      assert.ok(original && copy && Math.abs(original.x - copy.x) < 0.001 && Math.abs(original.y - copy.y) < 0.001, text);
    }
    assert.deepEqual(await getDrawings(), copies);
    await page.locator("#indicatorBtn").click();
    await page.locator('.master-switch[title="Enable indicator"]').click();
    await page.locator("#closeIndicator").click();
    assert.equal(await page.locator("#indicatorStatusFooter").getAttribute("data-state"), "inactive");
    const expectCopiesOnly = async () => {
      await page.waitForFunction(texts => texts.every(text => window.copiedMarks.filter(mark => mark.text === text).length === 1), labels);
      const after = await marks();
      for (const original of before) {
        const copy = after.find(mark => mark.text === original.text);
        assert.equal(copy.font, original.font);
        assert.equal(copy.color, original.color);
        assert.equal(copy.baseline, original.baseline);
      }
    };
    await expectCopiesOnly();
    await page.locator("#indicatorBtn").click();
    await page.locator("#indicatorTf").selectOption("30");
    await page.locator("#closeIndicator").click();
    await expectCopiesOnly();
    hasCalculation = false;
    await page.reload();
    await expectCopiesOnly();
    await page.locator("#objectTreeBtn").click();
    assert.deepEqual(await page.locator('[data-folder-drop="manual-unfiled"] [data-object]').count(), 2);
    assert.deepEqual(await getDrawings(), copies);
  } finally {
    await browser?.close();
    await server?.close();
    if (previous === undefined) delete process.env.TRADINGBOT_LOCAL_STATE_ROOT;
    else process.env.TRADINGBOT_LOCAL_STATE_ROOT = previous;
    assert.equal(path.dirname(stateRoot), tempRoot);
    await fs.rm(stateRoot, { recursive: true, force: true });
  }
});

test("manual drawings support Ctrl-drag, Measure labels, and saved edits", {
  skip: !executablePath && "Chromium or Edge is required for browser drawing tests",
  timeout: 45_000,
}, async () => {
  const tempRoot = path.join(chart, "state", "tmp");
  await fs.mkdir(tempRoot, { recursive: true });
  const stateRoot = await fs.mkdtemp(path.join(tempRoot, "drawing-interaction-"));
  const previous = process.env.TRADINGBOT_LOCAL_STATE_ROOT;
  process.env.TRADINGBOT_LOCAL_STATE_ROOT = stateRoot;
  let server, browser;
  try {
    const candles = Array.from({ length: 240 }, (_, index) => {
      const close = 100 + (index * 13 % 41);
      return { time: Date.parse("2026-11-18T21:47:00Z") / 1000 + index * 5 + (index >= 156 ? 3600 : 0),
        open: close, high: close + 1, low: close - 1, close };
    });
    const store = createRawResourceStore({ rootDir: path.join(stateRoot, "data", "raw") });
    const raw = store.write({ broker: "FXCM", symbol: "USOIL", timeframe: "5S", candles });
    server = await createServer({ root: chart, configFile: path.join(chart, "vite.config.js"), configLoader: "native",
      // Other browser fixtures can optimize the same dependencies in parallel.
      cacheDir: path.join(stateRoot, "vite-cache"),
      server: { port: 0, host: "127.0.0.1", ws: false } });
    await server.listen();
    const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
    browser = await chromium.launch({ executablePath, headless: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
    await page.route("https://fonts.googleapis.com/**", route => route.fulfill({ contentType: "text/css", body: "" }));
    await page.addInitScript(() => {
      const { fillText, clearRect } = CanvasRenderingContext2D.prototype;
      window.riskRewardStyles = {};
      window.measureLabels = [];
      CanvasRenderingContext2D.prototype.clearRect = function (...args) {
        if (this.canvas.id === "draw") window.measureLabels = [];
        return clearRect.apply(this, args);
      };
      CanvasRenderingContext2D.prototype.fillText = function (label, x, y, ...args) {
        if (this.canvas.id === "draw") {
          if (label === "EP" || label === "SL") {
            window.riskRewardStyles[label] = { width: this.lineWidth, font: this.font };
          }
          if (/^\d{4}-\d{2}-\d{2} |^→$|^[\d,]+\.\d{2}$| bars?$| pips  ·  |^(?:\d+[dhms] ?)+$/.test(label)) {
            const matrix = this.getTransform();
            const textWidth = this.measureText(label).width;
            const left = this.textAlign === "right" ? x - textWidth : this.textAlign === "center" ? x - textWidth / 2 : x;
            window.measureLabels.push({ label, x: matrix.e + left * matrix.a, y: matrix.f + y * matrix.d,
              right: matrix.e + (left + textWidth) * matrix.a, font: this.font });
          }
        }
        return fillText.call(this, label, x, y, ...args);
      };
    });
    const startupErrors = [];
    page.on("pageerror", error => startupErrors.push(error.message));
    page.on("response", response => {
      const url = new URL(response.url());
      if (url.origin === origin && response.status() >= 500) startupErrors.push(`${response.status()} ${url.pathname}`);
    });
    const waitForSave = () => page.waitForResponse(response =>
      new URL(response.url()).pathname === "/api/drawings" && response.request().method() === "PUT");
    const readDrawings = async () => {
      const params = new URLSearchParams({ id: raw.id, chartId: raw.chartId });
      return (await fetch(`${origin}/api/drawings?${params}`)).json();
    };
    try {
      await page.goto(`${origin}/?chartId=${raw.chartId}&tf=5`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(chartId =>
        document.querySelector("#chartIdFooter")?.title.toLowerCase() === chartId
        && document.querySelector("#loading")?.classList.contains("hidden"),
      raw.chartId.toLowerCase(), { timeout: 15_000 });
    } catch (error) {
      throw new Error(`The drawing fixture did not load its RAW chart.\n${startupErrors.join("\n")}`, { cause: error });
    }
    const bounds = await page.locator("#chart").boundingBox({ timeout: 5_000 });
    assert.ok(bounds, "The loaded fixture must have a visible drawing surface.");
    assert.ok(await page.locator("#undoBtn").isDisabled());
    assert.ok(await page.locator("#redoBtn").isDisabled());
    await page.locator("#symbolBtn").click();
    const symbolRow = page.locator(".symbol-row").first();
    const updated = symbolRow.locator(":scope > time.symbol-updated");
    assert.equal(await updated.textContent({ timeout: 5000 }), "<1m  ago");
    assert.equal(await updated.evaluate(element => getComputedStyle(element).whiteSpace), "pre");
    assert.equal(await symbolRow.locator(".symbol-range small span").first().evaluate(element => getComputedStyle(element).whiteSpace), "pre");
    assert.match(await symbolRow.locator(".symbol-range small span").first().textContent(), /^\d{4}-\d{2}-\d{2} {3}\d{2}:\d{2}:\d{2}$/);
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 820 });
      const geometry = await updated.evaluate(element => {
        const row = element.parentElement;
        const bounds = row.getBoundingClientRect();
        const age = element.getBoundingClientRect();
        const firstAction = row.querySelector(".symbol-bookmark").getBoundingClientRect();
        return { inset: bounds.right - age.right, leftInset: age.left - bounds.left,
          aboveActions: age.bottom - firstAction.top, beforeActions: firstAction.left - age.right,
          weight: Number(getComputedStyle(element).fontWeight) };
      });
      if (width === 390) {
        assert.ok(geometry.leftInset >= 8 && geometry.leftInset <= 16, "The age aligns with the compact row's leading edge.");
        assert.ok(geometry.beforeActions >= 0, "The age fits beside the compact row actions.");
      } else {
        assert.ok(geometry.inset >= 8 && geometry.inset <= 12, "The age aligns with the right edge of the desktop row.");
        assert.ok(geometry.aboveActions <= 1, "The age fits above the desktop row actions.");
      }
      assert.ok(geometry.weight >= 500);
    }
    await page.setViewportSize({ width: 1280, height: 820 });
    await page.keyboard.press("Escape");
    const x = bounds.x + bounds.width * 0.42, y = bounds.y + bounds.height * 0.44;
    const x2 = x + 90, y2 = y + 100;
    await page.locator('[data-drawing-tool="hline"]').click();
    await page.mouse.move(x, y);
    await page.locator(".drawing-crosshair").waitFor({ state: "visible" });
    await Promise.all([waitForSave(), page.mouse.click(x, y)]);
    const [original] = await readDrawings();
    assert.equal(original.type, "hline");

    await page.keyboard.down("Control");
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x2, y2, { steps: 5 });
    await page.locator(".drawing-crosshair").waitFor({ state: "visible" });
    await Promise.all([waitForSave(), page.mouse.up()]);
    await page.keyboard.up("Control");
    const duplicated = await readDrawings();
    assert.equal(duplicated.length, 2);
    assert.deepEqual(duplicated[0], original);
    assert.notEqual(duplicated[1].id, original.id);
    assert.notEqual(duplicated[1].a.price, original.a.price);
    assert.deepEqual(duplicated[1].style, original.style);

    await Promise.all([waitForSave(), page.locator("#undoBtn").click()]);
    assert.deepEqual(await readDrawings(), [original]);
    await Promise.all([waitForSave(), page.locator("#redoBtn").click()]);
    assert.deepEqual(await readDrawings(), duplicated);

    await page.keyboard.down("Control");
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x2, y2 + 45, { steps: 4 });
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await page.keyboard.up("Control");
    assert.deepEqual(await readDrawings(), duplicated);

    await page.keyboard.down("Control");
    await page.mouse.click(x, y);
    await page.keyboard.up("Control");
    assert.deepEqual(await readDrawings(), duplicated);

    await Promise.all([waitForSave(), page.locator("#lockDrawing").click()]);
    const locked = await readDrawings();
    assert.deepEqual(locked, [{ ...original, locked: true }, duplicated[1]]);
    await Promise.all([waitForSave(), page.locator("#lockDrawing").click()]);
    assert.equal((await readDrawings())[0].locked, false);
    await Promise.all([waitForSave(), page.locator("#undoBtn").click()]);
    assert.deepEqual(await readDrawings(), locked);
    await Promise.all([waitForSave(), page.locator("#redoBtn").click()]);
    assert.equal((await readDrawings())[0].locked, false);
    assert.ok(await page.locator("#redoBtn").isDisabled());
    await Promise.all([waitForSave(), page.locator("#undoBtn").click()]);
    await page.keyboard.down("Control");
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x2, y2 - 45, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.up("Control");
    assert.deepEqual(await readDrawings(), locked);

    const closeToast = page.locator("#toastClose");
    if (await closeToast.isVisible()) await closeToast.click();
    const measure = page.locator('[data-drawing-tool="measure"]');
    assert.equal(await measure.locator("svg rect").count(), 1);
    await measure.click();
    await page.keyboard.press("Escape");
    assert.ok(await page.locator(".drawing-crosshair").isHidden());
    assert.ok(await page.locator("#toast").isHidden());

    await measure.click();
    const measureRight = { x: bounds.x + bounds.width * 0.67, y: bounds.y + bounds.height * 0.55 };
    const measureLeft = { x: bounds.x + bounds.width * 0.26, y: bounds.y + bounds.height * 0.18 };
    await page.mouse.click(measureRight.x, measureRight.y);
    await page.mouse.move(measureLeft.x, measureLeft.y);
    await page.waitForFunction(() => window.measureLabels.some(entry => entry.label === "0 bars"));
    await page.mouse.click(measureLeft.x, measureLeft.y);
    assert.ok((await readDrawings()).every(item => item.type !== "measure"));
    await page.keyboard.press("Escape");
    await page.keyboard.down("Shift");
    await page.mouse.move(measureRight.x, measureRight.y);
    await page.mouse.down();
    await page.mouse.move(measureLeft.x, measureLeft.y, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.up("Shift");
    assert.ok((await readDrawings()).every(item => item.type !== "measure"));
    assert.equal(await measure.evaluate(button => button.classList.contains("active")), false);
    await measure.click();
    await page.mouse.click(measureLeft.x, measureLeft.y);
    await Promise.all([waitForSave(), page.mouse.click(measureRight.x, measureRight.y)]);
    const measured = (await readDrawings()).find(item => item.type === "measure");
    assert.ok(measured.b.time > measured.a.time);
    const count = candles.filter(candle => measured.a.time < candle.time && candle.time <= measured.b.time).length;
    assert.equal(measured.b.time - measured.a.time, 3600 + count * 5, "The selection crosses the daily close.");
    const dateTime = time => new Date((time + 12_600) * 1000).toISOString().slice(0, 19).replace("T", " ");
    const startDate = dateTime(measured.a.time), endDate = dateTime(measured.b.time);
    await page.waitForFunction(time => window.measureLabels.some(entry => entry.label === time), endDate);
    const [startTime, endTime, topArrow, priceArrow, bar, startPrice, endPrice, duration, change] = await page.evaluate(() => window.measureLabels);
    assert.equal(startTime.label, startDate);
    assert.equal(endTime.label, endDate);
    assert.match(startTime.font, /\b11px\b/);
    assert.equal(bar.label, `${count.toLocaleString("en-US")} ${count === 1 ? "bar" : "bars"}`);
    assert.ok(endTime.y === bar.y && bar.x - endTime.right >= 17);
    assert.equal(topArrow.x, priceArrow.x);
    assert.ok(topArrow.x > startTime.right && topArrow.right < endTime.x);
    assert.equal(startTime.x, startPrice.x);
    assert.equal(endTime.x, endPrice.x);
    const quotes = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    assert.equal(startPrice.label, quotes.format(measured.a.price));
    assert.equal(endPrice.label, quotes.format(measured.b.price));
    const minutes = Math.floor(count * 5 / 60), seconds = count * 5 % 60;
    assert.equal(duration.label, ["1h", minutes && `${minutes}m`, seconds && `${seconds}s`].filter(Boolean).join(" "));
    assert.equal(duration.y, change.y);
    assert.ok(duration.y > priceArrow.y && priceArrow.y > topArrow.y);
    assert.ok(change.y < measureLeft.y - bounds.y - 7, "The negative Measure label sits above the selection.");
    assert.match(change.label, /^-[\d,]+\.\d pips  ·  -\d+\.\d%$/);
    const [pip, percentage] = change.label.replaceAll(",", "").split("  ·  ");
    const delta = measured.b.price - measured.a.price;
    assert.ok(Math.abs(parseFloat(pip) - delta / 0.01) <= 0.050001);
    assert.ok(Math.abs(parseFloat(percentage) - delta / measured.a.price * 100) <= 0.050001);
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin });
    await page.mouse.click(bounds.x + startTime.x + 2, bounds.y + startTime.y);
    await page.waitForFunction(async text => (await navigator.clipboard.readText()) === text, `From: ${startDate}  ->  To: ${endDate}`);
    await page.mouse.dblclick(bounds.x + startPrice.x + 2, bounds.y + startPrice.y);
    await page.waitForFunction(async text => (await navigator.clipboard.readText()) === text, `From: ${startPrice.label}  ->  To: ${endPrice.label}`);
    const toolbar = page.locator("#drawingToolbar");
    await page.mouse.click(bounds.x + bounds.width * 0.90, bounds.y + bounds.height * 0.80);
    await toolbar.waitFor({ state: "hidden" });
    await page.mouse.click(bounds.x + change.x + 5, bounds.y + change.y);
    await toolbar.waitFor({ state: "visible" });
    await Promise.all([waitForSave(), page.locator("#undoBtn").click()]);
    assert.ok((await readDrawings()).every(item => item.type !== "measure"));

    const risingStart = { x: bounds.x + bounds.width * 0.31, y: bounds.y + bounds.height * 0.64 };
    const risingEnd = { x: bounds.x + bounds.width * 0.67, y: bounds.y + bounds.height * 0.33 };
    await page.keyboard.down("Shift");
    await page.mouse.move(risingStart.x, risingStart.y);
    await page.mouse.down();
    assert.equal(await measure.evaluate(button => button.classList.contains("active")), true);
    await page.mouse.move(risingEnd.x, risingEnd.y, { steps: 4 });
    await Promise.all([waitForSave(), page.mouse.up()]);
    await page.keyboard.up("Shift");
    const rising = (await readDrawings()).find(item => item.type === "measure");
    assert.ok(rising.b.time > rising.a.time && rising.b.price > rising.a.price);
    const risingLabel = await page.evaluate(() => window.measureLabels.find(entry => entry.label.includes(" pips ")));
    assert.match(risingLabel.label, /^\+/);
    assert.ok(risingLabel.y > risingStart.y - bounds.y + 7, "The positive Measure label sits below the selection.");
    await Promise.all([waitForSave(), page.locator("#undoBtn").click()]);

    await page.keyboard.down("Shift");
    await page.mouse.click(risingStart.x, risingStart.y);
    await page.keyboard.up("Shift");
    assert.equal(await measure.evaluate(button => button.classList.contains("active")), true);
    await Promise.all([waitForSave(), page.mouse.click(risingEnd.x, risingEnd.y)]);
    assert.ok((await readDrawings()).some(item => item.type === "measure"));
    await Promise.all([waitForSave(), page.locator("#undoBtn").click()]);

    const start = { x: bounds.x + bounds.width * 0.56, y: bounds.y + bounds.height * 0.30 };
    const end = { x: start.x + 102, y: start.y + 75 };
    await page.locator('[data-drawing-tool="line"]').click();
    await page.mouse.click(start.x, start.y);
    await page.keyboard.down("Shift");
    await Promise.all([waitForSave(), page.mouse.click(end.x, end.y)]);
    await page.keyboard.up("Shift");
    const line = (await readDrawings()).find(item => item.type === "line");
    assert.equal(line.a.price, line.b.price);
    await page.keyboard.down("Shift");
    await page.mouse.move(end.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x + 38, start.y + 35, { steps: 5 });
    await Promise.all([waitForSave(), page.mouse.up()]);
    await page.keyboard.up("Shift");
    const resized = (await readDrawings()).find(item => item.id === line.id);
    assert.notEqual(resized.b.time, line.b.time);
    assert.equal(resized.a.price, resized.b.price);

    const rrTool = page.locator('[data-drawing-tool="rr"]');
    assert.equal(await rrTool.evaluate(button => button.previousElementSibling.dataset.drawingTool), "short");
    await rrTool.click();
    await page.mouse.click(start.x - 100, start.y);
    await Promise.all([waitForSave(), page.mouse.click(start.x - 25, start.y + 45)]);
    const rr = (await readDrawings()).find(item => item.type === "rr");
    assert.ok(rr.a.price > rr.b.price);
    await page.waitForFunction(() => window.riskRewardStyles.EP && window.riskRewardStyles.SL);
    for (const { width, font } of Object.values(await page.evaluate(() => window.riskRewardStyles))) {
      assert.equal(width, 0.75);
      assert.match(font, /\b11px\b/);
    }
    const addLevels = page.locator("#rrAddLevels");
    const removeLevels = page.locator("#rrRemoveLevels");
    assert.equal(await addLevels.textContent(), "+5");
    assert.equal(await removeLevels.textContent(), "−5");
    for (const [button, limit] of [[addLevels, 15], [addLevels, 20], [removeLevels, 15]]) {
      await Promise.all([waitForSave(), button.click()]);
      assert.equal((await readDrawings()).find(item => item.id === rr.id).rrLevels, limit);
      assert.equal(await page.locator("#rrLevelCount").textContent(), `${limit} R`);
    }

    await page.evaluate(() => { void Promise.reject(new Error("Journal fixture error", { cause: new Error("Fixture cause") })); });
    await page.locator("#healthStatus").click();
    await page.locator("#errorLogList").getByText("Journal fixture error", { exact: true }).waitFor();
    await page.waitForFunction(async () => (await (await fetch("/api/error-journal")).json()).entries
      .some(entry => entry.error === "Journal fixture error" && entry.cause?.error === "Fixture cause"));
    await page.reload();
    await page.locator("#errorLogList").getByText("Journal fixture error", { exact: true }).waitFor();
    await page.locator("#clearErrorLogs").click();
    await page.locator("#errorLogList").getByText("Journal fixture error", { exact: true }).waitFor({ state: "hidden" });
  } finally {
    await browser?.close();
    await server?.close();
    if (previous === undefined) delete process.env.TRADINGBOT_LOCAL_STATE_ROOT;
    else process.env.TRADINGBOT_LOCAL_STATE_ROOT = previous;
    assert.equal(path.dirname(stateRoot), tempRoot);
    await fs.rm(stateRoot, { recursive: true, force: true });
  }
});
test("indicator position edits survive Apply, Live, undo, visibility changes, and reload", {
  skip: !executablePath && "Chromium or Edge is required for browser drawing tests",
  timeout: 45_000,
}, async () => {
  const tempRoot = path.join(chart, "state", "tmp");
  await fs.mkdir(tempRoot, { recursive: true });
  const stateRoot = await fs.mkdtemp(path.join(tempRoot, "indicator-positions-"));
  const previous = process.env.TRADINGBOT_LOCAL_STATE_ROOT;
  process.env.TRADINGBOT_LOCAL_STATE_ROOT = stateRoot;
  let server, browser;
  try {
    const candles = Array.from({ length: 240 }, (_, index) => {
      const close = index >= 170 ? 120 + (index % 4) : 100 + (index * 13 % 41);
      const time = 1_795_000_020 + index * 5 + (index >= 237 ? 60 : 0);
      return { time, open: close, high: close + 1, low: close - 1, close };
    });
    const store = createRawResourceStore({ rootDir: path.join(stateRoot, "data", "raw") });
    const raw = store.write({ broker: "TEST", symbol: "POSITIONS", timeframe: "5S", candles });
    server = await createServer({ root: chart, configFile: path.join(chart, "vite.config.js"), configLoader: "native",
      cacheDir: path.join(stateRoot, "vite-cache"),
      server: { port: 0, host: "127.0.0.1", ws: false } });
    await server.listen();
    const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
    browser = await chromium.launch({ executablePath, headless: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
    await page.route("https://fonts.googleapis.com/**", route => route.fulfill({ contentType: "text/css", body: "" }));
    page.setDefaultTimeout(7_000);
    const pageErrors = [];
    page.on("pageerror", error => pageErrors.push(error.message));
    const position = { id: "stable:buy", type: "1.1B", side: "buy", entryTime: candles[170].time,
      entryPrice: "119", stopPrice: "115", targetPrice: "135" };
    const group = { reactions: [], positions: [position],
      aZones: [{ sourceIndex: 190, sourceTime: candles[190].time, price: "110",
        triggerEventTime: candles[190].time, reactionFirstTime: candles[189].time }],
      liquidity: [
        { sourceTime: candles[160].time, visibleFrom: candles[175].time,
          lineEndTime: candles[235].time, price: "105" },
        { sourceTime: candles[175].time, visibleFrom: candles[185].time,
          lineEndTime: candles[230].time, price: "136", collectedTime: candles[230].time,
          repeatGroupSourceTime: candles[160].time },
      ],
      eZones: [{ number: 5, family: "red", sourceIndex: 198, sourceTime: candles[198].time, price: "130",
        parentType: "E", parentStopEventTime: candles[199].time,
        trueFalse: "F", trueFalseRepeated: true, trueFalseRepeatCount: 2, trueFalseRepeatF: true }],
      stopAlls: [{ number: 1, sourceIndex: 210, sourceTime: candles[210].time, price: "125",
        gateEventTime: candles[214].time,
        trueFalse: "T", trueFalseRepeated: true }],
      trendTransitions: [{ id: "bullish:trend:fixture", direction: "bullish", sourceTime: candles[170].time,
        level: "130", iconCandleTime: candles[219].time, iconCandleHigh: "136" }],
    };
    const payload = { timeframe: 5, actualFrom: candles[0].time, actualTo: candles.at(-1).time,
      directions: { bullish: { ...group, calculationSegments: [group] } } };
    const calculation = { calculationId: "test", chartId: raw.chartId, direction: "bullish",
      timeframe: 5, from: candles[0].time, to: candles.at(-1).time };
    await page.route("**/api/reactions/cached?*", route =>
      route.fulfill({ json: { payload, snapshot: { calculation } } }));
    let applies = 0;
    const releaseCancelledApply = Promise.withResolvers();
    const releaseApply = Promise.withResolvers();
    await page.route(url => url.pathname === "/api/reactions", async route => {
      if (route.request().postDataJSON().direction === "bearish") {
        return route.fulfill({ status: 422, json: { error: "Fixture rejected direction" } });
      }
      if (++applies === 1) {
        await releaseCancelledApply.promise;
        return route.abort();
      }
      await releaseApply.promise;
      return route.fulfill({ json: payload });
    });
    const liveRequests = [];
    let readinessChecks = 0;
    await page.route("**/api/reactions/source", route => {
      if (liveRequests.length >= 3 && ++readinessChecks === 1) return route.abort("connectionreset");
      return route.continue();
    });
    await page.route("**/api/reactions/continue", route => {
      const request = route.request().postDataJSON();
      liveRequests.push(request);
      if (liveRequests.length <= 3) return route.abort("connectionreset");
      const { tabId } = request;
      const livePosition = { ...position, entryTime: candles[171].time, entryPrice: "120",
        stopPrice: "114", targetPrice: "144" };
      const addedPosition = { ...position, id: "another", type: "1.2B", entryTime: candles[175].time };
      const advanced = { reactions: [], positions: [livePosition, addedPosition] };
      const result = { ...payload, directions: { bullish: { ...advanced, calculationSegments: [advanced] } } };
      return route.fulfill({
        headers: {
          "X-QG-Calculation-Id": "test-live",
          "X-QG-Source-Fingerprint": "test-source",
          "X-QG-Live-Proof": JSON.stringify({ chartId: raw.chartId, tabId, to: calculation.to,
            request: { ...calculation, chartTimeframe: 5 } }),
        },
        json: result,
      });
    });
    await page.addInitScript(() => {
      const EventSourceImpl = window.EventSource;
      window.EventSource = class extends EventSourceImpl {
        constructor(url, ...args) {
          super(url, ...args);
          if (String(url).startsWith("/api/reactions/progress?")) window.calculationProgress = this;
        }
      };
      const { fillText, arc, beginPath, fill, clearRect, lineTo } = CanvasRenderingContext2D.prototype;
      const lastCircle = new WeakMap();
      const createPaint = () => ({ label: null, handles: [], marks: {}, liquidity: [], liquidityStroke: [] });
      window.positionPaint = createPaint();
      CanvasRenderingContext2D.prototype.clearRect = function (...args) {
        if (this.canvas.id === "draw") window.positionPaint = createPaint();
        return clearRect.apply(this, args);
      };
      CanvasRenderingContext2D.prototype.lineTo = function (x, y) {
        if (this.canvas.id === "draw" && this.strokeStyle === "#b8b8b8" && this.lineWidth === 0.5) {
          window.positionPaint.liquidityStroke.push({ x, y });
        }
        return lineTo.call(this, x, y);
      };
      CanvasRenderingContext2D.prototype.fillText = function (label, x, y, ...args) {
        if (this.canvas.id === "draw") {
          if (label === "1.1B") window.positionPaint.label = { x, y };
          if (label.startsWith("R:R ")) window.positionPaint.ratio = label;
          if (label === "$$$") window.positionPaint.liquidity.push({
            color: this.fillStyle, font: this.font, width: this.lineWidth, x, y,
          });
          if (["A", "F", "T", "**", "X", "N/A", "edited"].includes(label)) {
            window.positionPaint.marks[label] = { x, y, color: this.fillStyle };
          }
        }
        return fillText.call(this, label, x, y, ...args);
      };
      CanvasRenderingContext2D.prototype.arc = function (x, y, radius, ...args) {
        if (this.canvas.id === "draw" && radius === 5) lastCircle.set(this, { x, y });
        return arc.call(this, x, y, radius, ...args);
      };
      CanvasRenderingContext2D.prototype.beginPath = function () {
        lastCircle.delete(this);
        return beginPath.call(this);
      };
      CanvasRenderingContext2D.prototype.fill = function (...args) {
        const circle = lastCircle.get(this);
        if (circle && this.fillStyle === "#ffffff") window.positionPaint.handles.push(circle);
        return fill.apply(this, args);
      };
    });
    const key = `market-canvas:${raw.id}:indicator-overrides:v1`;
    const id = "indicator:bullish:position:stable%3Abuy";
    const row = page.locator(`[data-indicator-object="${id}"]`);
    const readOverride = () => page.evaluate(([key, id]) => JSON.parse(localStorage.getItem(key) || "{}")[id] ?? null, [key, id]);
    const waitForLabel = async (shown) => {
      await page.waitForFunction(expected => Boolean(window.positionPaint.label) === expected, shown, { timeout: 6_000 });
    };
    const openIndicator = () => page.locator("#indicatorBtn").click();
    const closeIndicator = () => page.locator("#closeIndicator").click();
    const openPositions = async () => {
      await page.locator('[data-indicator-tab="inputs"]').click();
      const header = page.locator('[data-indicator-page="inputs"] [data-style-group="positions"] .style-group-header');
      if (await header.getAttribute("aria-expanded") !== "true") await header.click();
    };
    await page.addInitScript(chartId => sessionStorage.setItem(`chart-visible-bars:${chartId}:5`, "340"), raw.chartId);
    await page.goto(`${origin}/?chartId=${raw.chartId}&tf=5`, { waitUntil: "domcontentloaded" });
    await page.locator("#cacheStatusFooter[data-state='cache']").waitFor();
    await waitForLabel(false);
    const waitForLiquidity = count => page.waitForFunction(expected =>
      window.positionPaint.liquidity.length === expected
      && window.positionPaint.liquidity.every(({ color, font, width }) =>
        color === "#b8b8b8" && font.includes("10px") && width === 0.5), count);
    await waitForLiquidity(1);
    await openIndicator();
    await page.locator('[data-indicator-tab="inputs"]').click();
    await openPositions();
    const positionToggle = page.locator("label:has(#position1_1BVisible)");
    assert.equal(await positionToggle.locator("input").isChecked(), false);
    await positionToggle.click();
    await waitForLabel(true);
    const collectedLiquidity = page.locator("label:has(#liquidityCollectedVisible)");
    const repeatedLiquidity = page.locator("label:has(#liquidityRepeatedVisible)");
    assert.equal(await collectedLiquidity.locator("input").isChecked(), false);
    assert.equal(await repeatedLiquidity.locator("input").isChecked(), false);
    await collectedLiquidity.click();
    await waitForLiquidity(1);
    await repeatedLiquidity.click();
    await waitForLiquidity(2);
    await collectedLiquidity.click();
    await waitForLiquidity(1);
    await collectedLiquidity.click();
    await waitForLiquidity(2);
    assert.equal(applies, 0);
    await closeIndicator();
    await page.locator("#objectTreeBtn").click();
    await row.waitFor();
    for (const objectId of ["indicator:bullish:e:0:verdict", "indicator:bullish:e:0:stars",
      "indicator:bullish:e:0:x", "indicator:bullish:stopall:0:na", "indicator:market:bullish:trend:fixture:line",
      "indicator:market:bullish:trend:fixture:time", `indicator:bullish:liquidity:${candles[160].time}`]) {
      await page.locator(`[data-indicator-object="${objectId}"]`).waitFor();
    }
    assert.equal(await page.locator('[data-indicator-object="indicator:market:bullish:trend:fixture:icon"]').count(), 0);
    assert.equal(await row.locator(".object-name strong").textContent(), "1.1B");
    await row.locator(".object-name").click();
    const extendLiquidity = page.getByRole("button", { name: "Extend liquidity line by 200 candles" });
    assert.ok(await extendLiquidity.isHidden());
    assert.equal(await page.locator("#positionTarget").inputValue(), "135");
    assert.equal(await page.locator("#positionStop").inputValue(), "115");
    assert.equal(await page.locator("#positionBars").inputValue(), "200");
    assert.equal(await page.evaluate(() => window.positionPaint.ratio), "R:R 4");
    await page.locator("#lockDrawing").click();
    await page.locator("#positionBars").fill("40");
    await page.locator("#positionBars").press("Tab");
    await page.locator("#positionTarget").fill("133");
    await page.locator("#positionTarget").press("Tab");
    assert.equal((await readOverride()).positionEdit.target, 133);
    await page.locator("#positionStop").fill("114");
    await page.locator("#positionStop").press("Tab");
    assert.equal((await readOverride()).positionEdit.stop, 114);
    await page.waitForFunction(() => window.positionPaint.ratio === "R:R 2.8");
    await page.locator("#objectTreeBtn").click();

    const bounds = await page.locator("#chart").boundingBox();
    const drag = async ({ x, y }, dx, dy) => {
      await page.mouse.move(bounds.x + x, bounds.y + y);
      await page.mouse.down();
      await page.mouse.move(bounds.x + x + dx, bounds.y + y + dy, { steps: 5 });
      await page.mouse.up();
    };
    const paint = () => page.evaluate(() => window.positionPaint);
    const marks = (await paint()).marks;
    assert.ok(marks.F.y < marks["**"].y && marks["**"].y < marks.X.y);
    assert.ok(marks.T.y < marks["N/A"].y);
    assert.equal(marks.X.color, "#808080");
    assert.equal(marks["N/A"].color, "#808080");
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin });
    await page.mouse.dblclick(bounds.x + marks.F.x, bounds.y + marks.F.y + 4);
    await page.waitForFunction(async () => (await navigator.clipboard.readText()).endsWith("|  bullish | E5 Red (F)"));
    await page.mouse.dblclick(bounds.x + marks["N/A"].x, bounds.y + marks["N/A"].y + 3);
    await page.waitForFunction(async () => (await navigator.clipboard.readText()).endsWith("|  bullish | StopAll-1 (T) N/A"));
    await page.mouse.dblclick(bounds.x + marks.A.x, bounds.y + marks.A.y + 3);
    await page.waitForFunction(async () => (await navigator.clipboard.readText()).endsWith("|  bullish | A"));
    assert.ok(await page.locator("#indicatorModal").isHidden());
    const liquidity = (await paint()).liquidity[0];
    const liquidityId = `indicator:bullish:liquidity:${candles[160].time}`;
    const readLiquidityEdit = () => page.evaluate(([storeKey, objectId]) =>
      JSON.parse(localStorage.getItem(storeKey) || "{}")[objectId]?.liquidityEdit ?? null, [key, liquidityId]);
    const selectLiquidity = () => page.mouse.click(bounds.x + liquidity.x, bounds.y + liquidity.y);
    const rightEdge = async () => Math.max(...(await paint()).liquidityStroke
      .filter(({ y }) => y === liquidity.y).map(({ x }) => x));
    const originalEdge = await rightEdge();
    const barWidth = (originalEdge - liquidity.x) * 2 / (235 - 160);
    await selectLiquidity();
    assert.equal(await extendLiquidity.textContent(), "+200");
    await extendLiquidity.click();
    // Four actual candles follow the original right endpoint, with a market gap.
    const extendedTime = candles.at(-1).time + (200 - 4) * 5;
    const extended = { a: { time: candles[160].time, price: 105 }, b: { time: extendedTime, price: 105 } };
    assert.deepEqual(await readLiquidityEdit(), extended);
    assert.ok(Math.abs(await rightEdge() - originalEdge - 200 * barWidth) < 1);
    await extendLiquidity.press("Enter");
    assert.deepEqual(await readLiquidityEdit(), { ...extended, b: { time: extendedTime + 200 * 5, price: 105 } });
    const shorten = page.getByRole("button", { name: "Shorten liquidity line by 200 candles" });
    await shorten.click();
    assert.deepEqual(await readLiquidityEdit(), extended);
    await page.locator("#undoBtn").click();
    assert.deepEqual(await readLiquidityEdit(), { ...extended, b: { time: extendedTime + 200 * 5, price: 105 } });
    await page.locator("#undoBtn").click();
    assert.deepEqual(await readLiquidityEdit(), extended);
    await page.locator("#undoBtn").click();
    assert.equal(await readLiquidityEdit(), null);
    await selectLiquidity();
    await page.locator("#lockDrawing").click();
    await page.keyboard.down("Shift");
    await drag(liquidity, 35, 12);
    await page.keyboard.up("Shift");
    const liquidityEdit = await readLiquidityEdit();
    assert.equal(liquidityEdit.a.price, liquidityEdit.b.price);
    assert.notEqual(liquidityEdit.a.time, candles[160].time);
    await page.locator("#deleteDrawing").click();
    await waitForLiquidity(1);
    await page.keyboard.press("Control+z");
    await waitForLiquidity(2);
    await page.mouse.click(bounds.x + marks.X.x, bounds.y + marks.X.y + 4);
    assert.equal(await page.locator("#objectText").inputValue(), "X");
    await page.locator("#lockDrawing").click();
    await page.locator("#objectText").fill("edited");
    await page.waitForFunction(() => Boolean(window.positionPaint.marks.edited));
    const edited = (await paint()).marks.edited;
    await drag({ ...edited, y: edited.y + 4 }, 32, 14);
    const movedMarker = (await paint()).marks.edited;
    assert.ok(movedMarker.x > edited.x && movedMarker.y > edited.y);
    await page.locator("#deleteDrawing").click();
    await page.waitForFunction(() => !window.positionPaint.marks.edited);
    assert.ok((await paint()).marks["**"]);
    const { label } = await paint();
    await drag({ x: label.x, y: label.y - 10 }, 24, 12);
    const moved = (await readOverride()).positionEdit;
    assert.ok(moved.time > position.entryTime, JSON.stringify({ moved, label }));
    assert.ok(moved.entry < Number(position.entryPrice));
    assert.equal(moved.bars, 40);

    for (const [handleIndex, towardIndex] of [[4, 0], [5, 2]]) {
      const before = (await readOverride()).positionEdit;
      const entryHandles = (await paint()).handles;
      const handle = entryHandles[handleIndex];
      const dy = (entryHandles[towardIndex].y - handle.y) * 0.35;
      await drag(handle, 1, dy);
      const after = (await readOverride()).positionEdit;
      assert.ok((before.entry - after.entry) * dy > 0, "The indicator entry should follow the vertical drag");
      assert.deepEqual({ ...after, entry: before.entry }, before);
    }
    const verticalEntry = (await readOverride()).positionEdit.entry;
    const handles = (await paint()).handles;
    assert.equal(handles.length, 6);
    const [leftEntry, rightEntry] = handles.slice(-2);
    const pixelsPerBar = (rightEntry.x - leftEntry.x) / moved.bars;
    await drag(leftEntry, -(205 - moved.bars) * pixelsPerBar, 0);
    const leftResized = (await readOverride()).positionEdit;
    const rightAfterLeftDrag = (await paint()).handles.at(-1);
    assert.ok(leftResized.bars > 200);
    assert.ok(leftResized.time < moved.time);
    assert.ok(Math.abs(rightAfterLeftDrag.x - rightEntry.x) < 1);
    await drag(rightAfterLeftDrag, 34, 0);
    const resized = (await readOverride()).positionEdit;
    assert.ok(resized.bars > leftResized.bars);
    assert.equal(resized.time, leftResized.time);
    assert.equal(resized.entry, verticalEntry);
    await page.locator("#undoBtn").click();
    assert.deepEqual((await readOverride()).positionEdit, leftResized);
    await page.locator("#redoBtn").click();
    assert.deepEqual((await readOverride()).positionEdit, resized);

    await openIndicator();
    await openPositions();
    assert.deepEqual(await page.locator('[data-indicator-page="inputs"] .style-group-header')
      .evaluateAll(headers => headers.map(header => header.getAttribute("aria-expanded"))),
    ["true", "true", "true", "true", "true"]);
    await page.locator('[data-direction="bearish"]').click();
    await waitForLabel(true);
    assert.ok((await paint()).marks["N/A"]);
    assert.equal(applies, 0);
    await Promise.all([
      page.waitForResponse(response => new URL(response.url()).pathname === "/api/reactions" && response.status() === 422),
      page.locator("#applyIndicator").click(),
    ]);
    await page.waitForFunction(() => !document.querySelector("#applyIndicator").disabled);
    await waitForLabel(true);
    assert.ok((await paint()).marks["N/A"]);
    if (await page.locator("#toastClose").isVisible()) await page.locator("#toastClose").click();
    if (await page.locator("#indicatorModal").isHidden()) await openIndicator();
    await page.locator('[data-direction="bullish"]').click();
    for (const [control, mark] of [["foundationStarsVisible", "**"], ["foundationXVisible", "X"], ["secondaryNaVisible", "N/A"]]) {
      await page.locator(`label:has(#${control})`).click();
      await page.waitForFunction(label => !window.positionPaint.marks[label], mark);
      await page.locator(`label:has(#${control})`).click();
      if (mark !== "X") await page.waitForFunction(label => Boolean(window.positionPaint.marks[label]), mark);
    }
    const groups = page.locator("#indicator-configure-positions fieldset");
    assert.deepEqual(await groups.locator("legend").allTextContents(), ["Buy", "Sell"]);
    assert.deepEqual(await groups.locator("label > span > b").allTextContents(), [
      "1.1B", "1.2B", "1.3B", "2.1B", "2.2B", "2.3B", "3.1B", "3.2B", "3.3B",
      "1.1S", "1.2S", "1.3S", "2.1S", "2.2S", "2.3S", "3.1S", "3.2S", "3.3S",
    ]);
    const buyToggle = groups.getByRole("checkbox", { name: "Toggle 1.1B" });
    const clickBuyToggle = () => groups.locator("label").filter({ has: page.locator("#position1_1BVisible") }).click();
    await clickBuyToggle();
    await waitForLabel(false);
    await clickBuyToggle();
    await waitForLabel(true);
    const apply = page.locator("#applyIndicator");
    const isApply = request => new URL(request.url()).pathname === "/api/reactions";
    await Promise.all([page.waitForRequest(isApply), apply.click()]);
    const cancel = page.getByRole("button", { name: "Cancel calculation" });
    await cancel.click();
    await page.locator("#indicatorLoading").waitFor({ state: "hidden" });
    assert.match(await page.locator("#indicatorStatus").textContent(), /Calculation cancelled/);
    assert.equal(await apply.isEnabled(), true);
    assert.equal(await apply.evaluate(button => button === document.activeElement), true);
    await waitForLabel(true);
    assert.deepEqual((await readOverride()).positionEdit, resized);
    releaseCancelledApply.resolve();
    await apply.click();
    const steps = page.locator("#calculationSteps");
    const positionsStage = steps.locator('[data-stage="Evaluate positions - Bullish"]');
    const progress = page.locator(".calculation-track");
    await positionsStage.waitFor();
    assert.equal(await progress.getAttribute("aria-valuenow"), "0");
    assert.match(await positionsStage.innerText(), /Pending/);
    assert.ok(await steps.locator("li").count() > 25);
    const publish = event => page.evaluate(value => window.calculationProgress.dispatchEvent(
      new MessageEvent("message", { data: JSON.stringify(value) }),), event);
    await publish({ status: "started", label: "Evaluate positions - Bullish" });
    assert.match(await positionsStage.innerText(), /Running/);
    await publish({ status: "completed", label: "Evaluate positions - Bullish", durationMs: 25 });
    assert.match(await positionsStage.innerText(), /Done.*25\.00ms/s);
    const interim = Number(await progress.getAttribute("aria-valuenow"));
    assert.ok(interim > 0 && interim < 100);
    await publish({ status: "started", label: "Evaluate positions - Bullish" });
    assert.equal(Number(await progress.getAttribute("aria-valuenow")), interim, "Another pass cannot move completion backward");
    await publish({ status: "completed", label: "Evaluate positions - Bullish", durationMs: 5 });
    assert.match(await positionsStage.innerText(), /2×.*Done.*30\.00ms/s);
    await publish({ status: "completed", label: "Start Python calculation", durationMs: 30 });
    assert.match(await steps.locator('[data-stage="Evaluate positions - Bearish"]').innerText(), /Not needed/);
    releaseApply.resolve();
    await page.waitForFunction(() => document.querySelector("#indicatorModal").classList.contains("hidden"));
    assert.equal(applies, 2);
    const progressLabels = await page.locator("#calculationSteps .calculation-stage-copy b").allTextContents();
    for (const label of ["HTTP request and server", "Response parsing", "Prepare chart objects", "Canvas render"]) {
      assert.ok(progressLabels.includes(label), progressLabels.join(", "));
    }
    assert.equal(await page.locator("#calculationPercent").textContent(), "100%");
    assert.deepEqual((await readOverride()).positionEdit, resized);
    await openIndicator();
    await page.locator('[data-indicator-tab="info"]').click();
    const positionsActivity = page.locator(".info-positions");
    await positionsActivity.locator("summary").click();
    assert.match(await positionsActivity.innerText(), /1\.1B.*\n.*Entry 119.*Stop 115.*Target 135/);
    await closeIndicator();
    await page.locator("#realtimeChartBtn").click();
    const realtime = page.locator("#realtimeChartPopup");
    if (!(await realtime.locator("#realtimeChartIndicator").isEnabled())) {
      await realtime.locator("[data-enable]").click();
    }
    await realtime.getByRole("switch", { name: "Live calculation" }).check();
    await page.keyboard.press("Escape");
    await page.locator("#objectTreeBtn").click();
    await page.locator('[data-indicator-object="indicator:bullish:position:another"]').waitFor({ timeout: 18_000 });
    const { requestId: originalRequestId, ...original } = liveRequests[0];
    const { requestId: retryRequestId, ...retry } = liveRequests[3];
    assert.ok(originalRequestId && retryRequestId && originalRequestId !== retryRequestId);
    assert.deepEqual(retry, original);
    assert.ok(readinessChecks >= 2);
    assert.equal(applies, 2);
    const { entries } = await (await fetch(`${origin}/api/error-journal`)).json();
    assert.ok(!entries.some(entry => ["REALTIME_INDICATOR_CONTINUATION_DEFERRED", "REALTIME_INDICATOR_CONNECTION_UNAVAILABLE"].includes(entry.event)));
    assert.deepEqual((await readOverride()).positionEdit, resized);
    await row.locator(".object-name").click();
    await page.locator("#deleteDrawing").click();
    assert.equal((await readOverride()).hidden, true);
    await waitForLabel(false);
    await row.locator('.object-quick-action[data-action="visibility"]').click();
    await waitForLabel(true);

    await openIndicator();
    await openPositions();
    await clickBuyToggle();
    await closeIndicator();
    await waitForLabel(false);
    await page.reload();
    await openIndicator();
    await openPositions();
    assert.equal(await buyToggle.isChecked(), false);
    await clickBuyToggle();
    await waitForLabel(true);
    assert.deepEqual((await readOverride()).positionEdit, resized);
    assert.equal(position.targetPrice, "135");
    const master = page.locator('.master-switch[title="Enable indicator"]');
    await Promise.all([
      page.waitForResponse(response => new URL(response.url()).pathname === "/api/workspace-preferences"
        && response.request().method() === "PATCH" && response.request().postDataJSON().value?.enabled === false),
      master.click(),
    ]);
    await page.reload();
    await page.locator('#cacheStatusFooter[data-state="cache"]').waitFor();
    await openIndicator();
    assert.equal(await page.locator("#indicatorEnabled").isChecked(), false);
    await waitForLabel(false);
    await master.click();
    await waitForLabel(true);
    await closeIndicator();
    if (await page.locator("#objectTree").isHidden()) await page.locator("#objectTreeBtn").click();
    const generatedLabel = page.locator('[data-indicator-object="indicator:bullish:a:0"]');
    await generatedLabel.locator('[data-action="visibility"]').first().click();
    assert.ok(await generatedLabel.evaluate(element => element.classList.contains("muted")));
    await openIndicator();
    await page.locator("#templateBtn").click();
    await page.getByRole("menuitem", { name: "Reset defaults" }).click();
    await closeIndicator();
    if (await page.locator("#objectTree").isHidden()) await page.locator("#objectTreeBtn").click();
    assert.ok(await generatedLabel.evaluate(element => !element.classList.contains("muted")));
    assert.equal(await readOverride(), null);
    await page.locator("#undoBtn").click();
    assert.ok(await generatedLabel.evaluate(element => element.classList.contains("muted")));
    await page.locator("#redoBtn").click();
    assert.ok(await generatedLabel.evaluate(element => !element.classList.contains("muted")));
    assert.equal(await readOverride(), null);
    assert.deepEqual(pageErrors, []);
  } finally {
    await browser?.close();
    await server?.close();
    if (previous === undefined) delete process.env.TRADINGBOT_LOCAL_STATE_ROOT;
    else process.env.TRADINGBOT_LOCAL_STATE_ROOT = previous;
    assert.equal(path.dirname(stateRoot), tempRoot);
    await fs.rm(stateRoot, { recursive: true, force: true });
  }
});
