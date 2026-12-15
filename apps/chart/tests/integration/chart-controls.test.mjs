import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { createChartScreenshotApi } from "../../server/chart-screenshot.js";
import { useExactApi } from "../../server/api-routing.js";
import { createRawResourceStore } from "../../server/raw-resource-store.js";

const root = fileURLToPath(new URL("../../", import.meta.url));
const executablePath = [process.env.TRADINGBOT_TEST_CHROMIUM,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
].find(candidate => candidate && existsSync(candidate));

test("chart navigation, locked positions, screenshots and saved price alerts work in Chromium", {
  skip: !executablePath && "Chromium or Edge is required",
  timeout: 55_000,
}, async () => {
  const tmp = path.join(root, "state", "tmp");
  await fs.mkdir(tmp, { recursive: true });
  const stateRoot = await fs.mkdtemp(path.join(tmp, "chart-controls-"));
  const previous = process.env.TRADINGBOT_LOCAL_STATE_ROOT;
  process.env.TRADINGBOT_LOCAL_STATE_ROOT = stateRoot;
  let server, browser;
  try {
    const store = createRawResourceStore({ rootDir: path.join(stateRoot, "data", "raw") });
    const make = (time, close) => ({ time, open: close, close, high: close + 1, low: close - 1 });
    const first = 1_795_000_020;
    const gold = store.write({ broker: "FOREXCOM", symbol: "XAUUSD", timeframe: "5S",
      candles: Array.from({ length: 240 }, (_, index) => {
        const candle = make(first + index * 5, 95 + index / 4);
        if (index === 238) candle.open = candle.close + 0.5;
        if (index === 239) candle.open = candle.close - 0.5;
        return candle;
      }) });
    const denseCount = 110_000;
    const distantTouch = denseCount - 1 - 12_000;
    const dense = store.write({ broker: "TEST", symbol: "DENSE", timeframe: "5S",
      candles: Array.from({ length: denseCount }, (_, index) => {
        const candle = make(first + index * 5, 95 + index / 250);
        if (index === distantTouch) candle.high = 537;
        return candle;
      }) });
    const pictures = path.join(stateRoot, "pictures");
    server = await createServer({
      root, configFile: path.join(root, "vite.config.js"), configLoader: "native",
      cacheDir: path.join(stateRoot, "vite-cache"), server: { port: 0, host: "127.0.0.1", ws: false },
      plugins: [{
        name: "chart-control-fixture", enforce: "pre",
        configureServer(vite) {
          const save = createChartScreenshotApi({
            pictures, findChart: id => id === gold.chartId ? gold : null,
          });
          useExactApi(vite.middlewares, "/api/chart-screenshot", (req, res, next) => {
            if (req.method === "POST") return save(req, res);
            return next();
          });
        },
        transform(source, id) {
          if (!id.replaceAll("\\", "/").endsWith("/src/main.js")) return;
          return source + `
            window.chartControlFixture = {
              chart, series, state, drawAll, canonicalCoordinateAtTime, refreshSymbolInventory, inputFromTehran,
              positionGeometry, hitTest, lastPriceLabel,
            };
          `;
        },
      }],
    });
    await server.listen();
    const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
    assert.equal((await fetch(origin + "/api/chart-screenshot")).status, 405);
    browser = await chromium.launch({ executablePath, headless: true });
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.grantPermissions(["clipboard-read", "clipboard-write", "notifications"], { origin });
    const page = await context.newPage();
    page.setDefaultTimeout(8_000);
    await page.addInitScript(() => {
      window.deliveredPriceAlerts = [];
      window.alertAudioStops = [];
      const stop = AudioBufferSourceNode.prototype.stop;
      AudioBufferSourceNode.prototype.stop = function (...args) {
        window.alertAudioStops.push(args.length ? "scheduled" : "manual");
        return stop.apply(this, args);
      };
      window.Notification = class extends window.Notification {
        constructor(title, options) {
          super(title, options);
          window.deliveredPriceAlerts.push({ title, body: options.body });
        }
      };
    });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    async function open(file) {
      await page.goto(`${origin}/chart?chartId=${file.chartId}&tf=5`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(id => {
        const view = window.chartControlFixture;
        const first = view?.state.data[0];
        return view?.state.file?.chartId === id && first
          && document.querySelector("#loading")?.classList.contains("hidden")
          && view.chart.timeScale().getVisibleLogicalRange()
          && Number.isFinite(view.series.priceToCoordinate(first.close));
      }, file.chartId);
    }

    async function center(last) {
      await page.evaluate(() => {
        const { chart, series } = window.chartControlFixture;
        chart.timeScale().applyOptions({ barSpacing: .2 });
        const prices = series.priceScale().getVisibleRange();
        series.priceScale().setVisibleRange({ from: prices.from - 1000, to: prices.to + 1000 });
      });
      await page.locator(last ? "#navGoLast" : "#navGoFirst").click();
      await page.waitForFunction(last => {
        const q = window.chartControlFixture;
        const candle = q.state.data.at(last ? -1 : 0);
        const scale = q.chart.timeScale();
        const h = document.querySelector("#chart").clientHeight - scale.height();
        const x = q.canonicalCoordinateAtTime(candle.time);
        const y = q.series.priceToCoordinate((candle.high + candle.low) / 2);
        const priceRange = q.series.priceScale().getVisibleRange();
        return Math.abs(x - scale.width() / 2) <= 5 && Math.abs(y - h / 2) <= 2
          && Math.abs(scale.options().barSpacing - 8) < .02 && priceRange.to - priceRange.from < 100;
      }, last);
    }

    function readAlertPaint(startIndex, range) {
      return page.evaluate(async ({ startIndex, range }) => {
        const { chart, state, drawAll, canonicalCoordinateAtTime } = window.chartControlFixture;
        const scale = chart.timeScale();
        const previous = range ? scale.getVisibleLogicalRange() : null;
        if (range) {
          scale.setVisibleLogicalRange(range);
          await new Promise(resolve => requestAnimationFrame(resolve));
        }
        const ctx = document.querySelector(".price-alert-layer").getContext("2d");
        const { moveTo, lineTo, stroke } = ctx;
        const points = [];
        const strokes = [];
        let pathStart = 0;
        let style;
        const isAlert = () => ctx.getLineDash()[0]?.toFixed(2) === "0.65";
        ctx.moveTo = function (x, y) {
          if (isAlert()) points.push(["move", x, y]);
          moveTo.call(this, x, y);
        };
        ctx.lineTo = function (x, y) {
          if (isAlert()) points.push(["line", x, y]);
          lineTo.call(this, x, y);
        };
        ctx.stroke = function (...args) {
          if (isAlert()) {
            const dash = this.getLineDash().map(value => Number(value.toFixed(2)));
            style = [Number(this.lineWidth.toFixed(2)), this.strokeStyle, dash, this.globalAlpha];
            strokes.push({ points: points.slice(pathStart), opacity: this.globalAlpha });
            pathStart = points.length;
          }
          return stroke.apply(this, args);
        };
        try {
          drawAll();
          return { style, points, strokes, right: scale.width(),
            start: canonicalCoordinateAtTime(state.data[startIndex].time) };
        } finally {
          Object.assign(ctx, { moveTo, lineTo, stroke });
          if (previous) scale.setVisibleLogicalRange(previous);
        }
      }, { startIndex, range });
    }

    async function assertLastPrice(price, color) {
      const actual = await page.evaluate(() => {
        const { chart, series, state, drawAll, lastPriceLabel } = window.chartControlFixture;
        const { price, color, axisLabelVisible } = lastPriceLabel.options();
        const image = chart.takeScreenshot();
        const scale = chart.timeScale();
        const width = scale.width();
        const y = series.priceToCoordinate(price);
        const pixels = image.getContext("2d").getImageData(width + 4, Math.round(y) - 5, 1, 11).data;
        const labelColors = [];
        for (let i = 0; i < pixels.length; i += 4) {
          labelColors.push("#" + Array.from(pixels.slice(i, i + 3), component =>
            component.toString(16).padStart(2, "0")).join(""));
        }
        const ctx = document.querySelector("#draw").getContext("2d");
        const { moveTo, lineTo, stroke } = ctx;
        const points = [];
        let line;
        const isLastPrice = () => ctx.getLineDash().join() === "1,3";
        ctx.moveTo = function (x, y) {
          if (isLastPrice()) points.push([x, y]);
          moveTo.call(this, x, y);
        };
        ctx.lineTo = function (x, y) {
          if (isLastPrice()) points.push([x, y]);
          lineTo.call(this, x, y);
        };
        ctx.stroke = function (...args) {
          if (isLastPrice()) line = { width: this.lineWidth, color: this.strokeStyle };
          return stroke.apply(this, args);
        };
        try {
          drawAll();
          const x = scale.logicalToCoordinate(state.chartRender.displayCount - 1);
          return { price, color, axisLabelVisible, labelColors, points, line, expectedPoints: [[x, y], [width, y]] };
        } finally {
          Object.assign(ctx, { moveTo, lineTo, stroke });
        }
      });
      assert.equal(actual.price, price);
      assert.equal(actual.color, color);
      assert.equal(actual.axisLabelVisible, true);
      assert.ok(actual.labelColors.includes(color), `Price scale label should render in ${color}`);
      assert.deepEqual(actual.points, actual.expectedPoints);
      assert.deepEqual(actual.line, { width: 1, color });
    }

    function assertAlertSegment({ points, start, right }) {
      assert.equal(points.length, 2);
      const [[move, left, y], [line, end, endY]] = points;
      assert.equal(move, "move");
      assert.equal(line, "line");
      assert.ok(Math.abs(left - Math.max(start, 0)) < 0.01);
      assert.equal(end, right);
      assert.equal(y, endY);
    }

    await open(dense);
    await center(false);
    await center(true);
    await page.evaluate(chartId => {
      const { chart, series, state } = window.chartControlFixture;
      const scale = chart.timeScale();
      const last = state.chartRender.displayCount - 1;
      scale.setVisibleLogicalRange({ from: last - 16_000, to: last + 25 });
      series.priceScale().setVisibleRange({ from: 524, to: 544 });
      const key = `qg:price-alerts:${chartId}`;
      localStorage.setItem(key, JSON.stringify([{ id: "dense-line", name: "Dense line", enabled: true, price: 537 }]));
      window.dispatchEvent(new StorageEvent("storage", { key }));
    }, dense.chartId);
    await page.waitForFunction(() => window.chartControlFixture.state.chartRender.stride > 1);
    const recentAlert = await readAlertPaint(distantTouch);
    assert.ok(recentAlert.start > 0 && recentAlert.start < recentAlert.right);
    assertAlertSegment(recentAlert);
    await assertLastPrice(534.996, "#089981");
    await page.evaluate(chartId => {
      const key = `qg:price-alerts:${chartId}`;
      const rules = JSON.parse(localStorage.getItem(key));
      rules.push({ id: "second-dense-line", name: "Second dense line", enabled: true, price: 530 });
      localStorage.setItem(key, JSON.stringify(rules));
      window.dispatchEvent(new StorageEvent("storage", { key }));
    }, dense.chartId);
    const denseAlertEdit = page.getByRole("button", { name: "Edit Dense line", exact: true });
    await denseAlertEdit.hover();
    const hovered = await readAlertPaint(distantTouch);
    assert.equal(hovered.strokes.length, 2);
    const [regular, extension] = hovered.strokes;
    assert.equal(regular.points.length, 4);
    const [, alertStart, alertY] = regular.points[0];
    assert.ok(alertStart > 0);
    assert.ok(regular.points[2][1] > alertStart, "Each alert has its own candle-touch boundary");
    assert.deepEqual(extension, { opacity: 1, points: [["move", alertStart, alertY], ["line", 0, alertY]] });
    await page.evaluate(() => {
      const ctx = document.querySelector(".price-alert-layer").getContext("2d");
      const stroke = ctx.stroke;
      const fade = window.alertExtensionFade = { sawPartial: false, opacity: 1 };
      ctx.stroke = function (...args) {
        if (this.getLineDash()[0]?.toFixed(2) === "0.65") {
          fade.opacity = this.lineDashOffset ? this.globalAlpha : 0;
          if (fade.opacity > 0 && fade.opacity < 1) fade.sawPartial = true;
        }
        return stroke.apply(this, args);
      };
      fade.restore = () => { ctx.stroke = stroke; };
    });
    await page.mouse.move(5, 5);
    await page.waitForFunction(() => window.alertExtensionFade.sawPartial && window.alertExtensionFade.opacity === 0);
    await page.evaluate(() => window.alertExtensionFade.restore());
    assert.equal((await readAlertPaint(distantTouch)).strokes.length, 1);

    const denseLatest = store.list().find(row => row.chartId === dense.chartId);
    const newTouch = { ...make(denseLatest.to + 5, 535.25), high: 537, open: 536 };
    await store.appendLatest(denseLatest, [newTouch], 5, store.version(denseLatest.id), new AbortController().signal);
    await page.evaluate(() => window.chartControlFixture.refreshSymbolInventory());
    await page.waitForFunction(time => window.chartControlFixture.state.data.at(-1)?.time === time, newTouch.time);
    const updatedAlert = await readAlertPaint(denseCount);
    assertAlertSegment({ ...updatedAlert, points: updatedAlert.points.slice(0, 2) });

    const revisedDense = store.list().find(row => row.chartId === dense.chartId);
    const correctedTouch = { ...newTouch, high: 536.5 };
    await store.appendLatest(revisedDense, [], 5, store.version(revisedDense.id), new AbortController().signal,
      { corrections: [correctedTouch] });
    await page.evaluate(() => window.chartControlFixture.refreshSymbolInventory());
    await page.waitForFunction(high => window.chartControlFixture.state.data.at(-1)?.high === high, correctedTouch.high);
    const correctedAlert = await readAlertPaint(distantTouch);
    assertAlertSegment({ ...correctedAlert, points: correctedAlert.points.slice(0, 2) });

    await center(true);
    await assertLastPrice(535.25, "#f23645");

    await center(false);
    await page.evaluate(() => window.chartControlFixture.series.priceScale().setVisibleRange({ from: 524, to: 544 }));
    const historicalAlert = await readAlertPaint(distantTouch);
    assert.ok(historicalAlert.start > historicalAlert.right);
    assert.deepEqual(historicalAlert.points, []);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await denseAlertEdit.hover();
    const historicalHover = await readAlertPaint(distantTouch);
    const historicalY = historicalHover.points[0]?.[2];
    assert.deepEqual(historicalHover.points, [["move", historicalHover.right, historicalY], ["line", 0, historicalY]]);
    await page.mouse.move(5, 5);
    assert.deepEqual((await readAlertPaint(distantTouch)).points, []);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.evaluate(chartId => {
      const key = `qg:price-alerts:${chartId}`;
      localStorage.removeItem(key);
      window.dispatchEvent(new StorageEvent("storage", { key }));
    }, dense.chartId);

    await page.locator("#timeframeMenuButton").click();
    await page.locator('[data-timeframe-select="30"]').click();
    await center(true);
    await assertLastPrice(535.25, "#089981");
    const bucketBefore = await page.evaluate(() => {
      const { state } = window.chartControlFixture;
      return { length: state.data.length, time: state.data.at(-1).time };
    });
    const nextInBucket = make(newTouch.time + 5, 534.5);
    const currentDense = store.list().find(row => row.chartId === dense.chartId);
    await store.appendLatest(currentDense, [nextInBucket], 5, store.version(currentDense.id), new AbortController().signal);
    await page.evaluate(() => window.chartControlFixture.refreshSymbolInventory());
    await page.waitForFunction(({ close, length, time }) => {
      const { state } = window.chartControlFixture;
      const candle = state.data.at(-1);
      return state.data.length === length && candle.time === time && candle.close === close;
    }, { ...bucketBefore, close: nextInBucket.close });
    await assertLastPrice(534.5, "#f23645");

    await open(gold);
    assert.equal(await page.locator("#updateDataBtn, #updateChoiceModal").count(), 0);
    const alertStatus = page.locator("#priceAlertStatusBtn");
    const alertList = page.locator("#priceAlertList");
    const category = name => alertList.locator(`[data-state="${name}"]`);
    assert.equal(await alertStatus.getAttribute("data-state"), "idle");
    assert.equal(await alertStatus.evaluate(button => getComputedStyle(button).color), "rgb(41, 98, 255)");
    assert.ok(await page.locator("#priceAlertStatusBtn + #realtimeChartBtn + .price-alert-divider + #cutCandlesBtn + #applyIndicatorRangeBtn").isVisible());
    assert.equal(await alertStatus.locator("svg").getAttribute("width"), "21");
    assert.equal(await alertStatus.locator(".price-alert-count").count(), 0);
    const status = await page.locator(".status-scroll").evaluate(el => getComputedStyle(el).zoom);
    assert.equal(status, "0.9");
    await center(false);
    await center(true);
    await assertLastPrice(154.75, "#089981");
    const candleTargets = await page.evaluate(() => {
      const { state, chart, series, inputFromTehran } = window.chartControlFixture;
      return state.data.slice(-3).map(candle => ({
        x: chart.timeScale().timeToCoordinate(candle.time),
        bodyY: series.priceToCoordinate((candle.open + candle.close) / 2),
        upperWickY: series.priceToCoordinate((candle.high + Math.max(candle.open, candle.close)) / 2),
        lowerWickY: series.priceToCoordinate((candle.low + Math.min(candle.open, candle.close)) / 2),
        time: inputFromTehran(candle.time).replace("T", " "),
      }));
    });
    const chartBounds = await page.locator("#chart").boundingBox();
    const [doji, red, green] = candleTargets;
    for (const [candle, color, y, dx] of [
      [red, "Red", red.bodyY, 2],
      [green, "Green", green.upperWickY, 0],
      [red, "Red", red.lowerWickY, 0],
      [doji, "Green", doji.bodyY, 0],
    ]) {
      await page.mouse.dblclick(chartBounds.x + candle.x + dx, chartBounds.y + y);
      await page.getByText("Candle information copied", { exact: true }).waitFor({ timeout: 1_500 });
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), `${color} ${candle.time}`);
      await page.locator("#toastClose").click();
    }
    await page.mouse.dblclick(chartBounds.x + green.x + 2, chartBounds.y + green.upperWickY);
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), `Green ${doji.time}`);
    const arrow = page.locator("#navGoLast");
    await arrow.hover();
    await page.waitForFunction(() => getComputedStyle(document.querySelector("#navGoLast")).opacity === "1");
    await page.mouse.move(5, 5);
    assert.equal(await arrow.evaluate(el => getComputedStyle(el).opacity), "1");
    await page.waitForFunction(() => getComputedStyle(document.querySelector("#navGoLast")).opacity === "0.1");

    const clipped = await page.evaluate(() => {
      const { state, chart, series, drawAll } = window.chartControlFixture;
      const scale = chart.timeScale();
      const canvas = document.querySelector("#draw");
      const height = canvas.clientHeight - scale.height(), width = scale.width();
      const price = series.coordinateToPrice(height / 2);
      state.drawings.push({ id: "axes-fixture", type: "hline", a: { time: state.data.at(-1).time, price }, style: {
        stroke: "#ff0000", fill: "#ff0000", width: 4, opacity: 1, style: "solid",
      } });
      drawAll();
      const context = canvas.getContext("2d");
      const at = (x, y) => context.getImageData(x * devicePixelRatio, y * devicePixelRatio, 1, 1).data[3];
      return [at(20, height / 2), at(width + 2, height / 2), at(20, height + 2)];
    });
    assert.ok(clipped[0] > 0);
    assert.deepEqual(clipped.slice(1), [0, 0]);

    const written = page.waitForResponse(response => response.url().includes("/api/chart-screenshot?"));
    await page.locator("#screenshotBtn").click();
    const response = await written;
    assert.equal(response.status(), 201);
    const { date, filename } = await response.json();
    assert.match(filename, /^FOREXCOM_XAUUSD_\d{4}(?:_\d{2}){5}\.png$/);
    await page.waitForFunction(() => document.querySelector("#toastMessage").textContent.includes("Copied to clipboard"));
    const saved = await fs.readFile(path.join(pictures, "QG chart workstation", date, filename));
    const samePixels = await page.evaluate(async dataUrl => {
      const [item] = await navigator.clipboard.read();
      async function pixels(blob) {
        const bitmap = await createImageBitmap(blob);
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(bitmap, 0, 0);
        bitmap.close();
        const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", image.data));
        return [image.width, image.height, ...digest].join(",");
      }
      return await pixels(await item.getType("image/png")) === await pixels(await (await fetch(dataUrl)).blob());
    }, `data:image/png;base64,${saved.toString("base64")}`);
    assert.ok(samePixels, "The clipboard and disk capture must show the same image");

    const bounds = await page.locator("#chart").boundingBox();
    const plotWidth = await page.evaluate(() => window.chartControlFixture.chart.timeScale().width());
    await page.mouse.move(bounds.x + plotWidth / 2, bounds.y + 170);
    const trigger = page.getByRole("button", { name: "Create price alert" });
    await page.waitForFunction(() => document.querySelector("#priceAlertTrigger").classList.contains("is-tracking"));
    await trigger.click();
    const dialog = page.locator("#priceAlertDialog");
    assert.ok(await dialog.isVisible());
    assert.equal(await dialog.getByLabel("Condition", { exact: true }).count(), 0);
    assert.equal(await trigger.evaluate(button => getComputedStyle(button).backgroundColor), "rgba(0, 0, 0, 0)");
    assert.equal(await dialog.getByLabel("Alert name").inputValue(), "alert-1");
    assert.ok(await dialog.getByLabel("In-app notification").isChecked());
    assert.ok(await dialog.getByLabel("System notification").isChecked());
    assert.equal(await dialog.getByLabel("Tone").inputValue(), "chime");
    assert.equal(await dialog.getByLabel("Volume").inputValue(), "100");
    assert.equal(await dialog.getByLabel("Seconds").inputValue(), "5");
    assert.ok(Number(await dialog.getByLabel("Price", { exact: true }).inputValue()) > 0);
    await dialog.getByLabel("Price", { exact: true }).fill("156");
    await dialog.locator('select[name="expiry"]').selectOption("date");
    await dialog.locator("#dateTimePicker").waitFor({ state: "visible" });
    await page.keyboard.press("Escape");
    await page.locator("#dateTimePicker").waitFor({ state: "hidden" });
    assert.ok(await dialog.isVisible());
    await dialog.getByRole("button", { name: "Choose expiration date and time" }).click();
    assert.equal(await dialog.locator("#pickerDays button").count(), 42);
    await dialog.locator("#pickerSave").click();
    await dialog.getByLabel("Message").fill("Gold crossed the test level");
    assert.equal(await dialog.getByLabel("Tone").locator("option").count(), 6);
    await dialog.getByLabel("Tone").selectOption("pulse");
    await dialog.getByLabel("Volume").fill("35");
    await dialog.getByLabel("Playback").selectOption("manual");
    await dialog.getByRole("button", { name: "Test sound" }).click();
    await dialog.getByRole("button", { name: "Stop sound" }).click();
    await dialog.getByRole("button", { name: "Create alert" }).click();
    await dialog.waitFor({ state: "hidden" });
    const edit = name => page.getByRole("button", { name: `Edit ${name}`, exact: true });
    const priceLabel = name => page.locator(".price-alert-line").filter({ has: edit(name) }).locator(".price-alert-price-label");
    const copy = name => page.getByRole("button", { name: `Duplicate ${name}`, exact: true });
    const remove = name => page.getByRole("button", { name: `Delete ${name}`, exact: true });
    const confirmDeletion = name => page.getByRole("button", { name: `Confirm deletion of ${name}`, exact: true });
    const rules = () => page.evaluate(id => JSON.parse(localStorage.getItem("qg:price-alerts:" + id)), gold.chartId);
    await edit("alert-1").waitFor();
    assert.equal(await alertStatus.getAttribute("data-state"), "active");
    await page.waitForFunction(() => getComputedStyle(document.querySelector("#priceAlertStatusBtn")).color === "rgb(8, 116, 77)");
    const shortHistoryAlert = await readAlertPaint(0, { from: -20, to: 260 });
    assert.ok(shortHistoryAlert.start > 0 && shortHistoryAlert.start < shortHistoryAlert.right,
      `The first candle should be inside the plot: ${JSON.stringify(shortHistoryAlert)}`);
    assertAlertSegment(shortHistoryAlert);
    assert.deepEqual(shortHistoryAlert.style, [.6, "#000000", [.65, 4], 1]);
    const toolbar = page.getByRole("group", { name: "alert-1 at 156" });
    const originalLabel = priceLabel("alert-1");
    await originalLabel.waitFor();
    assert.equal(await originalLabel.textContent(), "156.00");
    const priceText = originalLabel.locator("span");
    assert.ok(await priceText.isHidden());
    assert.equal(await originalLabel.evaluate(element => getComputedStyle(element, "::before").width), "7px");
    const labelBounds = await originalLabel.boundingBox();
    const toolbarBounds = await toolbar.boundingBox();
    assert.ok(labelBounds.x >= toolbarBounds.x + toolbarBounds.width);
    assert.ok(labelBounds.x >= bounds.x + plotWidth);
    await page.getByRole("button", { name: "Hide drawings" }).click();
    assert.ok(await originalLabel.isHidden());
    assert.deepEqual((await readAlertPaint(0)).points, []);
    await page.getByRole("button", { name: "Show drawings" }).click();
    assert.ok(await originalLabel.isVisible());
    assertAlertSegment(await readAlertPaint(0));
    await toolbar.hover();
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".price-alert-line-actions")).opacity === "1");
    await priceText.waitFor({ state: "visible" });
    await page.mouse.move(5, 5);
    assert.equal(await toolbar.evaluate(el => getComputedStyle(el).opacity), "1");
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".price-alert-line-actions")).opacity === "0.1");
    assert.ok(await originalLabel.isVisible());
    await priceText.waitFor({ state: "hidden", timeout: 3_000 });
    await originalLabel.hover();
    await priceText.waitFor({ state: "visible" });
    await priceText.waitFor({ state: "hidden", timeout: 3_000 });
    const capturesWithAlertState = [];
    for (const hide of [false, true]) {
      if (hide) {
        await page.evaluate(() => {
          window.chartControlFixture.state.drawingsVisible = false;
          window.chartControlFixture.drawAll();
        });
      }
      const capture = page.waitForResponse(response => response.url().includes("/api/chart-screenshot?"));
      await page.locator("#screenshotBtn").click();
      const saved = await capture;
      assert.equal(saved.status(), 201);
      const { date, filename } = await saved.json();
      const bytes = await fs.readFile(path.join(pictures, "QG chart workstation", date, filename));
      capturesWithAlertState.push(bytes.toString("base64"));
    }
    // Both captures use the same chart contents, with the timestamp header changing independently.
    const matchingPlot = await page.evaluate(async buffers => {
      const plots = await Promise.all(buffers.map(async base64 => {
        const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(bitmap, 0, 0);
        // The text overlay reaches 92 CSS px and this capture uses a 2x backing store.
        const plotTop = 92 * 2;
        const pixels = ctx.getImageData(0, plotTop, bitmap.width, bitmap.height - plotTop);
        return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", pixels.data))).join();
      }));
      return plots[0] === plots[1];
    }, capturesWithAlertState);
    assert.ok(matchingPlot, "Visible and hidden alerts must yield the same captured plot");
    await page.evaluate(() => {
      window.chartControlFixture.state.drawingsVisible = true;
      window.chartControlFixture.drawAll();
    });
    await copy("alert-1").click();
    await copy("alert-1").click();
    await edit("alert-1 - copy 2").waitFor();
    const alertScale = await page.evaluate(async () => {
      const { series, drawAll } = window.chartControlFixture;
      const scale = series.priceScale();
      const range = scale.getVisibleRange();
      const middle = (range.from + range.to) / 2;
      const half = (range.to - range.from) * 4;
      scale.setVisibleRange({ from: middle - half, to: middle + half });
      await new Promise(resolve => requestAnimationFrame(() => { drawAll(); resolve(); }));
      return range;
    });
    const alertToolbars = await page.locator(".price-alert-line-actions").evaluateAll(toolbars =>
      toolbars.map(element => element.getBoundingClientRect()).sort((a, b) => a.y - b.y)
        .map(({ x, y }) => [x, y]));
    assert.equal(alertToolbars.length, 3);
    assert.ok(alertToolbars.every(([x]) => Math.abs(x - alertToolbars[0][0]) < 1));
    assert.ok(alertToolbars.slice(1).every(([, y], index) => y - alertToolbars[index][1] >= 22));
    const distanceToLastPrice = await page.locator(".price-alert-line").evaluateAll(rows => {
      const { series, state } = window.chartControlFixture;
      const currentY = series.priceToCoordinate(state.data.at(-1).close);
      return rows.map(row => Math.abs(parseFloat(row.style.top) - currentY));
    });
    assert.ok(distanceToLastPrice.every(distance => distance >= 22));
    await page.evaluate(range => window.chartControlFixture.series.priceScale().setVisibleRange(range), alertScale);
    const [original, copied, secondCopy] = await rules();
    assert.ok(original.price < copied.price && copied.price < secondCopy.price);
    const labels = await page.locator(".price-alert-price-label").allTextContents();
    assert.deepEqual(labels, [original, copied, secondCopy].map(rule => rule.price.toFixed(2)));
    const otherKey = `qg:price-alerts:${dense.chartId}`;
    await page.evaluate(key => {
      const base = { condition: "crossing", price: 271.25, enabled: false, expiresAt: null, repeat: "once" };
      localStorage.setItem(key, JSON.stringify([
        { ...base, id: "dense-disabled", name: "Dense disabled", inApp: false, system: true },
        { ...base, id: "dense-older", name: "Dense earlier", lastTriggeredAt: Math.floor(Date.now() / 1000) - 60 },
        { ...base, id: "dense-triggered", name: "Dense triggered", lastTriggeredAt: Math.floor(Date.now() / 1000) },
      ]));
      window.dispatchEvent(new StorageEvent("storage", { key }));
    }, otherKey);
    await alertStatus.hover();
    await alertList.waitFor();
    assert.equal(await alertStatus.getAttribute("title"), null);
    await page.waitForFunction(() => getComputedStyle(document.querySelector("#priceAlertStatusBtn")).color === "rgb(8, 116, 77)");
    const activeHeading = category("active").locator("summary");
    assert.equal(await activeHeading.locator(".price-alert-group-count").textContent(), "3");
    const firstAlert = category("active").getByRole("button", { name: /^alert-1 XAUUSD/ });
    const disabledAlert = category("disabled").getByRole("button", { name: /^Dense disabled / });
    const symbol = item => item.locator(".price-alert-symbol");
    const chipColor = item => symbol(item).evaluate(tag => getComputedStyle(tag).backgroundColor);
    assert.equal(await symbol(firstAlert).textContent(), "XAUUSD");
    assert.equal(await symbol(disabledAlert).textContent(), "DENSE");
    assert.notEqual(await chipColor(firstAlert), await chipColor(disabledAlert));
    assert.match(await disabledAlert.textContent(), /DENSE.*271\.25/s);
    assert.doesNotMatch(await alertList.textContent(), /FOREXCOM|Crosses either way/);
    assert.deepEqual(await firstAlert.locator(".price-alert-channel-icons [aria-label]").evaluateAll(
      nodes => nodes.map(node => node.getAttribute("aria-label"))), ["In-app", "System"]);
    assert.deepEqual(await disabledAlert.locator(".price-alert-channel-icons [aria-label]").evaluateAll(
      nodes => nodes.map(node => node.getAttribute("aria-label"))), ["System"]);
    assert.ok((await alertList.boundingBox()).width <= 380);
    assert.deepEqual(await category("triggered").locator(".price-alert-menu-item strong").allTextContents(),
      ["Dense triggered", "Dense earlier"]);
    assert.match(await category("triggered").getByRole("button", { name: /^Dense triggered / })
      .locator("small").getAttribute("aria-label"), /^Last trigger \d{4}-\d{2}-\d{2}/);
    await activeHeading.press("Enter");
    await firstAlert.waitFor({ state: "hidden" });
    await activeHeading.press("Enter");
    await firstAlert.waitFor({ state: "visible" });

    const settings = page.getByRole("dialog", { name: "Price alert settings", exact: true });
    await alertStatus.click();
    await settings.waitFor();
    assert.ok(await alertList.isHidden());
    assert.equal(await settings.locator('details[data-state="active"] .price-alert-group-count').textContent(), "3");
    await settings.getByRole("button", { name: "New alert" }).click();
    await dialog.waitFor();
    assert.equal(await dialog.locator("h2").textContent(), "Create price alert");
    await dialog.getByRole("button", { name: "Cancel" }).click();

    await page.mouse.move(5, 5);
    await alertStatus.hover();
    await alertList.getByRole("button", { name: "Open price alert settings" }).click();
    await settings.waitFor();
    await settings.getByRole("button", { name: "Close price alert settings" }).click();
    await page.mouse.move(5, 5);
    await alertStatus.hover();
    const deleteSaved = alertList.getByRole("button", { name: "Delete Dense triggered", exact: true });
    await deleteSaved.click();
    assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).length, otherKey), 3);
    const confirmSaved = alertList.getByRole("button", { name: "Confirm deletion of Dense triggered", exact: true });
    assert.equal(await confirmSaved.locator("path").getAttribute("d"), "m5 12 4 4L19 6");
    await confirmSaved.click();
    await alertList.getByRole("button", { name: "Delete Dense earlier", exact: true }).click();
    await alertList.getByRole("button", { name: "Confirm deletion of Dense earlier", exact: true }).click();
    await category("triggered").getByText("No alerts").waitFor();
    assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem(key))[0].id, otherKey), "dense-disabled");
    await firstAlert.click();
    await dialog.waitFor();
    assert.equal(await dialog.getByLabel("Alert name").inputValue(), "alert-1");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    const gear = edit("alert-1 - copy");
    const copyLabel = priceLabel("alert-1 - copy");
    for (const control of [gear, copy("alert-1 - copy"), remove("alert-1 - copy")]) {
      const beforeDrag = await control.boundingBox();
      const start = (await rules())[1].price;
      const x = beforeDrag.x + beforeDrag.width / 2, y = beforeDrag.y + beforeDrag.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + 38, { steps: 6 });
      await page.waitForFunction(({ start, id }) => {
        const toolbar = [...document.querySelectorAll(".price-alert-line-actions")].find(element => element.dataset.alertId === id);
        return Number(toolbar?.nextElementSibling?.textContent) < start;
      }, { start, id: copied.id });
      const preview = await copyLabel.textContent();
      assert.equal((await rules())[1].price, start);
      await page.mouse.up();
      await page.waitForFunction(({ chartId, start }) =>
        JSON.parse(localStorage.getItem("qg:price-alerts:" + chartId))[1].price !== start, { chartId: gold.chartId, start });
      assert.equal(await page.evaluate(price => window.chartControlFixture.series.priceFormatter().format(price), (await rules())[1].price), preview);
      assert.equal(await copyLabel.textContent(), preview);
      assert.equal((await rules()).length, 3);
      assert.ok(!await dialog.isVisible());
    }
    await gear.click();
    await dialog.waitFor({ state: "visible" });
    assert.equal(await dialog.getByLabel("Alert name").inputValue(), "alert-1 - copy");
    assert.notEqual(await dialog.getByLabel("Price", { exact: true }).inputValue(), "156");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    for (const name of ["alert-1 - copy", "alert-1 - copy 2"]) {
      await remove(name).click();
      assert.ok((await rules()).some(rule => rule.name === name));
      assert.equal(await confirmDeletion(name).evaluate(button => getComputedStyle(button).color), "rgb(8, 127, 112)");
      await confirmDeletion(name).click();
      await edit(name).waitFor({ state: "hidden" });
    }
    await edit("alert-1").waitFor();
    const current = store.list().find(row => row.chartId === gold.chartId);
    await store.appendLatest(current, [make(current.to + 5, 158)], 5, store.version(current.id), new AbortController().signal);
    await page.evaluate(() => window.chartControlFixture.refreshSymbolInventory());
    const banner = page.locator(".price-alert-announcement");
    await banner.getByText("Gold crossed the test level").waitFor();
    assert.deepEqual(await page.evaluate(() => window.deliveredPriceAlerts), [
      { title: "TradingBot · alert-1", body: "Gold crossed the test level" },
    ]);
    assert.equal(await page.locator(".price-alert-line-actions").count(), 0);
    assert.equal(await page.locator(".price-alert-price-label").count(), 0);
    assert.equal(await alertStatus.getAttribute("data-state"), "disabled");
    assert.equal(await alertStatus.evaluate(button => getComputedStyle(button, "::after").borderTopStyle), "solid");
    const beforeStops = await page.evaluate(() => window.alertAudioStops.length);
    await banner.getByRole("button", { name: "Dismiss alert-1 and stop sound" }).click();
    await banner.waitFor({ state: "hidden" });
    assert.deepEqual(await page.evaluate(length => window.alertAudioStops.slice(length), beforeStops), ["manual"]);

    await trigger.focus();
    await page.keyboard.press("Enter");
    await dialog.getByLabel("Price", { exact: true }).fill("159");
    await dialog.getByLabel("Seconds").fill("1");
    await dialog.getByRole("button", { name: "Create alert" }).click();
    await dialog.waitFor({ state: "hidden" });
    const latest = store.list().find(row => row.chartId === gold.chartId);
    await store.appendLatest(latest, [make(latest.to + 5, 160)], 5, store.version(latest.id), new AbortController().signal);
    await page.evaluate(() => window.chartControlFixture.refreshSymbolInventory());
    await banner.getByText("alert-2 triggered").waitFor();
    await banner.waitFor({ state: "hidden" });
    await page.evaluate(() => {
      const key = "qg:price-alerts:broken";
      localStorage.setItem(key, "{");
      window.dispatchEvent(new StorageEvent("storage", { key }));
    });
    assert.equal(await alertStatus.getAttribute("data-state"), "error");
    assert.equal(await alertStatus.locator("svg").evaluate(svg => getComputedStyle(svg).animationName), "price-alert-attention");

    await page.evaluate(() => {
      const { chart, series } = window.chartControlFixture;
      series.priceScale().setAutoScale(true);
      chart.timeScale().setVisibleLogicalRange({ from: 45, to: 190 });
    });
    const plotBounds = await page.locator("#chart").boundingBox();
    for (const [type, entry, target] of [["short", .62, .7], ["long", .38, .28]]) {
      await page.locator(`[data-drawing-tool="${type}"]`).click();
      const x = plotBounds.x + 280;
      await page.mouse.click(x, plotBounds.y + plotBounds.height * entry);
      await page.mouse.click(x + 24, plotBounds.y + plotBounds.height * target);
      assert.equal(await page.locator("#positionBars").inputValue(), "200");
      await page.locator("#positionBars").fill("55");
      await page.locator("#positionBars").press("Tab");
      const selectedPosition = () => page.evaluate(() => {
        const { state, positionGeometry } = window.chartControlFixture;
        const drawing = state.drawings.find(item => item.id === state.selected);
        return { drawing, geometry: positionGeometry(drawing) };
      });
      for (const [handleIndex, toward] of [[4, "target"], [5, "stop"]]) {
        const before = await selectedPosition();
        const handle = before.geometry.handles[handleIndex];
        const dy = (before.geometry[toward] - handle.y) * 0.4;
        const handleX = plotBounds.x + handle.x, handleY = plotBounds.y + handle.y;
        await page.mouse.move(handleX, handleY);
        await page.mouse.down();
        await page.mouse.move(handleX + 1, handleY + dy, { steps: 5 });
        await page.mouse.up();
        const after = await selectedPosition();
        assert.ok((after.geometry.entry - before.geometry.entry) * dy > 0, `${type} ${toward} entry drag`);
        assert.deepEqual({ ...after.drawing.a, price: before.drawing.a.price }, before.drawing.a);
        assert.deepEqual(after.drawing.b, before.drawing.b);
        assert.equal(after.drawing.stopPrice, before.drawing.stopPrice);
      }
    }
    await page.locator("#lockDrawing").click();
    const lockedSample = () => page.evaluate(() => {
      const { chart, series, state, positionGeometry, hitTest } = window.chartControlFixture;
      const drawing = state.drawings.find(item => item.type === "long");
      const { left, target, entry } = positionGeometry(drawing);
      const point = { x: left + 180, y: (entry + target) / 2 };
      return {
        drawing, point, hit: hitTest(point)?.id, selected: state.selected,
        time: chart.timeScale().getVisibleLogicalRange(),
        price: series.priceScale().getVisibleRange(),
      };
    });
    const beforePan = await lockedSample();
    assert.ok(beforePan.drawing.locked);
    assert.equal(beforePan.hit, beforePan.drawing.id);
    const dragX = plotBounds.x + beforePan.point.x, dragY = plotBounds.y + beforePan.point.y;
    await page.mouse.move(dragX, dragY);
    await page.mouse.down();
    await page.mouse.move(dragX + 90, dragY + 45, { steps: 6 });
    await page.mouse.up();
    const afterPan = await lockedSample();
    assert.ok(afterPan.time.from < beforePan.time.from - 1, "The chart should follow the horizontal drag");
    assert.ok(afterPan.price.from > beforePan.price.from, "The price range should follow the vertical drag");
    assert.deepEqual(afterPan.drawing, beforePan.drawing);
    await page.mouse.click(plotBounds.x + 145, plotBounds.y + 52);
    assert.equal((await lockedSample()).selected, null);
    await page.mouse.click(plotBounds.x + afterPan.point.x, plotBounds.y + afterPan.point.y);
    assert.equal((await lockedSample()).selected, beforePan.drawing.id);

    await page.setViewportSize({ width: 375, height: 680 });
    await trigger.focus();
    await page.keyboard.press("Enter");
    await dialog.waitFor({ state: "visible" });
    assert.match(await dialog.getByLabel("Saved alerts").locator("option").last().textContent(), /Triggered/);
    const popup = await dialog.boundingBox();
    assert.ok(popup.x >= 0 && popup.x + popup.width <= 375 && popup.height <= 680);
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });

    await alertStatus.focus();
    await page.keyboard.press("ArrowDown");
    await alertList.waitFor();
    assert.match(await alertList.getByRole("status").textContent(), /Some saved price alerts could not be read/);
    const listBounds = await alertList.boundingBox();
    assert.ok(listBounds.x >= 0 && listBounds.x + listBounds.width <= 375 && listBounds.height <= 680);
    assert.ok(await category("triggered").getByRole("button", { name: /^alert-2 / }).isVisible());
    await category("disabled").getByRole("button", { name: /^Dense disabled / }).click();
    await dialog.waitFor();
    assert.equal(await dialog.getByLabel("Alert name").inputValue(), "Dense disabled");
    assert.equal(await dialog.locator("[data-symbol]").textContent(), "TEST:DENSE");
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await server?.close();
    if (previous === undefined) delete process.env.TRADINGBOT_LOCAL_STATE_ROOT;
    else process.env.TRADINGBOT_LOCAL_STATE_ROOT = previous;
    await fs.rm(stateRoot, { recursive: true, force: true });
  }
});
