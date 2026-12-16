import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { createRawResourceStore } from "../../server/raw-resource-store.js";
import { useExactApi } from "../../server/api-routing.js";
import { createRealtimeClock } from "../../server/realtime-clock.js";

const root = fileURLToPath(new URL("../../", import.meta.url));
const executablePath = [process.env.TRADINGBOT_TEST_CHROMIUM, "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find(candidate => candidate && existsSync(candidate));

test("news, cache sizes, diagnostics and launcher recovery work in the browser", {
  skip: !executablePath && "Chromium or Edge is required", timeout: 55_000,
}, async () => {
  const tmp = path.join(root, "state", "tmp");
  await fs.mkdir(tmp, { recursive: true });
  const stateRoot = await fs.mkdtemp(path.join(tmp, "workstation-news-test-"));
  const previous = process.env.TRADINGBOT_LOCAL_STATE_ROOT;
  const previousLauncher = process.env.TRADINGBOT_LAUNCHER_PID;
  process.env.TRADINGBOT_LOCAL_STATE_ROOT = stateRoot;
  let server, browser, launcher;
  try {
    const now = Date.now(), tail = Math.floor(now / 60_000) * 60;
    const dayAt = Math.floor(now / 86_400_000) * 86_400_000;
    const candles = Array.from({ length: 60 }, (_, i) => ({ time: tail - (59 - i) * 60,
      open: 100 + i, close: 100 + i, high: 101 + i, low: 99 + i }));
    const store = createRawResourceStore({ rootDir: path.join(stateRoot, "data", "raw") });
    const gold = store.write({ broker: "FOREXCOM", symbol: "XAUUSD", timeframe: "1M", candles });
    const oil = store.write({ broker: "FXCM", symbol: "USOIL", timeframe: "1M", candles });
    const cache = path.join(stateRoot, "cache");
    const scratch = path.join(stateRoot, "tmp", "faraz-candle-exports");
    await fs.mkdir(cache, { recursive: true });
    await fs.mkdir(scratch, { recursive: true });
    const legacy = { id: "legacy-launcher-outage", event: "LAUNCHER_DISCONNECTED", level: "ERROR", recordedAt: now };
    await fs.writeFile(path.join(cache, "error-journal.jsonl"), JSON.stringify(legacy) + "\n");
    await fs.writeFile(path.join(scratch, "fixture.json.tmp"), " ".repeat(2048));
    const make = ({ id, title, offset, impact = "High" }) => ({ id, title, at: now + offset, dayAt,
      currency: "USD", impact, forecast: "80K", previous: "62K", url: "https://www.forexfactory.com/calendar/79-us-non-farm-employment-change" });
    const news = make({ id: "nfp", title: "Non-Farm Employment Change", offset: 135_000 });
    const medium = make({ id: "core-ppi", title: "Core PPI m/m", offset: 65_000, impact: "Medium" });
    const inventories = make({ id: "crude", title: "Crude Oil Inventories", offset: 170_000, impact: "Low" });
    const more = [-1, 1].flatMap(sign => Array.from({ length: 24 }, (_, i) => make({
      id: `ppi-${sign}-${i}`, title: "PPI m/m", impact: "Medium", offset: sign * (i + 1) * 86_400_000,
    })));
    await fs.writeFile(path.join(cache, "forex-calendar.json"), JSON.stringify({
      fetchedAt: now, latestDay: dayAt, events: [news, medium, inventories, ...more].sort((a, b) => a.at - b.at),
    }));
    launcher = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { windowsHide: true });
    process.env.TRADINGBOT_LAUNCHER_PID = String(launcher.pid);
    server = await createServer({ root, configFile: path.join(root, "vite.config.js"), configLoader: "native",
      cacheDir: path.join(stateRoot, "vite-cache"), server: { host: "127.0.0.1", port: 0 },
      plugins: [{ name: "workstation-api-test", enforce: "pre", configureServer(instance) {
        useExactApi(instance.middlewares, "/api/throwing-fixture", async () => { throw new Error("Fixture backend failure"); });
      } }],
    });
    await server.listen();
    const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
    const icon = await fetch(origin + "/favicon.ico");
    assert.equal(icon.status, 200);
    assert.match(icon.headers.get("content-type"), /image\/(?:x-icon|vnd\.microsoft\.icon)/);
    const viteClient = await (await fetch(origin + "/@vite/client")).text();
    assert.doesNotMatch(viteClient, /await waitForSuccessfulPing\(url\.href\);\s*location\.reload\(\);/);
    const usage = await (await fetch(origin + "/api/app-cache/usage")).json();
    assert.deepEqual(usage.layers.temporary, { files: 1, bytes: 2048 });
    const listing = await (await fetch(origin + "/api/forex-calendar?asset=oil")).json();
    assert.deepEqual(listing.events.map(event => event.id), ["nfp", "crude"]);
    assert.equal((await fetch(origin + "/api/app-cache/usage/other")).status, 404);
    assert.equal((await fetch(origin + "/api/symbols", { method: "PUT" })).status, 405);
    const failing = await fetch(origin + "/api/throwing-fixture");
    assert.equal(failing.status, 500);
    assert.equal((await failing.json()).code, "API_HANDLER_FAILED");

    browser = await chromium.launch({ executablePath });
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
    await context.route(/^https:\/\/fonts\.(?:googleapis|gstatic)\.com\//, route => route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(9000);
    await page.addInitScript(() => {
      const request = window.fetch.bind(window);
      window.fetch = (input, options) => {
        if (window.testPreferenceWrites != null && input === "/api/workspace-preferences" && options?.method === "PATCH") {
          const { key, value } = JSON.parse(options.body);
          if (key === "forex-news-filters" && value.medium === false && window.testPreferenceWrites++ === 0) {
            return Promise.reject(new TypeError("Failed to fetch"));
          }
        }
        return request(input, options);
      };
    });
    const seen = [];
    page.on("console", message => seen.push([message.type(), message.text()]));
    await page.goto(`${origin}/chart?chartId=${gold.chartId}&tf=60`);
    const marker = page.getByRole("button", { name: news.title, exact: true });
    await marker.waitFor();
    assert.equal(await marker.getAttribute("data-impact"), "high");
    assert.equal(await page.locator(".forex-trigger").getAttribute("data-impact"), "high");
    assert.equal(await page.locator(".forex-trigger svg").evaluate(el => getComputedStyle(el).animationName), "none");
    assert.equal(await page.getByRole("button", { name: inventories.title, exact: true }).count(), 0);
    await marker.hover();
    await page.locator(".forex-marker-detail").getByText("80K", { exact: true }).waitFor();
    assert.match(await page.locator(".forex-marker-detail a").getAttribute("href"), /forexfactory\.com\/calendar\//);

    const amber = "rgb(255, 194, 71)", tint = "rgb(255, 240, 194)", amberText = "rgb(117, 73, 0)";
    const style = (locator, property, pseudo = null) => locator.evaluate((element, { property, pseudo }) =>
      getComputedStyle(element, pseudo).getPropertyValue(property), { property, pseudo });
    const waitForTriggerColor = (impact, color) => page.waitForFunction(({ impact, color }) => {
      const trigger = document.querySelector(".forex-trigger");
      return trigger?.dataset.impact === impact && getComputedStyle(trigger).color === color;
    }, { impact, color });
    const mediumMarker = page.getByRole("button", { name: medium.title, exact: true });
    await mediumMarker.hover();
    const mediumDetail = page.locator('.forex-marker-detail[data-impact="medium"]');
    await mediumDetail.getByText(medium.title, { exact: true }).waitFor();
    assert.equal(await style(page.locator('.forex-marker[data-impact="medium"]'), "border-left-color"), amber);
    assert.equal(await style(mediumMarker, "background-color", "::before"), amber);
    assert.equal(await style(mediumDetail, "border-top-color"), amber);
    assert.equal(await style(mediumDetail.locator(".forex-impact"), "background-color"), tint);

    await page.locator(".forex-trigger").hover();
    const quickNews = page.getByRole("region", { name: "Forex news", exact: true });
    await quickNews.locator("[data-next-countdown]").waitFor();
    assert.match(await style(quickNews, "backdrop-filter"), /blur\(/);
    const captures = process.env.TRADINGBOT_NEWS_QA;
    if (captures) await quickNews.screenshot({ path: path.join(captures, "forex-news.png") });
    const red = quickNews.getByLabel("High impact");
    await red.uncheck();
    await marker.waitFor({ state: "detached" });
    await waitForTriggerColor("medium", amber);
    assert.equal(await style(quickNews.locator('.forex-filter[data-impact="medium"] i'), "background-color"), amber);
    const quickPreview = quickNews.locator('.forex-next[data-impact="medium"]');
    assert.equal(await style(quickPreview, "border-inline-start-color"), amber);
    assert.equal(await style(quickPreview, "background-color"), tint);
    assert.equal(await style(quickPreview.locator(".forex-countdown"), "background-color"), tint);
    assert.equal(await style(quickPreview.locator(".forex-countdown"), "color"), amberText);
    await red.check();
    await marker.waitFor();
    await waitForTriggerColor("high", "rgb(201, 47, 61)");
    await quickNews.getByRole("button", { name: "Open calendar" }).click();
    await page.getByRole("heading", { name: "Past (20)" }).waitFor();
    await page.getByRole("heading", { name: "Upcoming (20)" }).waitFor();
    assert.equal(await page.locator(":focus").getAttribute("data-next-event"), "");
    await page.locator(".forex-calendar-options summary").click();
    const dialog = page.getByRole("dialog", { name: "Forex calendar" });
    assert.equal(await style(dialog.locator('.forex-next[data-impact="medium"]'), "border-inline-start-color"), amber);
    assert.equal(await style(dialog.locator('.forex-filter[data-impact="medium"] i'), "background-color"), amber);
    const calendarBadges = await dialog.locator('.forex-event[data-impact="medium"] .forex-impact').evaluateAll(badges =>
      badges.map(badge => [getComputedStyle(badge).backgroundColor, getComputedStyle(badge).color]));
    assert.ok(calendarBadges.length > 20);
    assert.ok(calendarBadges.every(([background, text]) => background === tint && text === amberText));
    assert.equal(await style(dialog.locator('.forex-event[data-next-event][data-impact="medium"]'), "border-top-color"), amber);
    assert.equal(await dialog.getByLabel("High impact").isChecked(), true);
    await page.evaluate(() => { window.testPreferenceWrites = 0; });
    await Promise.all([
      page.waitForResponse(response => response.url().endsWith("/api/workspace-preferences") && response.ok()
        && response.request().method() === "PATCH" && response.request().postDataJSON().value?.medium === false),
      dialog.getByLabel("Medium impact").uncheck(),
    ]);
    const settings = await (await fetch(origin + "/api/workspace-preferences")).json();
    assert.equal(settings.preferences["forex-news-filters"].medium, false);
    assert.equal(await page.evaluate(() => window.testPreferenceWrites), 2);
    await page.evaluate(() => { delete window.testPreferenceWrites; });
    await dialog.getByLabel("Medium impact").check();
    if (captures) await dialog.screenshot({ path: path.join(captures, "forex-calendar-desktop.png") });
    assert.equal(new URL(page.url()).searchParams.get("panel"), "news");
    await page.setViewportSize({ width: 375, height: 812 });
    const narrowDialog = await page.getByRole("dialog", { name: "Forex calendar" }).boundingBox();
    assert(narrowDialog.x >= 0 && narrowDialog.x + narrowDialog.width <= 375);
    await dialog.getByRole("button", { name: "Past", exact: true }).click();
    assert.equal(await dialog.getByRole("heading", { name: "Past (20)" }).isVisible(), true);
    assert.equal(await dialog.getByRole("heading", { name: "Upcoming (20)" }).isVisible(), false);
    await dialog.getByRole("button", { name: "Upcoming", exact: true }).click();
    if (captures) await page.screenshot({ path: path.join(captures, "forex-calendar-mobile.png") });
    await page.setViewportSize({ width: 812, height: 375 });
    const landscapeDialog = await page.getByRole("dialog", { name: "Forex calendar" }).boundingBox();
    assert(landscapeDialog.y >= 0 && landscapeDialog.y + landscapeDialog.height <= 375);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.getByRole("button", { name: "Close Forex calendar" }).click();
    const candleChecks = [];
    await page.route("**/api/candle-files/realtime", route => {
      const body = route.request().postDataJSON();
      if (body.id !== "transport-retry-fixture") return route.continue();
      candleChecks.push(body);
      return candleChecks.length === 1 ? route.abort() : route.fulfill({ json: { verified: true } });
    });
    const retry = await page.evaluate(async () => {
      const { requestRealtimeUpdate } = await import("/src/features/realtime-chart.js");
      return requestRealtimeUpdate({ id: "transport-retry-fixture", lastCandleTime: 123, baseSha256: "fixture" },
        { signal: AbortSignal.timeout(8_000) });
    });
    assert.equal(retry.result.verified, true);
    assert.equal(candleChecks.length, 2);
    assert.deepEqual(candleChecks[0], candleChecks[1]);
    await page.unroute("**/api/candle-files/realtime");
    await page.locator("#clock").hover();
    await page.locator("#marketClockPopup").waitFor();
    assert.doesNotMatch(await page.locator("#marketClockPopup").innerText(), /GMT|\d\d:\d\d:\d\d.*Tehran/);
    await page.keyboard.press("Escape");

    await page.locator("#reloadIndicatorBtn").click();
    await page.getByRole("tab", { name: "App cache" }).click();
    assert.equal(new URL(page.url()).searchParams.get("panel"), "cache-app");
    const scratchSize = page.locator('[data-cache-usage="temporary"]');
    await page.waitForFunction(() => document.querySelector('[data-cache-usage="temporary"]')?.textContent === "1 file · 2 KiB");
    assert.equal(await scratchSize.getAttribute("title"), "2,048 bytes");
    await page.getByRole("button", { name: "Close project cache" }).click();
    await page.evaluate(async () => {
      console.info("ignored-info-fixture");
      console.warn("console-only-warning-fixture");
      await fetch("/api/missing-fixture");
    });
    process.emit("tradingbot:launcher-diagnostic", { event: "INTERNET_CONNECTION_LOST", level: "WARN", message: "Probe warning fixture" });
    await page.locator("#healthStatus").click();
    await page.locator("#errorLogList").getByText("Fixture backend failure", { exact: true }).waitFor();
    assert(seen.some(([level, message]) => level === "warning" && message.includes("console-only-warning-fixture")));
    assert.equal(await page.locator('#errorLogList [data-level="WARN"]').count(), 0);
    assert((await (await fetch(origin + "/api/runtime")).json()).warnings.some(row => row.event === "INTERNET_CONNECTION_LOST"));
    if (!seen.some(([level, message]) => level === "warning" && message.includes("Probe warning fixture"))) {
      await page.waitForEvent("console", { predicate: event => event.type() === "warning" && event.text().includes("Probe warning fixture") });
    }
    const journal = await (await fetch(origin + "/api/error-journal")).json();
    assert(journal.entries.every(entry => entry.level === "ERROR"));
    assert(!journal.entries.some(entry => entry.event === "API_CONNECTION_FAILED" &&
      ["/api/workspace-preferences", "/api/candle-files/realtime"].includes(entry.route)));
    await page.waitForFunction(() => window.document.querySelector("#healthStatus")?.dataset.state === "error");
    assert.equal(await page.getByText("Probe warning fixture", { exact: true }).count(), 0);
    assert(!seen.some(([, message]) => message.includes("ignored-info-fixture")));
    await page.getByRole("button", { name: "Close error log" }).click();

    let inventoryFailures = 1;
    const retriedInventoryRequests = new WeakSet();
    const inventoryRoute = route => {
      if (inventoryFailures > 0) {
        inventoryFailures--;
        return route.abort("connectionreset");
      }
      retriedInventoryRequests.add(route.request());
      return route.continue();
    };
    const readInventoryErrors = async () => (await (await fetch(origin + "/api/error-journal")).json())
      .entries.filter(entry => entry.route === "/api/symbols");
    const recoveredInventory = page.waitForResponse(response => retriedInventoryRequests.has(response.request()) && response.ok());
    await page.route("**/api/symbols", inventoryRoute);
    try {
      await recoveredInventory;
      assert.equal(inventoryFailures, 0);
      assert.deepEqual(await readInventoryErrors(), [], "A recovered inventory refresh must not enter the Error log");

      const savedInventoryError = page.waitForResponse(response => {
        const request = response.request();
        return new URL(response.url()).pathname === "/api/error-journal" && request.method() === "POST"
          && response.ok() && request.postDataJSON()?.event === "SYMBOL_INVENTORY_REFRESH_FAILED";
      });
      inventoryFailures = 2;
      await savedInventoryError;
      assert.equal(inventoryFailures, 0);
      const inventoryErrors = await readInventoryErrors();
      assert.equal(inventoryErrors.length, 1, "The exhausted inventory retry records only one error");
      assert.equal(inventoryErrors[0].event, "SYMBOL_INVENTORY_REFRESH_FAILED");
      assert.equal(await page.locator("#loading").isVisible(), false);
    } finally {
      await page.unroute("**/api/symbols", inventoryRoute);
    }

    async function append(file, time) {
      const current = store.getListed(file.id);
      return store.appendLatest(current, [{ ...candles.at(-1), time }], 60, store.version(file.id), AbortSignal.timeout(5_000));
    }
    await page.route("**/api/candle-files/realtime", route => {
      if (route.request().postDataJSON().phase === "replay") return route.fulfill({ json: {} });
      return route.continue();
    });
    const rawRefreshLogOffset = seen.length;
    const firstRead = Promise.withResolvers();
    const resumeRead = Promise.withResolvers();
    const firstRevision = await append(gold, tail + 60);
    await page.route("**/api/candles?*", async route => {
      if (new URL(route.request().url()).searchParams.get("id") === firstRevision.id) {
        firstRead.resolve();
        await resumeRead.promise;
      }
      await route.continue();
    });
    await page.evaluate(() => { window.beforeRawRefresh = document.querySelector("#chart canvas"); });
    try {
      await Promise.race([firstRead.promise, page.waitForTimeout(9_000).then(() => assert.fail("Chart did not request the updated RAW file"))]);
      assert.equal(await page.locator("#loading").isVisible(), false);
      await append(firstRevision, tail + 120);
    } finally { resumeRead.resolve(); }
    await page.waitForFunction(() => document.querySelector("#candleCount")?.textContent === "62 candles");
    assert(await page.evaluate(() => window.beforeRawRefresh === document.querySelector("#chart canvas")));
    assert.equal(new URL(page.url()).searchParams.get("tf"), "60");
    assert(!seen.slice(rawRefreshLogOffset).some(([, message]) => message.includes("SYMBOL_INVENTORY_REFRESH_FAILED")));
    await page.unroute("**/api/candles?*");
    await page.unroute("**/api/candle-files/realtime");
    const streamBodies = (await Promise.all([
      fetch(origin + "/api/candle-files/clock"),
      fetch(origin + "/api/reactions/progress?requestId=shutdown-fixture"),
    ])).map(response => response.text());
    await Promise.all([server.restart(), ...streamBodies]);
    assert.equal(server.httpServer.address().port, Number(new URL(origin).port));
    await Promise.all([
      page.waitForResponse(response => response.url().endsWith("/api/runtime") && response.ok()),
      page.evaluate(() => dispatchEvent(new Event("focus"))),
    ]);
    assert(await page.evaluate(() => window.beforeRawRefresh === document.querySelector("#chart canvas")));
    assert.equal(await page.locator("#loading").isVisible(), false);

    await page.route("**/api/forex-calendar", route => route.abort());
    await page.goto(`${origin}/chart?chartId=${oil.chartId}&tf=60`);
    await page.getByRole("button", { name: inventories.title, exact: true }).waitFor();
    let failedProbes = 0;
    await page.route("**/api/runtime", route => {
      if (failedProbes++ === 0) return route.abort();
      return route.continue();
    });
    await Promise.all([
      page.waitForResponse(response => response.url().endsWith("/api/runtime") && response.ok()),
      page.evaluate(() => dispatchEvent(new Event("focus"))),
    ]);
    assert.equal(failedProbes, 2);
    await page.unroute("**/api/runtime");
    assert.equal(await page.getByText("Launcher disconnected", { exact: true }).isVisible(), false);
    assert(!seen.some(([, message]) => message.includes("LAUNCHER_DISCONNECTED")));
    await page.route("**/api/faraz/auth/status?passive=1", route => route.abort());
    await page.evaluate(() => dispatchEvent(new Event("focus")));
    const companion = await page.context().newPage();
    await companion.goto(`${origin}/chart?chartId=${oil.chartId}&tf=60`);
    await companion.locator(".forex-trigger").waitFor();
    const tabs = [page, companion];
    for (const tab of tabs) {
      await tab.locator("#loading").waitFor({ state: "hidden" });
      await tab.evaluate(() => {
        // Keep elapsed time exact at the five-minute boundary in both tabs.
        const now = Math.floor(performance.now());
        window.outageTestOffset = 0;
        performance.now = () => now + window.outageTestOffset;
        window.outageTestChart = document.querySelector("#chart canvas");
        const request = window.fetch.bind(window);
        window.fetch = async (input, options) => {
          const offset = window.outageTestOffset;
          const response = await request(input, options);
          if (input === "/api/runtime" && response.ok) {
            const readBody = response.json.bind(response);
            response.json = async () => {
              const status = await readBody();
              if (window.outageTestUnready) status.ready = false;
              if (window.outageTestInstance) status.runtimeInstance = window.outageTestInstance;
              // Observe the probe after the browser has applied the health response.
              setTimeout(() => { window.outageTestProbe = { offset, launcherAlive: status.launcherAlive }; }, 0);
              return status;
            };
          }
          return response;
        };
      });
    }
    async function probeAt(tab, offset, launcherAlive) {
      await tab.evaluate(offset => {
        window.outageTestProbe = null;
        window.outageTestOffset = offset;
        dispatchEvent(new Event("focus"));
      }, offset);
      await tab.waitForFunction(({ offset, launcherAlive }) => {
        const probe = window.outageTestProbe;
        return probe?.offset === offset && probe.launcherAlive === launcherAlive;
      }, { offset, launcherAlive }, { polling: 50 });
    }
    for (const tab of tabs) await probeAt(tab, 0, true);
    await Promise.all([
      page.waitForRequest(request => new URL(request.url()).pathname === "/api/symbols"),
      page.evaluate(() => {
        window.outageTestInstance = crypto.randomUUID();
        dispatchEvent(new Event("focus"));
      }),
    ]);
    assert(await page.evaluate(() => window.outageTestChart === document.querySelector("#chart canvas")));
    const exited = once(launcher, "exit");
    launcher.kill();
    await exited;
    const runtime = await (await fetch(origin + "/api/runtime")).json();
    assert.equal(runtime.launcherAlive, false);
    assert.equal(runtime.ready, true);
    const failedHealth = await fetch(origin + "/api/health");
    assert.equal(failedHealth.status, 503);
    assert.equal((await failedHealth.json()).code, "LOCAL_LAUNCHER_STOPPED");
    assert.ok(!(await (await fetch(origin + "/api/error-journal")).json()).entries.some(entry => entry.route === "/api/health"));
    for (const tab of tabs) {
      const notice = tab.getByRole("alert").getByText("Launcher disconnected");
      await probeAt(tab, 0, false);
      await probeAt(tab, 299_999, false);
      await probeAt(tab, 300_000, false);
      await probeAt(tab, 300_001, false);
      assert.equal(await notice.isVisible(), false);
    }
    for (const tab of tabs) {
      const notice = tab.getByRole("alert").getByText("Launcher disconnected");
      await tab.evaluate(() => { window.outageTestUnready = true; });
      await probeAt(tab, 300_001, false);
      await probeAt(tab, 600_001, false);
      assert.equal(await notice.isVisible(), false);
      await probeAt(tab, 600_002, false);
      await notice.waitFor();
      assert.equal(await tab.locator("#chart").isVisible(), true);
      assert.equal(await tab.locator("#loading").isVisible(), false);
      assert(await tab.evaluate(() => window.outageTestChart === document.querySelector("#chart canvas")));
    }
    assert.equal(seen.filter(([, message]) => message.includes("LAUNCHER_DISCONNECTED")).length, 1);
    process.env.TRADINGBOT_LAUNCHER_PID = String(process.pid);
    for (const tab of tabs) {
      await tab.evaluate(() => { window.outageTestUnready = false; });
      await probeAt(tab, 601_000, true);
      await tab.getByText("Launcher disconnected", { exact: true }).waitFor({ state: "hidden" });
      assert(await tab.evaluate(() => window.outageTestChart === document.querySelector("#chart canvas")));
    }
    const afterOutage = await (await fetch(origin + "/api/error-journal")).json();
    assert.equal(afterOutage.entries.filter(entry => entry.event === "LAUNCHER_DISCONNECTED").length, 0);
    assert(!afterOutage.entries.some(entry => entry.error?.includes("LAUNCHER_DISCONNECTED")));
    assert(!seen.some(([, message]) => message.includes("FOREX_CALENDAR_UNREACHABLE")));
    assert(!afterOutage.entries.some(entry => entry.event === "JOURNAL_UNAVAILABLE" || entry.route === "/api/faraz/auth/status"));
    await page.evaluate(() => {
      const readClock = Date.now;
      Date.now = () => readClock() + 3_900_000;
    });
    await page.getByRole("button", { name: inventories.title, exact: true }).waitFor({ state: "detached" });
  } finally {
    await browser?.close();
    await server?.close();
    if (launcher && launcher.exitCode === null && launcher.signalCode === null) launcher.kill();
    if (previous === undefined) delete process.env.TRADINGBOT_LOCAL_STATE_ROOT;
    else process.env.TRADINGBOT_LOCAL_STATE_ROOT = previous;
    if (previousLauncher === undefined) delete process.env.TRADINGBOT_LAUNCHER_PID;
    else process.env.TRADINGBOT_LAUNCHER_PID = previousLauncher;
    await fs.rm(stateRoot, { recursive: true, force: true });
  }
});

test("eight hidden Chart subscriptions share a clock and leave the browser free to reach the local API", {
  skip: !executablePath && "Chromium or Edge is required", timeout: 25_000,
}, async () => {
  let openClocks = 0;
  const clock = createRealtimeClock();
  const server = await createServer({ root, configFile: false, server: { host: "127.0.0.1", port: 0, watch: null, ws: false },
    plugins: [{ name: "test-shared-clock", configureServer(instance) {
      useExactApi(instance.middlewares, "/clock-fixture", (_req, res) => {
        res.writeHead(200, { "Content-Type": "text/html" }).end("<!doctype html><title>Clock fixture</title>");
      });
      useExactApi(instance.middlewares, "/api/candle-files/clock", (req, res) => {
        openClocks++;
        res.once("close", () => openClocks--);
        clock(req, res);
      });
      useExactApi(instance.middlewares, "/api/runtime", (_req, res) => res.end("ready"));
    } }],
  });
  let browser;
  try {
    await server.listen();
    const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
    browser = await chromium.launch({ executablePath });
    const context = await browser.newContext();
    const pages = await Promise.all(Array.from({ length: 8 }, async () => {
      const tab = await context.newPage();
      await tab.goto(origin + "/clock-fixture");
      await tab.evaluate(async () => {
        const { connectBackgroundClock } = await import("/src/features/realtime-chart.js");
        await new Promise(resolve => {
          window.closeTestClock = connectBackgroundClock(window, active => { if (active) resolve(); }, null);
        });
      });
      return tab;
    }));
    assert.equal(openClocks, 1);
    assert.deepEqual(await Promise.all(pages.map(tab => tab.evaluate(() =>
      fetch("/api/runtime", { signal: AbortSignal.timeout(3_000) }).then(res => res.text())))), Array(8).fill("ready"));
    await Promise.all(pages.map(tab => tab.evaluate(() => window.closeTestClock())));
    await new Promise((resolve, reject) => {
      const until = Date.now() + 3_000;
      function check() {
        if (openClocks === 0) return resolve();
        if (Date.now() >= until) return reject(new Error("The shared clock did not release its last subscription."));
        setTimeout(check, 25);
      }
      check();
    });
  } finally {
    await browser?.close();
    await server.close();
  }
});
