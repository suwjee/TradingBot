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
const executablePath = [
  process.env.TRADINGBOT_TEST_CHROMIUM,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
].find((candidate) => candidate && existsSync(candidate));

test("filesystem preferences survive a fresh server and browser context", {
  skip: !executablePath && "Chromium or Edge is required for browser workspace tests",
  timeout: 45_000,
}, async () => {
  const tempRoot = path.join(chart, "state", "tmp");
  await fs.mkdir(tempRoot, { recursive: true });
  const stateRoot = await fs.mkdtemp(path.join(tempRoot, "workspace-preferences-"));
  const priorStateRoot = process.env.TRADINGBOT_LOCAL_STATE_ROOT;
  process.env.TRADINGBOT_LOCAL_STATE_ROOT = stateRoot;
  let server, browser;
  try {
    const cache = path.join(stateRoot, "cache");
    await fs.mkdir(cache, { recursive: true });
    await fs.writeFile(path.join(cache, "forex-calendar.json"), JSON.stringify({ fetchedAt: Date.now(), latestDay: Date.now(), events: [] }));
    const rawStore = createRawResourceStore({ rootDir: path.join(stateRoot, "data", "raw") });
    const raw = (offset, createdAt) => rawStore.write({
      broker: "TEST", symbol: "USOIL", timeframe: "5S", createdAt,
      candles: Array.from({ length: 80 }, (_, index) => ({
        time: 1_795_000_020 + offset + index * 5, open: 100, high: 102, low: 98, close: 101,
      })),
    });
    const older = raw(0, "2026-11-24 12:00:00 Asia/Tehran");
    const newer = raw(400, "2026-11-26 12:00:00 Asia/Tehran");
    const gold = rawStore.write({ broker: "FOREXCOM", symbol: "XAUUSD", timeframe: "5S",
      candles: [{ time: 1_795_000_020, open: 100, high: 102, low: 98, close: 101 }] });
    const errors = [];
    let origin;

    async function startServer() {
      server = await createServer({
        root: chart, configFile: path.join(chart, "vite.config.js"), configLoader: "native",
        cacheDir: path.join(stateRoot, "vite-cache"),
        server: { port: 0, host: "127.0.0.1", ws: false },
      });
      await server.listen();
      origin = `http://127.0.0.1:${server.httpServer.address().port}`;
    }
    async function openChart(item = newer) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(`${origin}/chart?chartId=${item.chartId}&tf=5`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction((id) => document.querySelector("#chartIdFooter")?.title.toLowerCase() === id
        && document.querySelector("#loading")?.classList.contains("hidden"), item.chartId);
      return page;
    }
    function saved(page, key) {
      return page.waitForResponse((response) => new URL(response.url()).pathname === "/api/workspace-preferences"
        && response.request().method() === "PATCH" && response.request().postDataJSON().key === key)
        .then((response) => assert.equal(response.status(), 200));
    }
    const bookmarks = (page) => page.locator("[data-bookmark-chart-id]").evaluateAll(
      (buttons) => buttons.map((button) => button.dataset.bookmarkChartId),
    );
    const drawingOrder = (page) => page.locator("[data-drawing-tool]").evaluateAll(
      (buttons) => buttons.map((button) => button.dataset.drawingTool),
    );
    async function addLine(page, offset = 0) {
      const bounds = await page.locator("#chart").boundingBox();
      assert.ok(bounds);
      await page.locator('[data-drawing-tool="hline"]').click();
      await Promise.all([
        page.waitForResponse((response) => new URL(response.url()).pathname === "/api/drawings"
          && response.request().method() === "PUT"),
        page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2 + offset),
      ]);
    }

    await startServer();
    for (const route of ["/api/missing-route", "/api/reactions/missing-route", "/api/faraz/auth/status/missing-route"]) {
      const response = await fetch(origin + route, { headers: { Accept: "text/html" } });
      assert.equal(response.status, 404);
      assert.deepEqual(await response.json(), { code: "API_ROUTE_NOT_FOUND", error: "API route not found." });
    }
    browser = await chromium.launch({ executablePath, headless: true });
    const page = await openChart();
    await page.locator("#symbolBtn").click();
    assert.deepEqual((await bookmarks(page)).filter(id => id !== gold.chartId), [newer.chartId, older.chartId]);
    await Promise.all([
      saved(page, `bookmark:${older.chartId}`),
      page.locator(`[data-bookmark-chart-id="${older.chartId}"]`).click(),
    ]);
    assert.deepEqual((await bookmarks(page)).filter(id => id !== gold.chartId), [older.chartId, newer.chartId]);
    await page.keyboard.press("Escape");

    await page.locator("#realtimeChartBtn").click();
    await Promise.all([
      saved(page, "realtime-default"),
      page.locator("#realtimeChartInterval").selectOption("300000"),
    ]);
    await Promise.all([
      saved(page, "realtime-default"),
      page.getByRole("button", { name: "Disable", exact: true }).click(),
    ]);
    await page.keyboard.press("Escape");

    await page.locator("#indicatorBtn").click();
    await Promise.all([saved(page, `indicator:${newer.chartId}`), page.locator('.master-switch[title="Enable indicator"]').click()]);
    await Promise.all([
      saved(page, `indicator:${newer.chartId}`),
      page.locator('[data-direction="bearish"]').click(),
    ]);
    const visibleBefore = await page.locator("#foundationTfVisible").isChecked();
    await Promise.all([
      saved(page, "indicator-default"),
      saved(page, `indicator:${newer.chartId}`),
      page.locator("#foundationTfVisible").evaluate((input) => input.click()),
    ]);
    await page.locator("#closeIndicator").click();
    const tool = page.locator('[data-drawing-tool="line"]');
    await tool.focus();
    await Promise.all([saved(page, "drawing-order"), page.keyboard.press("Alt+ArrowLeft")]);
    const order = await drawingOrder(page);
    assert.equal(order.indexOf("line"), 0);
    await addLine(page);
    await Promise.all([saved(page, "drawing-style"), page.locator("#lineWidth").selectOption("2")]);

    const journalEntry = { id: "fixture-error-0001", scope: "TEST", recordedAt: Date.now(),
      event: "DURABLE_ERROR", level: "ERROR", stack: "Fixture stack", accessToken: "redact-this-value" };
    assert.equal((await fetch(`${origin}/api/error-journal`, { method: "POST",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(journalEntry) })).status, 200);

    await page.close();
    await server.close();
    await startServer();
    const { entries } = await (await fetch(`${origin}/api/error-journal`)).json();
    assert.ok(entries.find(row => row.id === journalEntry.id && row.stack === "Fixture stack" && row.accessToken === "[redacted]"));
    const differentChart = await openChart(older);
    await differentChart.locator("#realtimeChartBtn").click();
    assert.ok(await differentChart.getByRole("button", { name: "Enable", exact: true }).isVisible());
    await differentChart.keyboard.press("Escape");
    await differentChart.locator("#indicatorBtn").click();
    assert.equal(await differentChart.locator('[data-direction="bearish"]').getAttribute("aria-pressed"), "true");
    assert.equal(await differentChart.locator("#foundationTfVisible").isChecked(), !visibleBefore);
    await differentChart.close();
    const market = await browser.newPage({ timezoneId: "UTC" });
    await market.clock.install({ time: new Date("2026-11-22T21:00:00Z") });
    await market.goto(`${origin}/chart?chartId=${gold.chartId}&tf=5`);
    await market.waitForFunction(() => document.querySelector("#clock")?.dataset.marketState === "closed");
    assert.equal(await market.locator("#clock").evaluate(node => getComputedStyle(node).borderTopColor), "rgb(220, 38, 38)");
    await market.clock.setSystemTime(new Date("2026-11-23T00:00:00Z"));
    await market.clock.runFor(1000);
    await market.waitForFunction(() => document.querySelector("#clock")?.dataset.marketState === "open");
    assert.equal(await market.locator("#clock").evaluate(node => getComputedStyle(node).borderTopColor), "rgb(22, 163, 74)");
    await market.locator("#clock").click();
    assert.match(await market.locator("#clock time").textContent(), /^2026-11-23 03:30:/);
    const clockGap = await market.locator("#clock time").evaluate(clock => {
      const [date, time] = clock.children;
      return time.getBoundingClientRect().left - date.getBoundingClientRect().right;
    });
    assert.ok(clockGap >= 12, "The footer clock separates the date and time visually");
    assert.equal(await market.locator("[data-market-next]").count(), 0);
    assert.match(await market.locator("[data-market-remaining]").textContent(), /^2[12]:\d{2}:\d{2}$/);
    await market.clock.setSystemTime(new Date("2026-11-22T22:59:58Z"));
    await market.clock.runFor(1000);
    await market.waitForFunction(() => document.querySelector("#clock")?.dataset.marketState === "closed");
    await market.clock.setSystemTime(new Date("2027-03-14T22:00:00Z"));
    await market.clock.runFor(1000);
    await market.waitForFunction(() => /^(?:22:59:5\d|23:00:00)$/.test(document.querySelector("[data-market-remaining]")?.textContent));
    await market.clock.setSystemTime(new Date("2026-12-24T18:44:55Z"));
    await market.clock.runFor(1000);
    await market.waitForFunction(() => /^00:00:0[1-5]$/.test(document.querySelector("[data-market-remaining]")?.textContent));
    assert.match(await market.locator("[data-market-instrument]").textContent(), /Holiday hours/);
    await market.clock.setSystemTime(new Date("2026-12-24T18:45:00Z"));
    await market.clock.runFor(1000);
    await market.waitForFunction(() => document.querySelector("#clock")?.dataset.marketState === "closed");
    assert.match(await market.locator("[data-market-remaining]").textContent(), /^3d 04:(?:14:5[89]|15:00)$/);
    await market.close();

    const report = await browser.newPage();
    const entryTime = Date.parse("2026-11-24T08:21:00+03:30") / 1000;
    await report.route("**/api/info/**", route => route.fulfill({ json: { payload: { directions: { bearish: {
      positions: [...Array.from({ length: 40 }, (_, index) => ({ type: "1.1S", entryTime: entryTime - 300 - index * 30 })),
        { type: "2.1S", entryTime, entryPrice: "100.005", anchorSourceTime: entryTime - 60 },
        { type: "2.2S", entryTime, entryPrice: "99.005" }],
      stopAlls: [{ sourceTime: entryTime - 60, number: 1 }],
      aZones: [{ sourceTime: entryTime, number: 1 }],
      bridgeOutput: { stopAlls: [{ formation: "Fixture stop <strong>text</strong> & detail" }] },
    } } }, snapshot: {} } }));
    await report.goto(`${origin}/info/XAUUSD/30s/bearish/1795-1796--0000000000000000.json`);
    await report.locator("#record-search").fill("2026-11-24 08:21:00 |  bearish | 2.1S");
    const visible = report.locator(".event[data-located]");
    assert.equal(await visible.count(), 1);
    assert.ok(await report.locator(".event:not([hidden])").count() > 1);
    assert.ok(await visible.isVisible());
    assert.equal(await visible.getAttribute("data-copy-label"), "2.1S");
    await report.waitForFunction(() => {
      const node = document.querySelector(".event[data-located]");
      if (!node) return false;
      const bounds = node.getBoundingClientRect();
      return scrollY > 0 && bounds.top < innerHeight && bounds.bottom > 0;
    });
    assert.match(await visible.locator(".bridge-yaml").textContent(), /100\.005/);
    assert.match(await visible.locator(".bridge-yaml").textContent(), /Fixture stop <strong>text<\/strong> & detail/);
    assert.equal(await visible.locator(".bridge-yaml strong").count(), 0);

    const apiRoute = "/api/diagnostic-fixture";
    await report.route(`**${apiRoute}`, route => route.fulfill({ status: 503,
      json: { error: "Fixture API detail", code: "FIXTURE_API_ERROR" },
    }));
    const [apiDiagnostic, apiConsole] = await Promise.all([
      report.waitForRequest(request => request.method() === "POST" && new URL(request.url()).pathname === "/api/error-journal"),
      report.waitForEvent("console", { predicate: message => message.text().includes("Fixture API detail") }),
      report.evaluate(route => fetch(route), apiRoute),
    ]);
    const apiEntry = apiDiagnostic.postDataJSON();
    assert.equal(apiEntry.event, "API_REQUEST_FAILED");
    assert.equal(apiEntry.status, 503);
    assert.equal(apiEntry.route, undefined);
    assert.equal(apiEntry.code, undefined);
    assert.doesNotMatch(JSON.stringify(apiEntry), /Fixture API detail|diagnostic-fixture/);
    assert.equal((await apiConsole.args()[1].jsonValue()).route, apiRoute);
    await report.unroute("**/api/info/**");
    const remoteDetail = "Report unavailable <strong>fixture response</strong>";
    await report.route("**/api/info/**", route => route.fulfill({ status: 404, json: { error: remoteDetail, code: "REMOTE_FIXTURE_CODE" } }));
    const [diagnostic] = await Promise.all([
      report.waitForRequest(request => request.method() === "POST" && new URL(request.url()).pathname === "/api/error-journal"),
      report.reload(),
    ]);
    const entry = diagnostic.postDataJSON();
    assert.equal(entry.event, "REPORT_LOAD_FAILED");
    assert.match(entry.error, /HTTP 404/);
    assert.equal(entry.code, undefined);
    assert.ok(!JSON.stringify(entry).includes("fixture response"));
    assert.match(await report.locator("#review-loading p").textContent(), /<strong>fixture response<\/strong>/);
    await report.close();
    const restored = await openChart();
    assert.deepEqual(await drawingOrder(restored), order);
    await addLine(restored, 30);
    assert.equal(await restored.locator("#lineWidth").inputValue(), "2");
    await restored.locator("#symbolBtn").click();
    assert.deepEqual((await bookmarks(restored)).filter(id => id !== gold.chartId), [older.chartId, newer.chartId]);
    assert.equal(await restored.locator(`[data-bookmark-chart-id="${older.chartId}"]`).getAttribute("aria-pressed"), "true");
    await restored.keyboard.press("Escape");
    await restored.locator("#realtimeChartBtn").click();
    assert.equal(await restored.locator("#realtimeChartInterval").inputValue(), "300000");
    assert.equal(await restored.getByRole("button", { name: "Enable", exact: true }).isVisible(), true);
    await restored.keyboard.press("Escape");
    await restored.locator("#indicatorBtn").click();
    assert.equal(await restored.locator("#indicatorEnabled").isChecked(), true);
    assert.equal(await restored.locator('[data-direction="bearish"]').getAttribute("aria-pressed"), "true");
    assert.equal(await restored.locator("#foundationTfVisible").isChecked(), !visibleBefore);
    await restored.locator("#closeIndicator").click();
    await restored.locator("#alertBtn").click();
    await restored.waitForURL("**/advanced-alert");
    await restored.reload();
    await restored.waitForFunction(() => document.querySelector("[data-workspace=alert]"));
    await restored.locator("#candleExportBtn").click();
    await restored.waitForURL("**/faraz");
    const farazEndClock = await restored.locator(".candle-current-time").evaluateAll(outputs => outputs.map(output => {
      const time = output.querySelector("time");
      const expected = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tehran",
        year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
      }).format(new Date(time.dateTime));
      return { displayed: time.textContent, expected, zone: output.querySelector("span").textContent };
    }));
    assert.equal(farazEndClock.length, 2);
    for (const { displayed, expected, zone } of farazEndClock) {
      assert.equal(displayed, expected);
      assert.equal(zone, "Asia/Tehran");
    }
    const algorithmRequests = [];
    restored.on("request", request => {
      if (request.resourceType() !== "document" && /\/algorithm(?:\/|$)/.test(new URL(request.url()).pathname)) {
        algorithmRequests.push(request.url());
      }
    });
    assert.equal(await restored.getByRole("button", { name: "Algorithm", exact: true }).count(), 0);
    await restored.getByRole("button", { name: "Cooking", exact: true }).click();
    await restored.waitForURL("**/cooking?*");
    const cooking = restored.getByRole("region", { name: "Cooking strategy conditions" });
    await cooking.getByRole("heading", { name: "Strategy editor" }).waitFor();
    await cooking.getByRole("button", { name: "Load example" }).click();
    assert.match(await cooking.getByRole("textbox", { name: "Cooking syntax" }).inputValue(), /a AND red\.s/);
    const cooked = restored.waitForResponse(response => new URL(response.url()).pathname === "/api/cooking/conditions"
      && response.request().method() === "POST");
    await cooking.getByRole("button", { name: "Run strategy" }).click();
    const response = await cooked;
    assert.equal(response.status(), 200);
    assert.equal(response.request().postDataJSON().chartId, (await restored.locator("#chartIdFooter").getAttribute("title")).toLowerCase());
    await cooking.getByText(/finalized historical match/).waitFor();
    await restored.locator("#chartNavBtn").click();
    await restored.waitForURL("**/chart?*");
    await restored.goBack();
    await restored.waitForFunction(() => location.pathname === "/cooking" && document.querySelector("[data-workspace=cooking]"));
    await restored.goBack();
    await restored.waitForFunction(() => location.pathname === "/faraz" && document.querySelector("[data-workspace=faraz]"));
    await restored.goBack();
    await restored.waitForFunction(() => location.pathname === "/advanced-alert" && document.querySelector("[data-workspace=alert]"));
    await restored.goForward();
    await restored.waitForFunction(() => location.pathname === "/faraz" && document.querySelector("[data-workspace=faraz]"));
    await restored.goForward();
    await restored.waitForFunction(() => location.pathname === "/cooking" && document.querySelector("[data-workspace=cooking]"));
    await restored.goForward();
    await restored.waitForFunction(() => location.pathname === "/chart" && document.querySelector("[data-workspace=chart]"));
    await restored.setViewportSize({ width: 390, height: 844 });
    const narrowClock = await restored.locator("#clock").boundingBox();
    assert.ok(narrowClock && narrowClock.x + narrowClock.width <= 390, "The footer clock fits on a narrow chart");
    await restored.locator("#symbolBtn").click();
    const menuBounds = await restored.locator("#symbolMenu").boundingBox();
    const bookmarkBounds = await restored.locator(`[data-bookmark-chart-id="${older.chartId}"]`).boundingBox();
    assert.ok(bookmarkBounds.x >= menuBounds.x);
    assert.ok(bookmarkBounds.x + bookmarkBounds.width <= menuBounds.x + menuBounds.width);
    const { search } = new URL(restored.url());
    for (const legacyPath of ["/algorithm", "/"]) {
      await restored.goto(`${origin}${legacyPath}${search}#algorithm-overview`);
      await restored.waitForURL(url => url.pathname === "/chart" && url.search === search && !url.hash);
      assert.equal(await restored.locator("[data-workspace=chart]").count(), 1);
      assert.equal(await restored.locator(".algorithm-view").count(), 0);
    }
    assert.deepEqual(algorithmRequests, []);
    await Promise.all([
      restored.waitForNavigation({ waitUntil: "domcontentloaded" }),
      restored.evaluate(() => {
        setTimeout(async () => {
          const legacyModule = await import("/src/algorithm/page.js?t=legacy");
          legacyModule.initAlgorithmPage({ showChart() {} }).open();
        }, 0);
      }),
    ]);
    await restored.waitForFunction(() => document.querySelector("[data-workspace=chart]"));
    assert.equal(new URL(restored.url()).search, search);
    assert.equal(await restored.locator(".algorithm-view").count(), 0);
    assert.equal(algorithmRequests.length, 1);

    const rawId = new URLSearchParams(search).get("chartId");
    await restored.waitForFunction(id => document.querySelector("#chartIdFooter")?.title.toLowerCase() === id
      && document.querySelector("#loading")?.classList.contains("hidden"), rawId);
    const files = await (await fetch(`${origin}/api/symbols`)).json();
    const file = files.find(item => item.chartId === rawId);
    assert.ok(file);
    const verificationRequests = [];
    const verificationStarts = [];
    await restored.route("**/api/candle-files/realtime", route => {
      verificationStarts.push(performance.now());
      verificationRequests.push(route.request().postDataJSON());
      if (verificationRequests.length === 1) return route.fulfill({ contentType: "application/x-ndjson", body: '{"progress":30}\n' });
      return route.fulfill({ json: { file, candles: [], verification: { status: "verified", checkedCount: file.count,
        verifiedCount: file.count, totalCount: file.count, correctedCount: 0, recoveredCount: 0 } } });
    });
    await restored.locator("#realtimeChartBtn").click();
    await restored.getByRole("button", { name: "Verify All", exact: true }).click();
    await restored.waitForFunction(() => document.querySelector("[data-verify-meter]")?.value === 100);
    assert.equal(verificationRequests.length, 2);
    assert.deepEqual(verificationRequests[0], verificationRequests[1]);
    assert.ok(verificationStarts[1] - verificationStarts[0] >= 2_900);
    const journal = await (await fetch(`${origin}/api/error-journal`)).json();
    assert.ok(!journal.entries.some(entry => entry.event === "REALTIME_CANDLE_CHECK_DEFERRED"));
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await server?.close();
    if (priorStateRoot === undefined) delete process.env.TRADINGBOT_LOCAL_STATE_ROOT;
    else process.env.TRADINGBOT_LOCAL_STATE_ROOT = priorStateRoot;
    assert.equal(path.dirname(stateRoot), tempRoot);
    await fs.rm(stateRoot, { recursive: true, force: true });
  }
});
