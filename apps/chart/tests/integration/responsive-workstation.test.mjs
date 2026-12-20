import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { unzipSync } from "fflate";
import { createServer } from "vite";
import { createRawResourceStore } from "../../server/raw-resource-store.js";

const root = fileURLToPath(new URL("../../", import.meta.url));
const executablePath = [process.env.TRADINGBOT_TEST_CHROMIUM,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"]
  .find(candidate => candidate && existsSync(candidate));
const mobileAgent = "Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const desktopAgent = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

test("responsive workstation keeps chart controls, workspaces and report reachable", {
  skip: !executablePath && "Chromium or Edge is required", timeout: 180_000,
}, async () => {
  const tmp = path.join(root, "state", "tmp");
  await fs.mkdir(tmp, { recursive: true });
  const stateRoot = await fs.mkdtemp(path.join(tmp, "responsive-test-"));
  const previous = process.env.TRADINGBOT_LOCAL_STATE_ROOT;
  process.env.TRADINGBOT_LOCAL_STATE_ROOT = stateRoot;
  let server, browser;
  const captures = process.env.TRADINGBOT_RESPONSIVE_CAPTURES;
  if (captures) await fs.mkdir(captures, { recursive: true });
  try {
    const first = 1_795_000_020;
    const candles = Array.from({ length: 240 }, (_, index) => {
      const open = 100 + Math.sin(index / 7) * 3 + index / 60;
      const close = open + Math.cos(index / 3) * .5;
      return { time: first + index * 5, open, close, high: Math.max(open, close) + .4, low: Math.min(open, close) - .4 };
    });
    const store = createRawResourceStore({ rootDir: path.join(stateRoot, "data", "raw") });
    const file = store.write({ broker: "FOREXCOM", symbol: "XAUUSD", timeframe: "5S", candles });
    store.write({ broker: "FXCM", symbol: "USOIL", timeframe: "5S", candles });
    server = await createServer({ root, configFile: path.join(root, "vite.config.js"), configLoader: "native",
      cacheDir: path.join(stateRoot, "vite-cache"), server: { host: "127.0.0.1", port: 0, ws: false } });
    await server.listen();
    const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
    browser = await chromium.launch({ executablePath, headless: true });
    const reportId = "FOREXCOM-XAUUSD/5s/bullish/1795000020-1795001215--0123456789abcdef.json";
    const report = { payload: { directions: { bullish: {} }, timeframe: 5,
      report: [{ id: "sample", direction: "bullish", time: "2026-11-18 14:37:05", label: "E1 Red",
        category: { family: "E", key: "e-red", label: "E Red" }, details: { type: "E", level: 100, sourceTime: first } }] },
    snapshot: { calculation: { calculationId: reportId, symbol: "FOREXCOM:XAUUSD", sourceFile: file.id,
      timeframe: 5, direction: "bullish", from: first, to: first + 1195 } } };

    for (const [width, height, touch] of [[320, 720, true], [375, 812, true], [430, 932, true],
      [812, 375, true], [768, 1024, true], [1024, 768, true], [1280, 800, true], [1440, 900, false]]) {
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch,
        userAgent: touch ? mobileAgent : undefined, deviceScaleFactor: 1, reducedMotion: "reduce" });
      await context.route(/^https:\/\/fonts\./, route => route.abort());
      await context.route(`**/api/info/${reportId}`, route => route.fulfill({ json: report }));
      const page = await context.newPage();
      page.setDefaultNavigationTimeout(20_000);
      page.setDefaultTimeout(7_000);
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      const click = async selector => {
        const element = page.locator(selector).first();
        if (touch && await element.evaluate(el => Boolean(el.closest(".topbar") && !el.closest(".compact-trigger"))))
          await element.evaluate(el => el.scrollIntoView({ block: "nearest", inline: "center" }));
        await (touch ? element.tap() : element.click());
      };
      const screenshot = async name => {
        if (captures) await page.screenshot({ path: path.join(captures, `${width}x${height}-${name}.png`) });
      };
      const clickEmpty = () => touch ? page.touchscreen.tap(2, height / 2) : page.mouse.click(2, height / 2);
      const fits = async selector => {
        const element = page.locator(selector).first();
        await element.waitFor({ state: "visible" });
        // Anchored popovers publish coordinates on the frame in which they open.
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const bounds = await element.boundingBox();
        assert.ok(bounds && bounds.x >= -1 && bounds.y >= -1 && bounds.x + bounds.width <= width + 1
          && bounds.y + bounds.height <= height + 1, `${width}x${height} ${selector} ${JSON.stringify(bounds)}`);
      };
      const contained = async selector => {
        const size = await page.locator(selector).first().evaluate(element => [element.clientWidth, element.scrollWidth]);
        assert.ok(size[1] <= size[0] + 1, `${width}x${height} ${selector} horizontal overflow ${size}`);
      };
      const openNavigation = async () => {
        if (!touch) return;
        const trigger = page.locator('[data-compact-toggle="navigation"]');
        if (await trigger.getAttribute("aria-expanded") !== "true") await trigger.tap();
        assert.equal(await trigger.getAttribute("aria-expanded"), "true");
        const panel = `#${await trigger.getAttribute("aria-controls")}`;
        await fits(panel);
        const targets = await page.locator(`${panel} button:visible`).evaluateAll(buttons =>
          buttons.map(button => [button.id || button.dataset.drawingTool, button.getBoundingClientRect().width, button.getBoundingClientRect().height]));
        assert.ok(targets.length && targets.every(([, w, h]) => w >= 44 && h >= 44), `Navigation target dimensions ${JSON.stringify(targets)}`);
      };
      const closeNavigation = async () => {
        if (touch && await page.locator('[data-compact-toggle="navigation"]').getAttribute("aria-expanded") === "true")
          await click('[data-compact-toggle="navigation"]');
      };
      const navigate = async (id, workspace) => {
        await openNavigation();
        await click(id);
        await page.waitForFunction(value => document.querySelector(".app").dataset.workspace === value, workspace);
        await fits(".chart-shell");
        if (touch) assert.equal(await page.locator("[data-compact-toggle=navigation]").getAttribute("aria-expanded"), "false");
      };

      await page.goto(`${origin}/chart?chartId=${file.chartId}&tf=5`);
      await page.locator("#loading").waitFor({ state: "hidden" });
      await page.locator("#symbolBtn[data-compact-symbol='XAUUSD']").waitFor();
      assert.match(await page.locator("[data-market-instrument]").textContent(), /^FOREXCOM:XAUUSD\b/);
      if (await page.locator("#toast").isVisible()) await click("#toastClose");
      await fits(".chart-shell");
      await fits("#clock");
      if (touch) {
        await fits('[data-compact-toggle="navigation"]');
        assert.equal(await page.locator(".compact-trigger").count(), 1);
        for (const selector of [".topbar-left", ".top-drawing-tools", ".top-actions"]) {
          assert.equal(await page.locator(`.topbar ${selector}`).count(), 1);
          await contained(selector);
          const overflow = await page.locator(selector).evaluate(element => {
            element.scrollLeft = element.scrollWidth;
            return [getComputedStyle(element).overflowX, element.scrollLeft];
          });
          assert.deepEqual(overflow, ["visible", 0], `${selector} does not scroll independently`);
        }
        const gaps = await page.locator(".topbar-scroll").evaluate(header => {
          const gap = selector => parseFloat(getComputedStyle(header.querySelector(selector)).columnGap);
          return { betweenGroups: parseFloat(getComputedStyle(header).columnGap), symbolToTimeframes: gap(".topbar-left"),
            insideGroups: [gap(".timeframes"), gap(".top-drawing-tools"), gap(".top-actions")] };
        });
        assert.ok(gaps.insideGroups.every(gap => gap <= 2 && gap < gaps.betweenGroups && gap < gaps.symbolToTimeframes),
          `${width}x${height} group spacing: ${JSON.stringify(gaps)}`);
        const plot = await page.locator(".chart-shell").boundingBox();
        const header = await page.locator(".topbar").boundingBox();
        const footer = await page.locator(".statusbar").boundingBox();
        assert.equal(plot.width, width);
        assert.ok(header.height <= 42 && footer.height <= 36, "Compact chrome preserves the plot area");
        assert.ok(Math.abs(plot.height + header.height + footer.height - height) <= 1,
          "The chart occupies the entire space between the header and status footer");
        assert.equal(await page.locator(".status-market").isVisible(), false);
        assert.equal(await page.locator(".compact-dock").count(), 0);
        if (width <= 430) {
          const broker = page.locator(".compact-symbol-label small");
          assert.equal(await broker.isVisible(), false);
          await page.locator(".topbar").evaluate(element => { element.scrollLeft = 18; });
          await broker.waitFor({ state: "visible" });
          assert.equal(await broker.textContent(), "FOREXCOM");
          await page.locator(".topbar").evaluate(element => { element.scrollLeft = 0; });
          await broker.waitFor({ state: "hidden" });
          for (const selector of [".topbar", ".status-scroll"]) {
            const scrolled = await page.locator(selector).evaluate(element => {
              element.scrollLeft = element.scrollWidth;
              const position = element.scrollLeft;
              element.scrollLeft = 0;
              return position;
            });
            assert.ok(scrolled > 0, `${width}x${height} ${selector} can be scrolled`);
          }
        }
        if (width === 320) {
          const cdp = await context.newCDPSession(page);
          const swipeLeft = async (x, y) => {
            await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
            for (let step = 1; step <= 5; step++) {
              await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x - step * 20, y }] });
            }
            await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
          };
          for (const selector of [".topbar", ".status-scroll"]) {
            const box = await page.locator(selector).boundingBox();
            await swipeLeft(box.x + box.width - 12, box.y + box.height / 2);
            await page.waitForFunction(selector => document.querySelector(selector).scrollLeft > 0, selector);
            await page.locator(selector).evaluate(element => { element.scrollLeft = 0; });
          }
          const measure = page.locator('[data-drawing-tool="measure"]');
          await measure.evaluate(button => button.scrollIntoView({ block: "nearest", inline: "center" }));
          const initialScroll = await page.locator(".topbar").evaluate(header => header.scrollLeft);
          const drawingTool = await measure.boundingBox();
          await swipeLeft(drawingTool.x + drawingTool.width / 2, drawingTool.y + drawingTool.height / 2);
          await page.waitForFunction(position => document.querySelector(".topbar").scrollLeft > position, initialScroll);
          assert.equal(await page.locator(".top-drawing-tools").evaluate(toolbar => toolbar.scrollLeft), 0);
          assert.equal(await measure.getAttribute("aria-pressed"), "false", "A swipe does not select the drawing tool");
          await page.locator(".topbar").evaluate(header => { header.scrollLeft = 0; });
          await cdp.detach();
          await page.locator("[data-compact-toggle=navigation]").focus();
          await page.keyboard.press("Enter");
          await fits("#compactNavigation");
          await page.keyboard.press("Escape");
          assert.equal(await page.locator("[data-compact-toggle=navigation]").evaluate(button => document.activeElement === button), true);
        }
        await screenshot("chart");
        await openNavigation();
        assert.deepEqual(await page.locator("#compactNavigation .nav-item:visible").evaluateAll(buttons =>
          buttons.slice(0, 4).map(button => button.id)), ["chartNavBtn", "candleExportBtn", "cookingBtn", "alertBtn"]);
        await screenshot("navigation"); await closeNavigation();
        await click('[data-drawing-tool="measure"]');
        assert.equal(await page.locator('[data-drawing-tool="measure"]').getAttribute("aria-pressed"), "true");
        await screenshot("drawing");
        await click('[data-drawing-tool="cursor"]');
        if (width === 375) {
          const cdp = await context.newCDPSession(page);
          const surface = await page.locator("#chart").boundingBox();
          const coord = (x, y) => ({ x: surface.x + x, y: surface.y + surface.height * y });
          const swipe = async (from, to) => {
            await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
            for (let i = 1; i <= 8; i++) {
              await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{
                x: from.x + (to.x - from.x) * i / 8, y: from.y + (to.y - from.y) * i / 8,
              }] });
            }
            await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
          };
          const chartLayers = () => page.evaluate(async () => {
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            return [...document.querySelectorAll("#chart canvas")].filter(canvas =>
              canvas.width && canvas.parentElement.querySelector("canvas") === canvas).map(canvas => canvas.toDataURL());
          });
          const drawings = async () => {
            const query = new URLSearchParams({ id: file.id, chartId: file.chartId });
            return (await fetch(`${origin}/api/drawings?${query}`)).json();
          };
          const edit = async (label, from, to) => {
            const before = await chartLayers();
            assert.ok(before.length >= 3, "The fixture observes the candles and both scales");
            const save = page.waitForResponse(response => new URL(response.url()).pathname === "/api/drawings"
              && response.request().method() === "PUT", { timeout: 5000 });
            try {
              const [response] = await Promise.all([save, swipe(from, to)]);
              assert.equal(response.ok(), true, label);
            } catch (error) {
              await screenshot("drawing-failure");
              throw new Error(label, { cause: error });
            }
            assert.equal(JSON.stringify(await chartLayers()) === JSON.stringify(before), true, `${label}: rendered candles and scales stay fixed`);
          };
          await click('[data-drawing-tool="rect"]');
          await edit("Create rectangle", coord(65, .52), coord(161, .64));
          const rectangle = (await drawings()).find(drawing => drawing.type === "rect");
          assert.ok(rectangle?.b.time > rectangle?.a.time);
          await edit("Resize rectangle", coord(170, .64), coord(190, .69));
          const resized = (await drawings()).find(drawing => drawing.id === rectangle.id);
          assert.deepEqual(resized.a, rectangle.a);
          assert.ok(resized.b.time > rectangle.b.time);
          await edit("Move rectangle", coord(111, .59), coord(133, .63));
          const moved = (await drawings()).find(drawing => drawing.id === rectangle.id);
          assert.ok(moved.a.time > resized.a.time && moved.b.time > resized.b.time);
          await click('[data-drawing-tool="measure"]');
          await page.locator('[data-drawing-tool="measure"][aria-pressed="true"]').waitFor();
          await edit("Create Measure", coord(65, .25), coord(185, .36));
          const measured = (await drawings()).find(drawing => drawing.type === "measure");
          assert.ok(measured?.b.time > measured?.a.time);
          await screenshot("measure");
          await edit("Resize Measure", coord(194, .36), coord(218, .38));
          const widerMeasure = (await drawings()).find(drawing => drawing.id === measured.id);
          assert.deepEqual(widerMeasure.a, measured.a);
          assert.ok(widerMeasure.b.time > measured.b.time);
          await edit("Move Measure", coord(119, .29), coord(143, .31));
          const movedMeasure = (await drawings()).find(drawing => drawing.id === measured.id);
          assert.ok(movedMeasure.a.time > widerMeasure.a.time);
          await edit("Move Measure from its information panel", coord(105, .22), coord(125, .24));
          assert.ok((await drawings()).find(drawing => drawing.id === measured.id).a.time > movedMeasure.a.time);
          const beforePan = await chartLayers();
          await swipe(coord(236, .77), coord(132, .77));
          assert.equal(JSON.stringify(await chartLayers()) !== JSON.stringify(beforePan), true, "Cursor pans on an empty part of the plot");
          const beforeJump = await chartLayers();
          await click("#navGoFirst");
          const firstCandle = await chartLayers();
          assert.equal(JSON.stringify(firstCandle) !== JSON.stringify(beforeJump), true, "First candle moves the plot");
          await click("#navGoLast");
          assert.equal(JSON.stringify(await chartLayers()) !== JSON.stringify(firstCandle), true, "Last candle moves the plot");
          await cdp.detach();
        }
      } else {
        assert.equal(await page.locator(".compact-trigger").first().isVisible(), false);
        assert.equal(await page.locator(".status-market").isVisible(), true);
        const plot = await page.locator(".chart-shell").boundingBox();
        assert.deepEqual([plot.x, plot.y, plot.width, plot.height], [44, 45, 1396, 822]);
      }

      await click("#symbolBtn"); await fits("#symbolMenu"); await screenshot("symbols");
      await page.keyboard.press("Escape"); await page.locator("#symbolMenu").waitFor({ state: "hidden" });
      await click("#timeframeMenuButton"); await fits("#timeframeMenu");
      await click('[data-timeframe-select="30"]');
      assert.equal(await page.locator("#timeframeMenuButton").getAttribute("data-current-timeframe"), "30s");
      if (await page.locator("#toast").isVisible()) await click("#toastClose");

      if (touch) await page.locator("#realtimeChartBtn").evaluate(button => button.scrollIntoView({ inline: "center", block: "nearest" }));
      await screenshot("actions");
      await click("#realtimeChartBtn"); await fits("#realtimeChartPopup"); await contained("#realtimeChartPopup"); await screenshot("realtime");
      await clickEmpty(); await page.locator("#realtimeChartPopup").waitFor({ state: "hidden" });
      await click("#priceAlertStatusBtn"); await fits("#priceAlertSettings"); await contained("#priceAlertSettings");
      if (width === 375) {
        await clickEmpty(); await page.locator("#priceAlertSettings").waitFor({ state: "hidden" });
        await click("#priceAlertStatusBtn");
      }
      await screenshot("price-alerts"); await click("#priceAlertSettings [data-new-alert]");
      await fits("#priceAlertDialog"); await contained(".price-alert-body"); await screenshot("price-alert-form");
      if (width === 375) {
        await clickEmpty(); await page.locator("#priceAlertDialog").waitFor({ state: "hidden" });
      } else {
        await click("#priceAlertDialog [data-close]");
      }
      await openNavigation(); await click("#indicatorBtn"); await fits(".indicator-panel");
      await screenshot("indicator");
      await click('[data-indicator-tab="style"]'); await screenshot("indicator-style");
      await click('[data-indicator-page="style"] .color-swatch-trigger:visible');
      await fits("#qgColorPicker"); await screenshot("color-picker"); await page.keyboard.press("Escape");
      await click('[data-indicator-tab="info"]');
      await click("#closeIndicator");
      await openNavigation(); await click("#objectTreeBtn"); await fits("#objectTree"); await screenshot("objects");
      await click("#closeObjectTree");
      await openNavigation(); await click("#settingsNavBtn"); await fits(".modern-chart-settings");
      await screenshot("settings"); await click("#doneChartSettings");
      await openNavigation(); await click("#chartTransferBtn"); await fits(".chart-transfer-dialog"); await screenshot("transfer");
      await click("#closeChartTransfer"); await page.locator("#chartTransferModal").waitFor({ state: "hidden" });
      await click("#gotoBtn"); await fits(".picker-card"); await screenshot("date-picker");
      await click("#pickerCancel");
      await click("#reloadIndicatorBtn"); await fits(".indicator-cache-dialog"); await contained(".indicator-cache-scope"); await screenshot("cache");
      if (touch) {
        await click("#cacheCurrentTab");
        assert.equal(await page.locator("#cacheCurrentTab").getAttribute("aria-selected"), "true");
        await click("#cacheAppTab");
        await contained("#cacheClearModal");
        await screenshot("app-cache");
      }
      await click('[data-cache-action="close"]');
      assert.equal(await page.locator("#clock > time").isVisible(), !touch);
      assert.equal(await page.locator(".market-clock-compact").isVisible(), touch);
      await click("#clock"); await fits("#marketClockPopup");
      assert.equal(await page.locator("[data-market-local-time]").isVisible(), touch);
      await screenshot("market-clock"); await page.keyboard.press("Escape");
      await click(".forex-trigger"); await fits("#forexCalendarDialog"); await screenshot("forex-news");
      await click(".forex-close");
      await click("#healthStatus"); await fits(".error-log-dialog"); await screenshot("error-log"); await click("#closeErrorLog");
      if (width === 320) {
        await click("#fullscreenBtn");
        await page.waitForFunction(() => Boolean(document.fullscreenElement));
        await fits(".compact-fullscreen-exit"); await screenshot("fullscreen");
        await click(".compact-fullscreen-exit");
        await page.waitForFunction(() => !document.fullscreenElement);
        if (await page.locator("#toast").isVisible()) await click("#toastClose");
        await openNavigation(); await click("#settingsNavBtn");
        await page.locator("#zoom").selectOption("150");
        await page.waitForFunction(() => Number(document.documentElement.style.zoom) === 1.5);
        await fits(".modern-chart-settings"); await click("#doneChartSettings");
        await fits(".chart-shell"); await fits("#clock");
        await openNavigation(); await screenshot("navigation-150-percent");
        await click("#settingsNavBtn"); await page.locator("#zoom").selectOption("100");
        await page.waitForFunction(() => Number(document.documentElement.style.zoom) === 1);
        await click("#doneChartSettings");
      }

      await navigate("#candleExportBtn", "faraz"); await contained(".candle-export-scroll"); await screenshot("faraz");
      assert.equal(await page.locator("#candleRangeMode").isVisible(), true, "The default range mode shows its fields");
      if (touch) {
        const actionBar = page.locator(".candle-export-view > .candle-action-bar");
        const position = await actionBar.boundingBox();
        const footer = await page.locator(".statusbar").boundingBox();
        assert.ok(Math.abs(position.y + position.height - footer.y) <= 1, "Extraction actions sit above the status footer");
        const extraction = page.locator("#candleStart");
        const initialButton = await extraction.boundingBox();
        for (const fraction of [.45, 1, 0]) {
          await page.locator(".candle-export-scroll").evaluate((scroller, fraction) => {
            scroller.scrollTop = fraction * (scroller.scrollHeight - scroller.clientHeight);
          }, fraction);
          assert.deepEqual(await extraction.boundingBox(), initialButton, "Start stays fixed as the form and RAW inventory scroll");
        }
        await contained(".candle-raw-table-wrap");
        if (width === 768) {
          const [source, range] = await page.locator(".candle-export-grid > section").evaluateAll(cards =>
            cards.map(card => ({ left: card.offsetLeft, top: card.offsetTop })));
          assert.ok(source.left < range.left && source.top === range.top, "Tablet source and range cards share a row");
        }
      } else {
        assert.equal(await page.locator("#candleExportControls > .candle-action-bar").count(), 1);
      }
      if (width === 320 || width === 768) {
        let sessionConnected = width === 768;
        await context.route("**/api/faraz/auth/status?**", route => route.fulfill({ json: {
          connected: sessionConnected, host: "faraz.io", state: sessionConnected ? "saved_session" : "waiting_for_login",
          hasSavedSession: sessionConnected,
          historyHost: "faraz.io", pingMs: 42, userName: "Fixture",
        } }));
        await click("#candleCheckSession");
        if (width === 320) {
          const bytes = Buffer.from('{"format":"clear-text","version":3,"fixture":true}\n');
          await context.route("**/api/faraz/auth/session?**", async route => {
            const request = route.request();
            assert.equal(request.headers()["x-tradingbot-session-transfer"], "1");
            if (request.url().endsWith("=import")) {
              assert.deepEqual(request.postDataBuffer(), bytes);
              sessionConnected = true;
              return route.fulfill({ json: { ok: true } });
            }
            assert.ok(sessionConnected);
            return route.fulfill({ contentType: "application/octet-stream", body: bytes });
          });
          const importButton = page.locator("#candleImportSession");
          const exportButton = page.locator("#candleExportSession");
          await importButton.waitFor();
          assert.equal(await exportButton.isVisible(), false);
          const refreshBox = await page.locator("#candleCheckSession").boundingBox();
          const importBox = await importButton.boundingBox();
          assert.ok(importBox.x > refreshBox.x && Math.abs(importBox.y - refreshBox.y) <= 2,
            `Transfer action placement: ${JSON.stringify({ importBox, refreshBox })}`);
          await page.locator("#candleSessionFile").setInputFiles({ name: "fixture.json", mimeType: "application/json", buffer: bytes });
          await exportButton.waitFor();
          assert.equal(await importButton.isVisible(), false);
          assert.ok((await exportButton.boundingBox()).x > (await page.locator("#candleCheckSession").boundingBox()).x);
          await screenshot("faraz-session-export");
          await page.evaluate(() => {
            window.showSaveFilePicker = async options => {
              window.sessionFilename = options.suggestedName;
              return { createWritable: async () => ({ write: async blob => { window.savedSession = await blob.text(); },
                close: async () => {}, abort: async () => {} }) };
            };
          });
          await click("#candleExportSession");
          await page.waitForFunction(expected => window.savedSession === expected, bytes.toString());
          assert.equal(await page.evaluate(() => window.sessionFilename), "faraz-session.json");
        }
        await page.locator('#candleAuthBadge[data-state="connected"]').waitFor();
        if (await page.locator("#toast").isVisible()) await click("#toastClose");
        await screenshot("faraz-connected");
        assert.equal(await page.locator("#candleExportPacketSize").isVisible(), false);
        await click("#candleAdvancedToggle");
        assert.equal(await page.locator("#candleExportPacketSize").isVisible(), true);
        await click("#candleAdvancedToggle");
        await page.locator("#candleRawSort").selectOption("symbol");
        assert.equal(await page.locator("#candleRawSort").inputValue(), "symbol");
        await click("#candleRawSortDirection");
        assert.equal(await page.locator("#candleRawSortDirection").getAttribute("aria-pressed"), "false");
        await click("#candleSymbolAdd"); await fits("#candleSymbolDialog"); await screenshot("faraz-symbol");
        await click("#candleSymbolCancel");
        await click("#candleModeCount");
        const endAtNow = page.locator('label[for="candleCountToNow"]');
        assert.equal(await endAtNow.evaluate(label => label.control?.id), "candleCountToNow");
        await page.locator("#candleCountToNow").uncheck();
        const endDate = page.locator("#candleCountToButton");
        await endDate.evaluate(button => button.scrollIntoView({ block: "center", inline: "nearest" }));
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        await click("#candleCountToButton"); await fits(".picker-card"); await click("#pickerCancel");
        await screenshot("faraz-count");
        await click("#candleModeRange"); await click("#candleRangeToNow");
        await contained(".candle-export-scroll"); await screenshot("faraz-range");
        await context.unroute("**/api/faraz/auth/status?**");
      }
      await page.locator(".candle-raw-inventory").scrollIntoViewIfNeeded();
      await screenshot("faraz-inventory");
      await navigate("#cookingBtn", "cooking"); await contained(".cooking-workspace"); await screenshot("cooking");
      await navigate("#alertBtn", "alert"); await contained(".alert-scroll"); await screenshot("alert");
      await click('[data-action="new"]'); await click('[data-editor-tab="1"]'); await click('[data-action="add-step"]');
      await fits(".alert-editor-dialog"); await contained(".alert-dialog-body"); await screenshot("alert-editor");
      await click('.alert-editor-dialog .alert-dialog-footer [data-action="cancel"]');
      await page.locator(".alert-editor-dialog").waitFor({ state: "hidden" });
      await navigate("#chartNavBtn", "chart");
      await page.goto(`${origin}/info/${reportId}`);
      await page.locator("#review-timeline").waitFor().catch(async error => {
        const loading = await page.locator("#review-loading").allTextContents();
        throw new Error(`${width}x${height} report did not render. ${[...loading, ...errors].join(" ")}`, { cause: error });
      });
      await contained("body");
      await screenshot("report");
      if (touch) {
        assert.equal(await page.locator("#filter-search").isVisible(), false);
        await click(".compact-filter-toggle");
        assert.equal(await page.locator("#filter-search").isVisible(), true);
        await screenshot("report-filters");
        await click(".compact-filter-toggle");
      }
      await click(".day-head"); await click(".bridge-output > summary"); await contained("body"); await screenshot("report-event");
      if (width === 320) await click(".compact-filter-toggle");
      await click("#export-zip"); await fits("#export-dialog"); await screenshot("report-export");
      if (width === 320) {
        const downloaded = page.waitForEvent("download");
        await click("#download-zip");
        const archive = unzipSync(new Uint8Array(await fs.readFile(await (await downloaded).path())));
        const html = path.join(stateRoot, "offline-report.html");
        await fs.writeFile(html, archive["html/index.html"]);
        const offline = await context.newPage();
        offline.on("pageerror", error => errors.push(error.message));
        await offline.goto(pathToFileURL(html).href);
        await offline.locator("#review-timeline").waitFor();
        assert.equal(await offline.locator("#filter-search").isVisible(), true);
        await offline.locator(".compact-filter-toggle").tap();
        assert.equal(await offline.locator("#filter-search").isVisible(), false);
        assert.equal(await offline.locator(".bridge-yaml").isVisible(), true);
        assert.ok(await offline.locator("body").evaluate(body => body.scrollWidth <= body.clientWidth + 1));
        await offline.close();
      }
      assert.deepEqual(errors, [], `${width}x${height} page errors`);
      await context.close();
    }
    for (const [width, height] of [[390, 844], [980, 720]]) {
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true,
        userAgent: desktopAgent, deviceScaleFactor: 1, reducedMotion: "reduce" });
      await context.route(/^https:\/\/fonts\./, route => route.abort());
      await context.route(`**/api/info/${reportId}`, route => route.fulfill({ json: report }));
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.goto(`${origin}/chart?chartId=${file.chartId}&tf=5`);
      await page.locator("#loading").waitFor({ state: "hidden" });
      await page.locator("#symbolBtn").waitFor();
      assert.equal(await page.locator("html[data-desktop-site]").count(), 1);
      assert.equal(await page.locator(".compact-trigger").isVisible(), false);
      for (const selector of [".leftbar", ".status-market", ".top-drawing-tools", ".top-actions"])
        assert.equal(await page.locator(selector).isVisible(), true, selector);
      const scale = await page.locator("html").evaluate(html => Number(html.style.zoom));
      const plot = await page.locator(".chart-shell").boundingBox();
      assert.ok(Math.abs(scale - width / 1440) < .001, `Desktop fit scale: ${scale}`);
      assert.ok(Math.abs(plot.width / scale - 1396) <= 2, `Desktop plot layout: ${JSON.stringify(plot)}`);
      if (captures) await page.screenshot({ path: path.join(captures, `${width}x${height}-desktop-site.png`) });
      await page.locator("#timeframeMenuButton").tap();
      await page.locator("#timeframeMenu").waitFor({ state: "visible" });
      await page.keyboard.press("Escape");
      for (const reportUrl of [`${origin}/info/${reportId}`, pathToFileURL(path.join(stateRoot, "offline-report.html")).href]) {
        await page.goto(reportUrl);
        await page.locator("#review-timeline").waitFor();
        assert.equal(await page.locator("html[data-desktop-site]").count(), 1);
        assert.equal(await page.locator(".compact-filter-toggle").isVisible(), false);
        assert.equal(await page.locator("#filter-search").isVisible(), true);
        const gridColumns = selector => page.locator(selector).evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length);
        assert.equal(await gridColumns(".report-shell"), 2);
        assert.equal(await gridColumns(".calculation-meta"), 6);
      }
      assert.deepEqual(errors, [], `${width}x${height} desktop site page errors`);
      await context.close();
    }
  } finally {
    await browser?.close();
    await server?.close();
    if (previous === undefined) delete process.env.TRADINGBOT_LOCAL_STATE_ROOT;
    else process.env.TRADINGBOT_LOCAL_STATE_ROOT = previous;
    await fs.rm(stateRoot, { recursive: true, force: true });
  }
});
