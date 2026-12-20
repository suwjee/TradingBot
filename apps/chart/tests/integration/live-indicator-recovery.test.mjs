import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline";
import { chromium } from "playwright-core";
import { reviewRecords } from "../../src/features/manual-review/render.js";
import { readRealtimeUpdate } from "../../src/features/realtime-chart.js";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createRawResourceStore } from "../../server/raw-resource-store.js";
import { createAlertMonitor, normalizeAlertRule } from "../../src/features/alerts/rules.js";

const chart = fileURLToPath(new URL("../../", import.meta.url));
const chromiumPath = [process.env.TRADINGBOT_TEST_CHROMIUM,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].filter(Boolean);

test("enabled Advanced Alert continues only its selected cache without a browser", { timeout: 60_000 }, async () => {
  const tmp = path.join(chart, "state", "tmp");
  await fs.mkdir(tmp, { recursive: true });
  const stateRoot = await fs.mkdtemp(path.join(tmp, "advanced-alert-background-"));
  const store = createRawResourceStore({ rootDir: path.join(stateRoot, "data", "raw") });
  const start = Math.floor(Date.now() / 5000) * 5 - 1600;
  const price = index => Math.round((100 + 5 * Math.sin(index / 3) + 2 * Math.sin(index / 11) + index / 100) * 100) / 100;
  const rows = Array.from({ length: 340 }, (_, index) => {
    const open = price(index - 1), close = price(index);
    return { time: start + index * 5, open, close,
      high: Math.round((Math.max(open, close) + .4) * 100) / 100,
      low: Math.round((Math.min(open, close) - .4) * 100) / 100 };
  });
  const raw = store.get(store.write({ broker: "TEST", symbol: "ALERT", timeframe: "5S", candles: rows.slice(0, 80) }).id);
  const marketFixture = path.join(stateRoot, "market.json");
  const secret = path.join(stateRoot, "secret");
  let server;
  try {
    await fs.mkdir(secret);
    await fs.writeFile(path.join(secret, "faraz-session.dpapi.json"), JSON.stringify({ format: "clear-text",
      "x-access-token": "test-token", farazSession: "test-session", storageState: { cookies: [], origins: [] } }));
    await fs.writeFile(marketFixture, JSON.stringify(rows));
    server = await launch(stateRoot, marketFixture);
    const request = { id: raw.id, chartId: raw.chartId, liveSession: true, direction: "bullish",
      timeframe: 5, chartTimeframe: 5, from: raw.from, to: raw.to, blueLines: true };
    const target = await server.post("", { ...request, tabId: "alert-target" });
    await indicator(target);
    const cacheId = target.headers.get("X-QG-Cache-Id");
    const unrelated = await server.post("", { ...request, tabId: "alert-other", direction: "bearish" });
    await indicator(unrelated);
    const otherId = unrelated.headers.get("X-QG-Cache-Id");
    const activatedAt = (raw.to + 5) * 1000 + 500;
    const steps = ["a", "s", "e", "stopall", "ph", "pl", "order-audit", "active-liquidity"].flatMap(behavior =>
      ["verify", "stop"].map(action => ({ behavior, action })));
    steps.push({ behavior: "change-direction", changeTo: "bullish" }, { behavior: "change-direction", changeTo: "bearish" });
    const rule = { id: "background-alert", name: "Background alert", enabled: true, sound: false, seconds: 3, activatedAt,
      scope: { chartId: raw.chartId, cacheId, timeframe: 5, chartTimeframe: 5, chartName: "TEST:ALERT", direction: "bullish" },
      steps, operators: steps.slice(1).map(() => "OR") };
    const reactionRule = { ...rule, id: "legacy-reaction", steps: [["reaction"]], operators: undefined };
    const futureRule = { ...reactionRule, id: "not-yet-eligible", activatedAt: (rows.at(-1).time + 1) * 1000 };
    const rules = [rule, reactionRule, futureRule];
    const patch = async (key, value) => {
      const response = await fetch(`${server.origin}/api/workspace-preferences`, { method: "PATCH",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, value }) });
      assert.equal(response.status, 200);
      await response.json();
    };
    await patch(`realtime:${raw.chartId}`, { enabled: false, indicatorCalculation: false, intervalMs: 5000 });
    await patch("alert-rules", rules);
    async function until(read, predicate, timeout = 30_000) {
      const deadline = Date.now() + timeout;
      let actual;
      while (Date.now() < deadline) {
        actual = await read();
        if (predicate(actual)) return actual;
        await new Promise(resolve => setTimeout(resolve, 300));
      }
      assert.fail(`Background observation timed out: ${JSON.stringify(actual)}`);
    }
    const cacheList = async () => (await (await fetch(`${server.origin}/api/reactions/caches?chartId=${raw.chartId}`)).json()).entries;
    const state = async () => (await fetch(`${server.origin}/api/advanced-alert/state`)).json();
    const entries = await until(cacheList, entries => entries.find(entry => entry.cacheId === cacheId)?.to > raw.to);
    assert.equal(entries.find(entry => entry.cacheId === otherId).to, raw.to);
    const observed = await until(state, value => value.events.length > 0 && value.statuses[cacheId] === "Monitoring");
    const candleTimes = new Set(rows.map(row => row.time));
    assert.ok(observed.events.some(entry => entry.ruleId === reactionRule.id));
    assert.ok(observed.events.every(entry => [rule.id, reactionRule.id].includes(entry.ruleId) && entry.activatedAt === activatedAt));
    for (const entry of observed.events) {
      assert.equal(entry.time, entry.events.at(-1).time);
      assert.ok(entry.events.every(event => event.time * 1000 > activatedAt && candleTimes.has(event.time)));
    }
    await patch("alert-rules", rules.map(rule => ({ ...rule, enabled: false })));
    await until(state, value => !Object.hasOwn(value.statuses, cacheId), 10_000);
    assert.equal((await cacheList()).find(entry => entry.cacheId === otherId).to, raw.to);
  } finally {
    await server?.stop();
    await fs.rm(stateRoot, { recursive: true, force: true });
  }
});
const startVite = `
  import { createServer } from "vite";
  import fs from "node:fs/promises";
  import streams from "node:fs";
  import net from "node:net";
  let marketPlugin;
  if (process.env.TRADINGBOT_TEST_MARKET) {
    const rows = JSON.parse(await fs.readFile(process.env.TRADINGBOT_TEST_MARKET, "utf8"));
    let requests = 0, cancelled = 0, holdNext = false;
    globalThis.fetch = async (input, { signal } = {}) => {
      const url = new URL(input);
      if (url.pathname !== "/api/customer/trading-view/history") throw new Error("Unexpected upstream test route");
      requests++;
      if (holdNext) {
        holdNext = false;
        await new Promise((_, reject) => {
          function abort() { cancelled++; reject(signal.reason); }
          if (signal.aborted) abort();
          else signal.addEventListener("abort", abort, { once: true });
        });
      }
      const current = process.env.TRADINGBOT_TEST_HOLD_INDICATOR_PIPE === "1"
        ? JSON.parse(await fs.readFile(process.env.TRADINGBOT_TEST_MARKET, "utf8")) : rows;
      const selected = current.filter(row => row.time >= Number(url.searchParams.get("from"))
        && row.time <= Number(url.searchParams.get("to")));
      return Response.json({ s: "ok", t: selected.map(row => row.time), o: selected.map(row => row.open),
        h: selected.map(row => row.high), l: selected.map(row => row.low), c: selected.map(row => row.close) });
    };
    marketPlugin = { name: "test-market-gate", configureServer(server) {
      server.middlewares.use("/__test/market-gate", (req, res) => {
        if (req.method === "PUT") holdNext = true;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ requests, cancelled }));
      });
    } };
  }
  const heldPath = process.env.TRADINGBOT_TEST_HOLD_RAW;
  const holdIndicatorPipe = process.env.TRADINGBOT_TEST_HOLD_INDICATOR_PIPE === "1";
  let gatePlugin;
  if (heldPath || holdIndicatorPipe) {
    const heldStream = Number(process.env.TRADINGBOT_TEST_HOLD_RAW_STREAM);
    let release, reads = 0, cancelled = 0, holdAt = heldStream || 1;
    async function waitForRelease(options) {
      const signal = options?.signal;
      function abort() { cancelled++; release(); }
      try {
        await new Promise(resolve => {
          release = resolve;
          signal?.addEventListener("abort", abort, { once: true });
          if (signal?.aborted) abort();
        });
        signal?.throwIfAborted();
      } finally {
        signal?.removeEventListener("abort", abort);
      }
    }
    if (holdIndicatorPipe) {
      const listen = net.Server.prototype.listen;
      net.Server.prototype.listen = function (address, ...options) {
        if (typeof address !== "string" || !address.includes("tradingbot-indicator-range-") || ++reads !== holdAt) {
          return listen.call(this, address, ...options);
        }
        void waitForRelease().then(() => listen.call(this, address, ...options));
        return this;
      };
    } else if (heldStream) {
      const createReadStream = streams.createReadStream;
      streams.createReadStream = (file, options) => {
        if (file !== heldPath || ++reads !== holdAt) return createReadStream(file, options);
        return (async function* () {
          await waitForRelease(options);
          yield* createReadStream(file, options);
        })();
      };
    } else {
      const readFile = fs.readFile;
      fs.readFile = async (file, options) => {
        if (file === heldPath && ++reads === holdAt) await waitForRelease(options);
        return readFile(file, options);
      };
    }
    gatePlugin = { name: "test-raw-read-gate", configureServer(server) {
      server.middlewares.use("/__test/raw-read-gate", (req, res) => {
        if (req.method === "POST") release?.();
        if (req.method === "PUT") holdAt = reads + Number(new URL(req.url, "http://localhost").searchParams.get("after") || 1);
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ reads, cancelled }));
      });
    } };
  }
  // Keep the ephemeral test server outside the blocked-port ranges used by browsers and Undici.
  const port = 42000 + Math.floor(Math.random() * 6000);
  const server = await createServer({ configLoader: "native", plugins: [gatePlugin, marketPlugin],
    server: { port, host: "127.0.0.1", ws: false } });
  await server.listen();
  console.log("TEST_PORT:" + server.httpServer.address().port);
  process.stdin.resume();
  process.stdin.once("end", () => server.close());
`;

async function launch(stateRoot, marketFixture = "", holdRaw = "", holdRawStream = 0, workingChart = chart, holdIndicatorPipe = false) {
  const cache = path.join(stateRoot, "cache");
  await fs.mkdir(cache, { recursive: true });
  const calendar = { fetchedAt: Date.now(), latestDay: Date.now(), events: [] };
  await fs.writeFile(path.join(cache, "forex-calendar.json"), JSON.stringify(calendar));
  const child = spawn(process.execPath, ["--input-type=module", "-e", startVite], {
    cwd: workingChart, env: { ...process.env, TRADINGBOT_LOCAL_STATE_ROOT: stateRoot,
      TRADINGBOT_TEST_MARKET: marketFixture, TRADINGBOT_TEST_HOLD_RAW: holdRaw,
      TRADINGBOT_TEST_HOLD_RAW_STREAM: String(holdRawStream), TRADINGBOT_TEST_HOLD_INDICATOR_PIPE: holdIndicatorPipe ? "1" : "0",
      ...(holdRaw && { TRADINGBOT_MAX_ENGINE_CONCURRENCY: "1" }) }, windowsHide: true,
  });
  const closed = once(child, "close");
  const output = createInterface({ input: child.stdout });
  let stderr = "";
  child.stderr.on("data", bytes => { stderr += bytes; });
  async function stop() {
    child.stdin.end();
    const [exitCode] = await closed;
    assert.equal(exitCode, 0, stderr);
  }
  for await (const line of output) {
    if (!line.startsWith("TEST_PORT:")) continue;
    const port = Number(line.slice("TEST_PORT:".length));
    const report = (id, method) => fetch(`http://127.0.0.1:${port}/api/info/${id}`, { method });
    const post = (route, body, signal = AbortSignal.timeout(90_000), headers = {}) => fetch(`http://127.0.0.1:${port}/api${route}`, {
      method: "POST", headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body), signal,
    });
    return { stop, origin: `http://127.0.0.1:${port}`, getReport: id => report(id, "GET"), saveReport: id => report(id, "POST"),
      post: (route, body, signal, headers) => post(`/reactions${route}`, body, signal, headers),
      update: (body, headers) => post("/candle-files/realtime", body, undefined, headers),
      marketGate: (method = "GET") => fetch(`http://127.0.0.1:${port}/__test/market-gate`, { method })
        .then(response => response.json()),
      rawReadGate: (method = "GET", after = 1) => fetch(`http://127.0.0.1:${port}/__test/raw-read-gate?after=${after}`, { method })
        .then(response => response.json()),
      progress: requestId => fetch(`http://127.0.0.1:${port}/api/reactions/progress?requestId=${encodeURIComponent(requestId)}`,
        { signal: AbortSignal.timeout(30_000) }) };
  }
  await stop();
  assert.fail(`Vite did not start. ${stderr}`);
}

async function* progressEvents(response) {
  assert.equal(response.status, 200);
  assert.match(response.headers.get("Content-Type"), /^text\/event-stream/);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      pending += value;
      let end;
      while ((end = pending.indexOf("\n\n")) >= 0) {
        const message = pending.slice(0, end);
        pending = pending.slice(end + 2);
        if (!message.startsWith("data: ")) continue;
        yield JSON.parse(message.slice(6));
      }
    }
  } finally {
    await reader.cancel();
  }
}

async function indicatorProgress(response) {
  const events = [];
  for await (const event of progressEvents(response)) {
    events.push(event);
    if (event.status === "finished" || event.status === "failed") return events;
  }
  assert.fail("Engine progress ended without a terminal event");
}

async function indicator(response) {
  const payload = await response.json();
  assert.equal(response.status, 200, JSON.stringify(payload));
  return withoutTimings(payload);
}

test("a background Chart receives 5S candles and publishes Live during Full verification", {
  skip: process.platform !== "win32" && "Live recovery uses Windows named pipes",
  timeout: 45_000,
}, async t => {
  const executablePath = (await Promise.all(chromiumPath.map(async executable => {
    try { await fs.access(executable); return executable; } catch { return null; }
  }))).find(Boolean);
  if (!executablePath) return t.skip("Chromium or Edge is required for the background Chart test");
  const directory = path.resolve(chart, "state", "tmp");
  await fs.mkdir(directory, { recursive: true });
  const stateRoot = await fs.mkdtemp(path.join(directory, "live-background-test-"));
  const cutoff = Math.floor(Date.now() / 5_000) * 5 - 5;
  const initialCandleCount = 130;
  const rows = Array.from({ length: initialCandleCount + 24 }, (_, index) => {
    const price = 100 + (index * 13 % 41);
    return { time: cutoff + (index + 1 - initialCandleCount) * 5, open: price, high: price + 2, low: price - 2,
      close: price + (index % 2 ? 1 : -1) };
  });
  const store = createRawResourceStore({ rootDir: path.join(stateRoot, "data", "raw") });
  const raw = store.get(store.write({ broker: "TEST", symbol: "BACKGROUND", timeframe: "5S",
    candles: rows.slice(0, initialCandleCount) }).id);
  const marketFixture = path.join(stateRoot, "market.json");
  const secrets = path.join(stateRoot, "secret");
  let server, browser, releaseVerification;
  try {
    await fs.mkdir(secrets);
    await fs.writeFile(path.join(secrets, "faraz-session.dpapi.json"), JSON.stringify({ format: "clear-text",
      "x-access-token": "test-token", farazSession: "test-session", storageState: { cookies: [], origins: [] } }));
    await fs.writeFile(marketFixture, JSON.stringify(rows));
    server = await launch(stateRoot, marketFixture);
    const request = { id: raw.id, chartId: raw.chartId, liveSession: true, tabId: "background-seed-tab",
      direction: "bullish", timeframe: 5, chartTimeframe: 5, from: raw.from, to: raw.to, blueLines: true };
    const seeded = await server.post("", request);
    await indicator(seeded);
    const saved = await fetch(`${server.origin}/api/workspace-preferences`, { method: "PATCH",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        key: `realtime:${raw.chartId}`, value: { enabled: true, intervalMs: 5_000, indicatorCalculation: false },
      }) });
    assert.equal(saved.status, 200);

    browser = await chromium.launch({ executablePath, headless: true });
    const context = await browser.newContext();
    const page = await context.newPage();
    const holdVerification = new Promise(resolve => { releaseVerification = resolve; });
    let verificationBoundary;
    await page.route("**/api/candle-files/realtime", async route => {
      const request = route.request().postDataJSON();
      if (!request.verifyAll || verificationBoundary !== undefined) return route.continue();
      verificationBoundary = request.verificationThrough;
      const response = await route.fetch();
      await holdVerification;
      return route.fulfill({ response });
    });
    const observations = [];
    page.on("pageerror", error => observations.push(error.message));
    await page.addInitScript(() => {
      const localTimer = window.setTimeout.bind(window);
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      window.setTimeout = (run, delay, ...args) => localTimer(run,
        new Error().stack.includes("/src/features/realtime-chart.js") ? Math.max(delay, 60_000) : delay, ...args);
    });
    const pollCursors = [];
    page.on("response", response => {
      const route = new URL(response.url()).pathname;
      if (route === "/api/candle-files/clock") observations.push(`clock HTTP ${response.status()}`);
      if (route !== "/api/candle-files/realtime") return;
      const { phase, lastCandleTime } = response.request().postDataJSON();
      observations.push(`${phase} HTTP ${response.status()}`);
      if (phase === "latest" && response.ok()) pollCursors.push(lastCandleTime);
    });
    await page.goto(`${server.origin}/chart?chartId=${raw.chartId}&tf=5`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('#indicatorStatusFooter[data-state="active"]', { timeout: 10_000 });
    assert.equal(await page.locator("#liveCalculationStatusFooter").getAttribute("data-state"), "inactive");
    await page.locator("#indicatorBtn").click();
    await page.locator('[data-direction="bullish"]').click();
    const [applied] = await Promise.all([
      page.waitForResponse(response => new URL(response.url()).pathname === "/api/reactions"),
      page.locator("#applyIndicator").click(),
    ]);
    assert.equal(applied.status(), 200);
    await page.locator("#indicatorLoading").waitFor({ state: "hidden" });
    await page.locator("#indicatorBtn").click();
    await page.locator('[data-indicator-tab="info"]').click();
    const activity = await page.locator(".indicator-activity li > span").allTextContents();
    assert.ok(activity.some(message => message.startsWith("Calculation started")));
    await page.locator("#cancelIndicator").click();
    const reportId = applied.headers()["x-qg-calculation-id"];
    await context.addInitScript(() => {
      if (!location.pathname.startsWith("/info/")) return;
      // Force this report to rely on publications from its originating window.
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      Object.defineProperty(window, "BroadcastChannel", { configurable: true, value: undefined });
    });
    const [foreground] = await Promise.all([page.waitForEvent("popup"), page.locator("#reportBtn").click()]);
    await foreground.setViewportSize({ width: 1000, height: 390 });
    await foreground.getByRole("heading", { name: "Calculation logs and timing" }).waitFor();
    const reported = await foreground.locator("#execution-full li > span").allTextContents();
    assert.equal(reported.length, activity.length);
    reported.forEach((message, index) => assert.ok(activity[index].startsWith(message), activity[index]));
    await foreground.mouse.move(600, 350);
    await foreground.mouse.wheel(0, 120);
    await foreground.waitForFunction(() => window.scrollY > 0);
    await foreground.evaluate(() => {
      window.originalReportHeader = document.querySelector(".report-heading");
      window.originalExecutionLog = document.querySelector("#execution-full");
      window.originalReportScroll = window.scrollY;
      document.querySelector("#record-search").value = "Reaction";
    });
    assert.equal(await foreground.getByRole("heading", { name: /Live review report|record collections/i }).count(), 0);
    await page.bringToFront();
    await page.locator("#realtimeChartBtn").click();
    const liveSwitch = page.getByRole("switch", { name: "Live calculation" });
    await page.getByRole("heading", { name: "Live calculation", exact: true }).click();
    assert.equal(await liveSwitch.isChecked(), false);
    await liveSwitch.click();
    await page.waitForSelector('#liveCalculationStatusFooter[data-state="active"]', { timeout: 5_000 });
    await foreground.bringToFront();
    const deadline = Date.now() + 16_000;
    while (new Set(pollCursors.filter(cursor => cursor > cutoff)).size < 2) {
      assert.ok(Date.now() < deadline, `Expected two successful 5S polls despite throttled browser timers: ${observations.join(", ")}`);
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    const [first, second] = [...new Set(pollCursors.filter(cursor => cursor > cutoff))];
    assert.equal(second - first, 5);
    assert.equal(verificationBoundary, cutoff);
    // Use the server's inventory so the check observes a completed RAW commit.
    const readLatestRaw = async () => {
      const response = await fetch(`${server.origin}/api/symbols`);
      assert.equal(response.status, 200);
      const latest = (await response.json()).find(file => file.chartId === raw.chartId);
      assert.ok(latest && latest.to >= second, "The latest RAW must contain the cursor used by the poll");
      return latest;
    };
    let latest = await readLatestRaw();
    const rawDeadline = Date.now() + 5_000;
    for (;;) {
      const response = await fetch(`${server.origin}/api/candles?${new URLSearchParams({ id: latest.id })}`);
      if (response.ok) {
        assert.deepEqual((await response.json()).find(row => row.time === second), rows.find(row => row.time === second));
        break;
      }
      const error = await response.text();
      const next = await readLatestRaw();
      assert.ok(next.id !== latest.id && Date.now() < rawDeadline,
        `Expected committed RAW, received HTTP ${response.status}: ${error}`);
      latest = next;
    }
    const cacheQuery = new URLSearchParams({ chartId: raw.chartId, chartTimeframe: 5,
      tabId: "background-proof-tab", cacheId: applied.headers()["x-qg-cache-id"] });
    const readCache = async () => (await fetch(`${server.origin}/api/reactions/cached?${cacheQuery}`)).json();
    const publicationDeadline = Date.now() + 10_000;
    for (let cache = await readCache(); (cache.snapshot?.calculation.to ?? 0) < first; cache = await readCache()) {
      assert.ok(Date.now() < publicationDeadline, `Expected a background indicator publication: ${observations.join(", ")}`);
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.equal(await page.locator("#liveCalculationStatusFooter").getAttribute("data-state"), "active");
    await foreground.waitForFunction(initial => [...document.querySelectorAll("[data-live-revision]")]
      .some(run => run.dataset.liveRevision.startsWith("live/") && run.dataset.liveRevision !== initial), reportId);
    assert.equal(await foreground.locator("#execution-full ol").getAttribute("data-execution-id"), reportId);
    const newest = foreground.locator("[data-live-revision]").first();
    assert.equal(await newest.locator("span").textContent(), "Live calculation completed");
    const elapsed = await newest.getByTitle("Total elapsed time").textContent();
    assert.match(elapsed, /^\d+\.\d+ (ms|s)$/);
    const revisions = await foreground.locator("[data-live-revision]").evaluateAll(rows => rows.map(row => row.dataset.liveRevision));
    assert.equal(new Set(revisions).size, revisions.length);
    const latestRevision = revisions[0];
    const reportIds = () => foreground.locator(".event").evaluateAll(rows => rows.map(row => row.dataset.id).sort());
    const liveRecords = await reportIds();
    const latestReport = await (await server.getReport(latestRevision)).json();
    assert.deepEqual(revisions, latestReport.snapshot.reportTiming.live.map(run => run.id).reverse());
    assert.deepEqual(liveRecords, reviewRecords(latestReport.payload).map(row => row.id).sort());
    assert.equal(await foreground.locator("#record-search").inputValue(), "Reaction");
    assert.ok(await foreground.evaluate(() => window.originalReportHeader === document.querySelector(".report-heading") &&
      window.originalExecutionLog === document.querySelector("#execution-full")));
    assert.ok(await foreground.evaluate(() => window.scrollY > 0 &&
      Math.abs(window.originalReportScroll - window.scrollY) <= 1));
    const log = foreground.getByRole("region", { name: "Activity, warnings & errors" });
    await log.scrollIntoViewIfNeeded();
    assert.ok(await log.evaluate(panel => panel.scrollHeight > panel.clientHeight));
    await log.hover();
    await foreground.mouse.wheel(0, 100);
    await foreground.waitForFunction(() => document.getElementById("execution-scroll").scrollTop > 0);
    const verification = page.waitForResponse(response => response.url().endsWith("/api/candle-files/realtime")
      && response.request().postDataJSON().verifyAll);
    releaseVerification();
    assert.equal((await verification).status(), 200);

    await page.bringToFront();
    await page.keyboard.press("Escape");
    await page.locator("#realtimeChartBtn").click();
    await liveSwitch.uncheck();
    await page.keyboard.press("Escape");
    await page.locator("#indicatorBtn").click();
    await page.locator('[data-indicator-tab="inputs"]').click();
    await page.locator('[data-direction="bearish"]').click();
    const [reapplied] = await Promise.all([
      page.waitForResponse(response => new URL(response.url()).pathname === "/api/reactions"),
      page.locator("#applyIndicator").click(),
    ]);
    assert.equal(reapplied.status(), 200);
    assert.notEqual(reapplied.headers()["x-qg-cache-id"], applied.headers()["x-qg-cache-id"]);
    const newId = reapplied.headers()["x-qg-calculation-id"];
    await foreground.waitForFunction(id => document.querySelector("#execution-full ol")?.dataset.executionId === id, newId);
    await foreground.waitForURL(address => address.pathname === `/info/${newId}`);
    const newPayload = await reapplied.json();
    const actualRecords = await reportIds();
    assert.match(await foreground.locator(".calculation-meta").innerText(), /Direction\s+Bearish/i);
    assert.deepEqual(actualRecords, reviewRecords(newPayload).map(row => row.id).sort());
    assert.equal(await foreground.locator("#record-search").inputValue(), "Reaction");
    assert.ok(await foreground.evaluate(() => window.originalReportHeader === document.querySelector(".report-heading")));

    await page.locator("#realtimeChartBtn").click();
    await liveSwitch.check();
    await foreground.bringToFront();
    await foreground.waitForFunction(cacheId => [...document.querySelectorAll("[data-live-revision]")]
      .some(row => row.dataset.liveRevision.includes(`/${cacheId}/`)), reapplied.headers()["x-qg-cache-id"], { timeout: 10_000 });
  } finally {
    releaseVerification?.();
    if (browser) await browser.close();
    if (server) await server.stop();
    assert.equal(path.dirname(stateRoot), directory);
    await fs.rm(stateRoot, { recursive: true, force: true });
  }
});

function withoutTimings(payload) {
  const { timings, ...output } = payload;
  return output;
}

test("Undo and Redo load the exact prior indicator ranges from saved cache", {
  skip: process.platform !== "win32" && "Indicator Apply uses Windows named pipes",
  timeout: 35_000,
}, async t => {
  const executablePath = (await Promise.all(chromiumPath.map(async executable =>
    (await fs.stat(executable).catch(() => null))?.isFile() ? executable : null))).find(Boolean);
  if (!executablePath) return t.skip("Chromium is required");
  const directory = path.resolve(chart, "state", "tmp");
  await fs.mkdir(directory, { recursive: true });
  const stateRoot = await fs.mkdtemp(path.join(directory, "calculation-history-"));
  let server, browser;
  t.after(async () => {
    await browser?.close();
    await server?.stop();
    assert.equal(path.dirname(stateRoot), directory);
    await fs.rm(stateRoot, { recursive: true, force: true });
  });
  const candles = Array.from({ length: 242 }, (_, i) => {
    const close = 100 + i * 13 % 41;
    return { time: 1_798_000_020 + i * 5, open: close, close, high: close + 2, low: close - 2 };
  });
  const store = createRawResourceStore({ rootDir: path.join(stateRoot, "data", "raw") });
  const raw = store.write({ broker: "TEST", symbol: "UNDO", timeframe: "5S", candles });
  server = await launch(stateRoot);
  browser = await chromium.launch({ executablePath });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.route(/^https:\/\//, route => route.fulfill({ contentType: "text/css", body: "" }));
  const applied = [], restored = [];
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.pathname === "/api/reactions" && request.method() === "POST") applied.push(request.postDataJSON());
    if (url.pathname === "/api/reactions/cached" && url.searchParams.has("cacheId")) restored.push(url.searchParams.get("cacheId"));
  });
  await page.goto(`${server.origin}/?chartId=${raw.chartId}&tf=30`);
  await page.locator("#rangeToHandle:visible").waitFor();
  await page.locator("#indicatorBtn").click();
  await page.locator('.master-switch[title="Enable indicator"]').click();
  await page.locator('[data-direction="bullish"]').click();
  await page.locator("#closeIndicator").click();
  const apply = async () => {
    const promise = page.waitForResponse(response => new URL(response.url()).pathname === "/api/reactions" && response.request().method() === "POST");
    await page.locator("#applyIndicatorRangeBtn").click();
    const response = await promise;
    assert.equal(response.status(), 200, await response.text());
    await page.locator("#indicatorLoading").waitFor({ state: "hidden" });
    return [response.headers()["x-qg-cache-id"], await page.locator("#indicatorTo").inputValue()];
  };
  await page.locator("#rangeToHandle").press("ArrowLeft");
  const [first, firstTo] = await apply();
  await page.locator("#rangeToHandle").press("ArrowLeft");
  const [second, secondTo] = await apply();
  assert.ok(first && second && first !== second && firstTo !== secondTo);
  for (const [action, cacheId, date] of [["undo", first, firstTo], ["redo", second, secondTo]]) {
    const fetched = page.waitForResponse(response => new URL(response.url()).searchParams.get("cacheId") === cacheId);
    await page.locator(`#${action}Btn`).click();
    assert.equal((await fetched).status(), 200);
    await page.waitForFunction(value => document.querySelector("#indicatorTo").value === value, date);
  }
  assert.equal(applied.length, 2);
  assert.deepEqual(restored, [first, second]);
});

test("Apply and Live recover when Engine source changes before publication", {
  skip: process.platform !== "win32" && "Live recovery uses Windows named pipes",
  timeout: 45_000,
}, async t => {
  const temporary = path.join(chart, "state", "tmp");
  await fs.mkdir(temporary, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(temporary, "source-revision-test-"));
  const copiedChart = path.join(workspace, "apps", "chart");
  const stateRoot = path.join(copiedChart, "state");
  let server;
  t.after(async () => {
    if (server) await server.stop();
    assert.equal(path.dirname(workspace), temporary);
    await fs.rm(workspace, { recursive: true, force: true });
  });
  await fs.mkdir(copiedChart, { recursive: true });
  await Promise.all([
    ...["package.json", "vite.config.js"].map(name => fs.copyFile(path.join(chart, name), path.join(copiedChart, name))),
    ...["server", "src"].map(name => fs.cp(path.join(chart, name), path.join(copiedChart, name), { recursive: true })),
    fs.symlink(path.resolve(chart, "node_modules"), path.join(copiedChart, "node_modules"), "junction"),
    fs.cp(path.resolve(chart, "../../engine"), path.join(workspace, "engine"), {
      recursive: true, filter: source => !path.relative(path.resolve(chart, "../../engine"), source)
        || ["pipeline", "bridge"].includes(path.basename(source)) || source.endsWith(".py"),
    }),
  ]);
  const engineSource = path.join(workspace, "engine", "pipeline", "position_rules.py");
  const from = 1_795_000_020;
  const to = from + 1200;
  const candles = Array.from({ length: 241 }, (_, index) => {
    const price = 100 + index * 13 % 41;
    return { time: from + index * 5, open: price, high: price + 2, low: price - 2, close: price + 1 };
  });
  const store = createRawResourceStore({ rootDir: path.join(stateRoot, "data", "raw") });
  const raw = store.write({ broker: "TEST", symbol: "SOURCE", timeframe: "5S", candles });
  server = await launch(stateRoot, "", raw.dataPath, 1, copiedChart);
  const fingerprint = async () => (await (await fetch(`${server.origin}/api/reactions/source`)).json()).sourceFingerprint;
  const readCount = async () => (await server.rawReadGate()).reads;

  async function changeWhileVerifying(pending, reads, holdNextRead = 0) {
    pending.catch(() => {});
    try {
      const deadline = Date.now() + 10_000;
      while ((await readCount()) < reads) {
        assert.ok(Date.now() < deadline, "Calculation did not reach its final RAW verification");
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      const previous = await fingerprint();
      await fs.appendFile(engineSource, "\n# A new Engine source revision\n");
      const current = await fingerprint();
      assert.notEqual(current, previous);
      if (holdNextRead) await server.rawReadGate("PUT", holdNextRead);
      return current;
    } finally {
      await server.rawReadGate("POST");
    }
  }

  for (const direction of ["bullish", "bearish"]) {
    // A complete Apply captures its RAW bytes and streams the final identity check.
    const heldRead = (await server.rawReadGate("PUT")).reads + 1;
    const request = { id: raw.id, chartId: raw.chartId, tabId: `${direction}-source-tab`,
      timeframe: 30, chartTimeframe: 30, from, to, direction, blueLines: true, liveSession: true };
    const apply = server.post("", request);
    const appliedRevision = await changeWhileVerifying(apply, heldRead);
    const applied = await apply;
    const appliedOutput = await indicator(applied);
    assert.equal(applied.headers.get("X-QG-Source-Fingerprint"), appliedRevision);
    const sessionId = applied.headers.get("X-QG-Live-Session");
    assert.ok(sessionId);
    const proof = JSON.parse(applied.headers.get("X-QG-Live-Proof"));

    const finalRead = (await readCount()) + 1;
    await server.rawReadGate("PUT");
    const continuation = server.post("/continue", { id: raw.id, chartId: raw.chartId, tabId: request.tabId, sessionId, proof });
    const changeDuringRecovery = direction === "bearish";
    let liveRevision = await changeWhileVerifying(continuation, finalRead, changeDuringRecovery ? 1 : 0);
    if (changeDuringRecovery) liveRevision = await changeWhileVerifying(continuation, finalRead + 1);
    const continued = await continuation;
    const output = await indicator(continued);
    assert.equal(continued.headers.get("X-QG-Source-Fingerprint"), liveRevision);
    assert.ok(continued.headers.get("X-QG-Live-Session"));
    assert.notEqual(continued.headers.get("X-QG-Live-Session"), sessionId);
    const updatedProof = JSON.parse(continued.headers.get("X-QG-Live-Proof"));
    assert.equal(updatedProof.cacheId, proof.cacheId);
    assert.notEqual(updatedProof.workerFingerprint, proof.workerFingerprint);
    assert.equal(updatedProof.resultDigest, proof.resultDigest);
    assert.equal(JSON.stringify(output), JSON.stringify(appliedOutput));
    assert.equal(JSON.stringify(output), JSON.stringify(await indicator(await server.post("", { ...request, liveSession: false }))));
  }

  const cache = path.join(stateRoot, "cache", "indicator-calculations");
  const records = (await fs.readdir(cache, { recursive: true })).sort();
  const heldRead = (await server.rawReadGate("PUT")).reads + 1;
  const unstableApply = server.post("", { id: raw.id, chartId: raw.chartId, timeframe: 30, chartTimeframe: 30,
    direction: "bullish", from, to, blueLines: true });
  await changeWhileVerifying(unstableApply, heldRead, 1);
  await changeWhileVerifying(unstableApply, heldRead + 1);
  const conflict = await unstableApply;
  assert.equal(conflict.status, 409);
  assert.equal((await conflict.json()).code, "ENGINE_CHANGED");
  assert.deepEqual((await fs.readdir(cache, { recursive: true })).sort(), records);
});

test("disconnecting calculation tabs releases abandoned work and retains identical surviving requests", {
  skip: process.platform !== "win32" && "Selected-range Engine input uses Windows named pipes",
  timeout: 30_000,
}, async t => {
  const directory = path.resolve(chart, "state", "tmp");
  await fs.mkdir(directory, { recursive: true });
  const stateRoot = await fs.mkdtemp(path.join(directory, "live-disconnect-test-"));
  t.after(async () => {
    assert.equal(path.dirname(stateRoot), directory);
    await fs.rm(stateRoot, { recursive: true, force: true });
  });
  const start = 1_795_000_020;
  const rows = Array.from({ length: 650 }, (_, index) => {
    const close = 100 + index % 7;
    return { time: start + index * 5, open: close, high: close + 1, low: close - 1, close };
  });
  const store = createRawResourceStore({ rootDir: path.join(stateRoot, "data", "raw") });
  const raw = store.write({ broker: "TEST", symbol: "DISCONNECT", timeframe: "5S", candles: rows });
  const server = await launch(stateRoot, "", raw.dataPath);
  const request = { direction: "bullish", timeframe: 30, chartTimeframe: 30, blueLines: true, from: start,
    to: Math.floor(rows.at(-1).time / 30) * 30 };
  const clients = [];
  async function waitForRawRead(reads, cancelled) {
    for (let attempt = 0; attempt < 100; attempt++) {
      const status = await server.rawReadGate();
      if (status.reads === reads && status.cancelled === cancelled) return;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.fail(`Expected ${reads} admitted RAW reads and ${cancelled} cancellations`);
  }
  async function startRecovery(tabId, expectedEvents, requestId = `request-${tabId}`) {
    const client = new AbortController();
    const stream = expectedEvents ? progressEvents(await server.progress(requestId)) : null;
    const pending = server.post("/continue", { id: raw.id, chartId: raw.chartId, tabId,
      proof: { chartId: raw.chartId, tabId, request, to: request.to }, requestId }, client.signal);
    pending.catch(() => {});
    clients.push({ client, stream, pending });
    for (const expected of expectedEvents || []) assert.equal((await stream.next()).value?.label, expected);
    return { client, stream, pending };
  }
  async function cancelledProgress(stream) {
    assert.deepEqual(await stream.next(), { done: false, value: { status: "failed", label: "Calculation cancelled" } });
    assert.equal((await stream.next()).done, true);
  }
  async function disconnect({ client, stream, pending }) {
    client.abort();
    await assert.rejects(pending, { name: "AbortError" });
    if (stream) await cancelledProgress(stream);
  }
  try {
    const validating = "Validate RAW checkpoint";
    const first = await startRecovery("tab-first", [validating, "Recover live Engine checkpoint"]);
    assert.deepEqual(await server.rawReadGate(), { reads: 1, cancelled: 0 });
    const queued = await startRecovery("tab-abandoned", [validating]);
    const survivor = await startRecovery("tab-survivor");
    await disconnect(queued);
    assert.deepEqual(await server.rawReadGate(), { reads: 1, cancelled: 0 });
    await disconnect(first);
    const response = await survivor.pending;
    await indicator(response);
    assert.match(response.headers.get("X-QG-Live-Session"), /^[a-f0-9]{32}$/);
    assert.deepEqual(await server.rawReadGate(), { reads: 2, cancelled: 1 });

    await server.rawReadGate("PUT");
    const recoveryEvents = [validating, "Recover live Engine checkpoint"];
    const original = await startRecovery("tab-retry", recoveryEvents);
    const duplicate = await startRecovery("tab-retry", recoveryEvents, "request-tab-retry-duplicate");
    await disconnect(original);
    assert.deepEqual(await server.rawReadGate("POST"), { reads: 3, cancelled: 1 });
    const continued = await duplicate.pending;
    await indicator(continued);
    assert.match(continued.headers.get("X-QG-Live-Session"), /^[a-f0-9]{32}$/);
    let finished = false;
    for await (const event of duplicate.stream) {
      assert.notEqual(event.status, "failed");
      if (event.status === "finished") {
        finished = true;
        break;
      }
    }
    assert.equal(finished, true);
    assert.deepEqual(await server.rawReadGate(), { reads: 3, cancelled: 1 });

    await server.rawReadGate("PUT");
    const applyId = "request-abandoned-apply";
    const controller = new AbortController();
    const pending = server.post("", { ...request, to: request.to - 30, id: raw.id,
      chartId: raw.chartId, requestId: applyId }, controller.signal);
    pending.catch(() => {});
    clients.push({ client: controller, pending });
    await waitForRawRead(4, 1);
    await disconnect({ client: controller, pending });
    await waitForRawRead(4, 2);
    const late = progressEvents(await server.progress(applyId));
    try {
      assert.deepEqual((await late.next()).value, { status: "started", label: "Verify RAW input" });
      await cancelledProgress(late);
    }
    finally { await late.return(); }
    assert.equal((await server.progress(applyId)).status, 204);
    assert.deepEqual(await server.rawReadGate(), { reads: 4, cancelled: 2 });

    await server.rawReadGate("PUT");
    const checkpoint = { id: raw.id, chartId: raw.chartId, tabId: "tab-survivor",
      sessionId: response.headers.get("X-QG-Live-Session"), proof: JSON.parse(response.headers.get("X-QG-Live-Proof")) };
    const snapshotRequestId = "request-superseded-during-raw-read";
    const competing = server.post("/continue", { ...checkpoint, requestId: snapshotRequestId });
    competing.catch(() => {});
    await waitForRawRead(5, 2);
    const current = store.get(raw.id);
    const repaired = await store.appendLatest(current, [], 5, store.version(raw.id), new AbortController().signal,
      { corrections: [{ ...rows[6], close: rows[6].high }] });
    assert.notEqual(repaired.metadata.dataSha256, current.metadata.dataSha256);
    await server.rawReadGate("POST");
    const stale = await competing;
    assert.equal(stale.status, 409);
    assert.equal((await stale.json()).code, "RAW_SNAPSHOT_SUPERSEDED");
    assert.equal(stale.headers.get("X-QG-Calculation-Id"), null);
    const journal = await (await fetch(`${server.origin}/api/error-journal`)).json();
    assert.ok(!journal.entries.some(entry => entry.requestId === snapshotRequestId));
    const updated = await indicator(await server.post("/continue", { ...checkpoint, rawSha256: repaired.metadata.dataSha256 }));
    assert.deepEqual(updated, await indicator(await server.post("", { ...request, id: repaired.id, chartId: repaired.chartId })));
  } finally {
    for (const { client, stream } of clients) {
      client.abort();
      await stream?.return();
    }
    try { await server.rawReadGate("POST"); }
    finally { await server.stop(); }
  }
});

test("parallel results from one chart persist independently and continue under the selected cache ID", {
  skip: process.platform !== "win32" && "Selected-range Engine input uses Windows named pipes",
  timeout: 90_000,
}, async t => {
  const directory = path.resolve(chart, "state", "tmp");
  await fs.mkdir(directory, { recursive: true });
  const stateRoot = await fs.mkdtemp(path.join(directory, "parallel-cache-test-"));
  const store = createRawResourceStore({ rootDir: path.join(stateRoot, "data", "raw") });
  let server;
  t.after(async () => {
    if (server) await server.stop();
    assert.equal(path.dirname(stateRoot), directory);
    await fs.rm(stateRoot, { recursive: true, force: true });
  });
  const from = 1_795_000_020;
  const candles = Array.from({ length: 270 }, (_, index) => {
    const close = 100 + index * 13 % 41;
    return { time: from + index * 5, open: close, high: close + 1, low: close - 1, close };
  });
  let raw = store.get(store.write({ broker: "TEST", symbol: "PARALLEL", timeframe: "5S", candles: candles.slice(0, 240) }).id);
  const other = store.write({ broker: "OTHER", symbol: "OIL", timeframe: "5S", candles: candles.slice(0, 240) });
  store.write({ broker: "NEWBROKER", symbol: "EXAMPLE", timeframe: "5S", candles: candles.slice(0, 10) });
  const request = { id: raw.id, chartId: raw.chartId, timeframe: 30, chartTimeframe: 30, from,
    to: Math.floor(raw.to / 30) * 30, direction: "bullish", blueLines: true, liveSession: true };
  server = await launch(stateRoot);
  const responses = await Promise.all([
    server.post("", { ...request, tabId: "parallel-full" }),
    server.post("", { ...request, to: from + 540, tabId: "parallel-range" }),
    server.post("", { ...request, from: from + 30, to: from + 600, direction: "bearish", tabId: "parallel-bearish" }),
  ]);
  const ids = responses.map(response => response.headers.get("X-QG-Cache-Id"));
  const original = await Promise.all(responses.map(indicator));
  assert.equal(new Set(ids).size, 3);
  const otherResponse = await server.post("", { ...request, id: other.id, chartId: other.chartId, tabId: "other-tab" });
  await indicator(otherResponse);
  const otherId = otherResponse.headers.get("X-QG-Cache-Id");
  await server.stop();
  server = await launch(stateRoot);
  const list = async (chartId = "") => {
    const response = await fetch(`${server.origin}/api/reactions/caches?chartId=${chartId}`);
    assert.equal(response.status, 200);
    return (await response.json()).entries;
  };
  const cached = cacheId => fetch(`${server.origin}/api/reactions/cached?${new URLSearchParams({
    id: raw.id, chartId: raw.chartId, chartTimeframe: 30, tabId: "reopened-tab", ...(cacheId && { cacheId }),
  })}`);
  assert.deepEqual(new Set((await list()).map(entry => entry.cacheId)), new Set([...ids, otherId]));
  const initialEntries = await list(raw.chartId);
  assert.equal(initialEntries.length, 3);
  assert.deepEqual(new Set(initialEntries.map(entry => entry.name)), new Set([`${raw.broker}:${raw.symbol} ${raw.chartId.slice(0, 8).toUpperCase()}`]));
  assert.equal((await list()).find(entry => entry.cacheId === otherId).name, `${other.broker}:${other.symbol} ${other.chartId.slice(0, 8).toUpperCase()}`);
  async function rename(cacheId, name) {
    const response = await fetch(`${server.origin}/api/reactions/caches`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cacheId, name }),
    });
    assert.equal(response.status, 200);
    return (await response.json()).name;
  }
  assert.equal(await rename(ids[0], "تحلیل طلا"), "تحلیل طلا");
  assert.equal(await rename(ids[1], "تحلیل طلا"), "تحلیل طلا (2)");
  assert.equal(await rename(otherId, "تحلیل طلا"), "تحلیل طلا");
  await server.stop();
  server = await launch(stateRoot);
  assert.equal((await list(raw.chartId)).find(entry => entry.cacheId === ids[0]).name, "تحلیل طلا");
  assert.equal((await (await cached()).json()).snapshot.calculation.cacheId, initialEntries[0].cacheId);
  const restored = await Promise.all(ids.map(async (id, index) => {
    const response = await cached(id);
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.deepEqual(withoutTimings(result.payload), original[index]);
    return result;
  }));
  const jsonRequest = (route, method, body) => fetch(`${server.origin}/api/${route}`, {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  assert.equal((await jsonRequest("workspace-preferences", "PATCH", {
    key: `realtime:${other.chartId}`, value: { enabled: false, indicatorCalculation: false, intervalMs: 30_000 },
  })).status, 200);
  assert.equal((await jsonRequest("drawings", "PUT", { id: other.id, chartId: other.chartId,
    drawings: [{ id: "saved-cache-drawing", type: "trendline", a: { time: from, price: 100 }, b: { time: from + 30, price: 112 } }],
  })).status, 200);
  const executablePath = "C:/Program Files/Google/Chrome/Application/chrome.exe";
  if ((await fs.stat(executablePath).catch(() => null))?.isFile()) {
    const browser = await chromium.launch({ executablePath });
    try {
      const context = await browser.newContext({ viewport: { width: 1280, height: 780 } });
      await context.route(/^https:\/\//, route => route.fulfill({ body: "", contentType: "text/css" }));
      const page = await context.newPage();
      page.setDefaultTimeout(8_000);
      const pageErrors = [];
      const cacheRequests = [];
      page.on("request", request => { if (request.url().includes("/api/reactions/caches")) cacheRequests.push(request.url()); });
      page.on("pageerror", error => pageErrors.push(error.message));
      const initial = `${server.origin}/?chartId=${raw.chartId}&tf=30`;
      await page.goto(initial, { waitUntil: "commit" });
      const dialog = page.locator("#indicatorCacheManager");
      const details = page.locator("#indicatorCacheDetail");
      await page.locator('#indicatorStatusFooter[data-state="active"]').waitFor();
      await page.getByRole("button", { name: "Project cache", exact: true }).click();
      const rows = dialog.locator("[data-cache-entry]");
      await rows.nth(3).waitFor();
      assert.equal(await rows.count(), 4);
      assert.equal(await dialog.getByRole("dialog", { name: "Project cache" }).count(), 1);
      assert.deepEqual((await dialog.getByRole("columnheader").allTextContents()).slice(1, -1),
        ["Cache name", "Chart ID", "Analysis", "From", "To", "Saved", "Size"]);
      const currentRow = dialog.locator('[data-cache-entry][aria-current="true"]');
      assert.equal(await currentRow.locator(".indicator-cache-identity-line").getByText("Loaded", { exact: true }).count(), 1);
      if (process.env.TRADINGBOT_CACHE_SCREENSHOT) {
        await page.locator(".indicator-cache-dialog").screenshot({ path: process.env.TRADINGBOT_CACHE_SCREENSHOT });
      }
      const brokerHeadings = await dialog.locator(".indicator-cache-broker bdi").allTextContents();
      assert.ok(["FOREXCOM", "FXCM", "NEWBROKER", "OTHER", "TEST"].every(broker => brokerHeadings.includes(broker)));
      const editedRow = rows.filter({ has: page.locator(`[data-cache-load="${ids[2]}"]`) });
      assert.equal(await editedRow.locator(".indicator-cache-chart-id").getAttribute("title"), raw.chartId);
      assert.equal(await editedRow.locator(".indicator-cache-chart-id span").last().textContent(), raw.chartId.slice(0, 8).toUpperCase());
      const renameButton = editedRow.locator(".indicator-cache-name");
      // A short viewport forces the focused tooltip to fit in the space above or below the button.
      await page.setViewportSize({ width: 1280, height: 600 });
      await renameButton.scrollIntoViewIfNeeded();
      const buttonBounds = await renameButton.boundingBox();
      await page.mouse.move(buttonBounds.x + buttonBounds.width / 2, buttonBounds.y + buttonBounds.height / 2);
      await page.mouse.down();
      await details.waitFor();
      const tooltipBounds = await details.boundingBox();
      assert.ok(tooltipBounds.y >= buttonBounds.y + buttonBounds.height ||
        tooltipBounds.y + tooltipBounds.height <= buttonBounds.y, "Focused details leave the rename button clickable.");
      await page.mouse.up();
      const nameInput = editedRow.getByRole("textbox", { name: "Cache name" });
      await nameInput.waitFor();
      await page.setViewportSize({ width: 1280, height: 780 });
      await nameInput.fill("تحلیل طلا").catch(async error => {
        const focus = await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 180));
        const markup = await editedRow.locator(".indicator-cache-identity-line").innerHTML();
        throw new Error(JSON.stringify({ focus, markup, pageErrors }), { cause: error });
      });
      await page.waitForFunction(() => document.activeElement.value === "تحلیل طلا (3)");
      assert.equal(await nameInput.getAttribute("dir"), "auto");
      assert.equal((await list(raw.chartId)).find(entry => entry.cacheId === ids[2]).name, "تحلیل طلا (3)");
      const bearishEntry = initialEntries.find(entry => entry.cacheId === ids[2]);
      assert.equal(bearishEntry.from, from + 30);
      assert.equal(bearishEntry.to, from + 600);
      for (const [field, instant] of [["from", new Date(bearishEntry.from * 1000)], ["to", new Date(bearishEntry.to * 1000)]]) {
        const timestamp = editedRow.locator(`.indicator-cache-${field} time`);
        assert.equal(await timestamp.getAttribute("datetime"), instant.toISOString());
        const formatted = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tehran",
          dateStyle: "short", timeStyle: "medium" }).format(instant).replaceAll("-", "/");
        assert.equal(await timestamp.textContent(), formatted);
      }
      assert.equal(await editedRow.locator(".indicator-cache-saved time").getAttribute("datetime"),
        new Date(bearishEntry.calculatedAt).toISOString());
      assert.equal(await editedRow.locator(".indicator-cache-timeframe").textContent(), "30s");
      assert.equal(await editedRow.locator(".indicator-cache-direction").textContent(), "Bearish");
      const analysis = editedRow.locator(".indicator-cache-metrics");
      assert.deepEqual(await analysis.locator("span").allTextContents(), ["Bearish", "30s"]);
      assert.equal(await analysis.locator(".indicator-cache-direction").evaluate(tag => getComputedStyle(tag).fontSize), "11px");
      assert.equal(await editedRow.locator(".indicator-cache-size").getAttribute("title"),
        `${bearishEntry.bytes.toLocaleString("en")} bytes`);
      assert.equal(await dialog.locator(".indicator-cache-confirm").isVisible(), false);
      const scopeButton = dialog.getByRole("tab", { name: "Current chart", exact: true });
      await scopeButton.click();
      await dialog.getByText("3 caches", { exact: true }).waitFor().catch(async error => {
        throw new Error(`${error.message}\nChart: ${page.url()}\nScope: ${await scopeButton.getAttribute("aria-selected")}\nRequests: ${cacheRequests.join(", ")}\n${pageErrors.join("\n")}`);
      });
      assert.equal(await rows.count(), 3);
      assert.equal(await dialog.locator(".indicator-cache-broker").count(), 0);
      assert.equal(await editedRow.locator(".indicator-cache-name bdi").textContent(), "تحلیل طلا (3)");
      await dialog.getByRole("tab", { name: "All charts", exact: true }).click();
      await dialog.getByRole("tab", { name: "All charts", exact: true }).press("End");
      assert.equal(await dialog.getByRole("tab", { name: "App cache", exact: true }).getAttribute("aria-selected"), "true");
      assert.equal(await dialog.locator("[data-app-cache-layer]:checked").count(), 0);
      const appBounds = await dialog.locator("#cacheClearModal").evaluate(panel => [panel.clientWidth, panel.scrollWidth]);
      assert.ok(appBounds[0] >= appBounds[1]);
      await dialog.getByRole("tab", { name: "All charts", exact: true }).click();
      const target = dialog.locator(`tr:has([data-cache-load="${otherId}"])`);
      await target.locator(".indicator-cache-name").hover();
      await details.waitFor();
      await details.getByText("1", { exact: true }).waitFor();
      assert.match(await details.innerText(), /Real-time Chart\s+Off/);
      const dated = await details.locator("dt").filter({ hasText: /^(From|To|Saved)$/ }).evaluateAll(terms =>
        terms.map(term => term.nextElementSibling.querySelector("time").dateTime));
      assert.deepEqual(dated, await target.locator("time").evaluateAll(times => times.map(time => time.dateTime)));
      assert.doesNotMatch(await dialog.innerText(), /Tehran/);
      assert.equal(await details.locator("canvas").count(), 0);
      assert.equal(await details.locator("header svg").count(), 1);
      const [popover, anchor] = await Promise.all([details.boundingBox(), target.locator(".indicator-cache-name").boundingBox()]);
      assert.ok(popover.y >= anchor.y + anchor.height || popover.y + popover.height <= anchor.y,
        "Details should leave the focused control visible when there is no room beside the dialog");
      await page.setViewportSize({ width: 375, height: 700 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await target.locator(".indicator-cache-name").focus();
      await details.waitFor();
      const mobile = await details.boundingBox();
      assert.ok(mobile.x >= 0 && mobile.x + mobile.width <= 375);
      await page.keyboard.press("Escape");
      const panel = dialog.locator("#cacheChartPanel");
      assert.ok(await panel.evaluate(panel => panel.scrollWidth === panel.clientWidth));
      assert.equal(await target.locator("time:visible").count(), 3);
      assert.deepEqual(await target.locator(".indicator-cache-compact-label:visible").allTextContents(),
        ["Chart ID", "Analysis", "From", "To", "Saved", "Size"]);
      await page.setViewportSize({ width: 700, height: 375 });
      assert.ok(await panel.evaluate(panel => panel.scrollWidth === panel.clientWidth));
      assert.equal(await dialog.locator("[data-cache-resume]").count(), 0);
      assert.match(await target.locator(".indicator-cache-age").innerText(), /\ds ago$/);
      await page.setViewportSize({ width: 375, height: 700 });
      await target.locator("[data-cache-load]").click();
      await page.waitForURL(url => url.searchParams.get("chartId") === other.chartId);
      await dialog.waitFor({ state: "hidden" });
      await page.locator('#realtimeStatusFooter[data-state="inactive"]').waitFor();
      await page.locator('#indicatorStatusFooter[data-state="active"]').waitFor();
      await page.locator("#reloadIndicatorBtn").click();
      await dialog.locator(`[data-cache-load="${ids[2]}"]`).click();
      await page.waitForURL(url => url.searchParams.get("chartId") === raw.chartId);
      await page.locator("#reloadIndicatorBtn").click();
      const retained = dialog.locator(`tr:has([data-cache-load="${ids[2]}"])`);
      await retained.getByText(/Loaded/).waitFor();
      assert.equal(await retained.getAttribute("aria-current"), "true");
      assert.equal(await dialog.locator('[aria-current="true"]').count(), 1);
      assert.equal(await retained.getByRole("checkbox").isChecked(), false);
      await dialog.getByRole("checkbox", { name: `Select OIL cache ${otherId.slice(0, 8)}` }).check();
      await dialog.getByRole("button", { name: "Delete selected" }).click();
      await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
      assert.equal(await dialog.locator(`[data-cache-load="${otherId}"]`).count(), 1);
      await dialog.locator(`[data-cache-load="${ids[0]}"]`).click();
      await dialog.waitFor({ state: "hidden" });

      const exportTemp = path.join(stateRoot, "tmp", "faraz-candle-exports");
      const fixtureId = "00000000-0000-4000-8000-000000000001";
      const scratch = path.join(exportTemp, `${fixtureId}.json.tmp`);
      const audit = path.join(exportTemp, `${fixtureId}.faraz-responses.ndjson`);
      const extra = path.join(exportTemp, "keep-evidence.txt");
      const sessionFile = path.join(stateRoot, "secret", "faraz-session.dpapi.json");
      await fs.mkdir(exportTemp, { recursive: true });
      await fs.mkdir(path.dirname(sessionFile), { recursive: true });
      await Promise.all([scratch, audit, extra, sessionFile].map(file => fs.writeFile(file, "{}")));
      assert.equal((await jsonRequest("indicator-templates", "PUT", {
        templates: { Fixture: { direction: "bullish", controls: { indicatorTf: "30" } } },
      })).status, 200);
      assert.ok((await (await fetch(`${server.origin}/api/indicator-templates`)).json()).Fixture);
      const diagnosticId = "app-cache-journal-fixture";
      assert.equal((await jsonRequest("error-journal", "POST", {
        id: diagnosticId, scope: "TEST", event: "FIXTURE", level: "ERROR", recordedAt: Date.now(),
      })).status, 200);
      await page.evaluate(async () => {
        localStorage.setItem("qg:cache-test", "local");
        localStorage.setItem("unrelated-cache-test", "keep");
        sessionStorage.setItem("qg:cache-test", "tab");
        await (await caches.open("app-cache-fixture")).put("/fixture", new Response("cached"));
        await new Promise((resolve, reject) => {
          const request = indexedDB.open("app-cache-fixture");
          request.onsuccess = () => { request.result.close(); resolve(); };
          request.onerror = () => reject(request.error);
        });
      });
      await page.locator("#reloadIndicatorBtn").click();
      await dialog.getByRole("tab", { name: "App cache", exact: true }).click();
      const appStatus = dialog.locator("[data-app-cache-message]");
      const clearButton = dialog.getByRole("button", { name: "Clear selected", exact: true });
      assert.equal(await clearButton.isDisabled(), true);
      const compactApp = await dialog.locator("#cacheClearModal").evaluate(panel => [panel.clientWidth, panel.scrollWidth]);
      assert.ok(compactApp[0] >= compactApp[1] && await clearButton.isVisible());
      async function clearLayers(layers) {
        for (const layer of layers) await dialog.locator(`[data-app-cache-layer][value="${layer}"]`).check();
        await clearButton.click();
        await dialog.getByRole("button", { name: "Clear", exact: true }).click();
        await appStatus.locator('[data-state="success"]').nth(layers.length - 1).waitFor();
        assert.equal(await appStatus.locator('[data-state="error"]').count(), 0);
      }
      await clearLayers(["temporary", "browser-storage"]);
      await assert.rejects(fs.stat(scratch), { code: "ENOENT" });
      for (const file of [audit, extra, sessionFile]) assert.ok((await fs.stat(file)).isFile());
      assert.equal(await page.evaluate(() => localStorage.getItem("qg:cache-test")), null);
      assert.equal(await page.evaluate(() => localStorage.getItem("unrelated-cache-test")), "keep");
      assert.equal(await page.evaluate(() => sessionStorage.getItem("qg:cache-test")), "tab");
      assert.equal((await (await fetch(`${server.origin}/api/drawings?chartId=${other.chartId}`)).json()).length, 1);
      assert.equal((await list()).length, 4);
      await clearLayers(["response-captures", "secret", "session-storage", "indexeddb",
        "browser-cache", "templates", "preferences", "error-journal", "drawings"]);
      for (const file of [audit, sessionFile]) await assert.rejects(fs.stat(file), { code: "ENOENT" });
      assert.ok((await fs.stat(extra)).isFile());
      assert.equal(await page.evaluate(() => sessionStorage.getItem("qg:cache-test")), null);
      assert.equal(await page.evaluate(async () => (await indexedDB.databases()).some(db => db.name === "app-cache-fixture")), false);
      assert.equal(await page.evaluate(async () => (await caches.keys()).includes("app-cache-fixture")), false);
      assert.deepEqual(await (await fetch(`${server.origin}/api/indicator-templates`)).json(), {});
      assert.deepEqual(await (await fetch(`${server.origin}/api/workspace-preferences`)).json(), { preferences: {} });
      assert.equal((await (await fetch(`${server.origin}/api/error-journal`)).json()).entries.some(item => item.id === diagnosticId), false);
      assert.deepEqual(await (await fetch(`${server.origin}/api/drawings?chartId=${other.chartId}`)).json(), []);
      assert.equal((await list()).length, 4);
      assert.deepEqual(pageErrors, []);
    } finally {
      await browser.close();
    }
  }
  raw = await store.appendLatest(raw, candles.slice(240), 5, store.version(raw.id), new AbortController().signal);
  const updated = await server.post("/continue", { id: raw.id, chartId: raw.chartId, tabId: "reopened-tab", proof: restored[0].proof });
  assert.equal(updated.headers.get("X-QG-Cache-Id"), ids[0]);
  await indicator(updated);
  assert.equal((await list(raw.chartId))[0].cacheId, ids[0]);
  assert.equal((await list(raw.chartId))[0].name, "تحلیل طلا");
  assert.deepEqual(withoutTimings((await (await cached(ids[2])).json()).payload), original[2]);
  const removed = await fetch(`${server.origin}/api/reactions/caches`, {
    method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [ids[0], ids[1]] }),
  });
  assert.equal(removed.status, 200);
  assert.deepEqual((await list(raw.chartId)).map(entry => entry.cacheId), [ids[2]]);
  assert.equal((await cached(ids[0])).status, 404);
  const invalid = await server.post("/continue", { id: raw.id, chartId: raw.chartId, tabId: "reopened-tab", proof: restored[0].proof });
  assert.equal((await invalid.json()).code, "CALCULATION_CACHE_CLEARED");
  assert.deepEqual(new Set((await list()).map(entry => entry.cacheId)), new Set([ids[2], otherId]));
});

test("enabling Live moves To immediately and calculates from the partial cache through the RAW tail", {
  skip: process.platform !== "win32" && "Selected-range Engine input uses Windows named pipes",
  timeout: 45_000,
}, async t => {
  const executablePath = (await Promise.all(chromiumPath.map(async executable =>
    (await fs.stat(executable).catch(() => null))?.isFile() ? executable : null))).find(Boolean);
  if (!executablePath) return t.skip("Chromium is required to exercise cache activation and range handles");
  const directory = path.resolve(chart, "state", "tmp");
  await fs.mkdir(directory, { recursive: true });
  const stateRoot = await fs.mkdtemp(path.join(directory, "live-cache-activation-test-"));
  const store = createRawResourceStore({ rootDir: path.join(stateRoot, "data", "raw") });
  let server, browser;
  t.after(async () => {
    await browser?.close();
    await server?.stop();
    assert.equal(path.dirname(stateRoot), directory);
    await fs.rm(stateRoot, { recursive: true, force: true });
  });
  const start = Date.UTC(2026, 0, 2, 12) / 1000;
  const candles = Array.from({ length: 242 }, (_, index) => {
    const close = 100 + index * 13 % 41;
    return { time: start + index * 5, open: close, high: close + 2, low: close - 1, close };
  });
  const raw = store.write({ broker: "FOREXCOM", symbol: "XAUUSD", timeframe: "5S", candles });
  const chartTimeframe = 30;
  const tail = Math.floor(candles.at(-1).time / chartTimeframe) * chartTimeframe;
  const inputTime = value => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tehran",
    dateStyle: "short", timeStyle: "medium" }).format(value * 1000).replace(" ", "T");
  server = await launch(stateRoot);
  browser = await chromium.launch({ executablePath });
  for (const [direction, day] of [["bearish", 5], ["bullish", 4]]) {
    const preference = await fetch(`${server.origin}/api/workspace-preferences`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: `realtime:${raw.chartId}`,
        value: { enabled: true, intervalMs: 60_000, indicatorCalculation: false } }),
    });
    assert.equal(preference.status, 200);
    const request = { id: raw.id, chartId: raw.chartId, direction, timeframe: chartTimeframe, chartTimeframe,
      from: start + 30, to: start + 540, blueLines: true };
    const expected = await indicator(await server.post("", { ...request, to: tail }));
    const seed = await server.post("", { ...request, liveSession: true, tabId: "activation-seed" });
    const cacheId = seed.headers.get("X-QG-Cache-Id");
    await indicator(seed);
    const context = await browser.newContext();
    let releaseContinuation;
    const holdContinuation = new Promise(resolve => { releaseContinuation = resolve; });
    try {
      await context.route(/^https:\/\//, route => route.fulfill({ body: "" }));
      await context.route("**/api/candle-files/realtime", route => route.fulfill({ status: 503,
        json: { error: "The test exercises committed RAW while candle polling is offline." } }));
      await context.route("**/api/reactions/continue", async route => {
        await holdContinuation;
        await route.continue();
      });
      const page = await context.newPage();
      await page.clock.setFixedTime(new Date(Date.UTC(2026, 0, day, 12)));
      await page.goto(`${server.origin}/?chartId=${raw.chartId}&tf=${chartTimeframe}`);
      await page.locator('#indicatorStatusFooter[data-state="active"]').waitFor();
      const handle = page.locator(".range-handle.to");
      const expectedToLabel = `TO  ${inputTime(tail).replace("T", " ")}`;
      await page.locator("#reloadIndicatorBtn").click();
      const load = page.locator(`[data-cache-load="${cacheId}"]`);
      await load.click();
      await page.locator("#indicatorCacheManager").waitFor({ state: "hidden" });
      assert.equal(await page.locator("#indicatorTo").inputValue(), inputTime(request.to));
      if (day === 4) {
        await page.locator('#realtimeStatusFooter[data-state="standby"]').waitFor();
      } else {
        await page.locator("#rangeToHandle").press("ArrowLeft");
        assert.equal(await page.locator("#indicatorTo").inputValue(), inputTime(request.to - chartTimeframe));
      }
      await page.locator("#realtimeChartBtn").click();
      const leftBefore = await handle.evaluate(node => parseFloat(node.style.left));
      await page.locator('label:has(#realtimeChartIndicator)').click();
      assert.equal(await page.locator("#cacheStatusFooter").getAttribute("data-state"), "cache");
      assert.equal(await page.locator("#indicatorTo").inputValue(), inputTime(tail));
      assert.equal(await handle.getAttribute("aria-label"), expectedToLabel);
      const leftAfter = await handle.evaluate(node => parseFloat(node.style.left));
      assert.ok(Number.isFinite(leftAfter));
      if (leftBefore !== undefined) assert.ok(leftAfter > leftBefore, `Expected To to move right on day ${day}: ${leftBefore} → ${leftAfter}`);
      const pendingResponse = page.waitForResponse(response => response.url().endsWith("/api/reactions/continue")
        && response.headers()["x-qg-cache-id"] === cacheId, { timeout: 5_000 });
      releaseContinuation();
      const response = await pendingResponse;
      const proof = JSON.parse(response.headers()["x-qg-live-proof"]);
      assert.equal(proof.to, tail);
      assert.equal(proof.request.from, request.from);
      assert.deepEqual(withoutTimings(await response.json()), expected);
      await page.waitForFunction(value => document.querySelector("#indicatorTo").value === value, inputTime(tail));
      assert.equal(await handle.getAttribute("aria-label"), expectedToLabel);
      assert.ok(await handle.isVisible());
      assert.equal(await page.locator("#indicatorFrom").inputValue(), inputTime(request.from));
    } finally {
      releaseContinuation();
      await context.close();
    }
  }
});

test("latest applied and live results survive server restart and are isolated by chart timeframe", {
  skip: process.platform !== "win32" && "Selected-range Engine input uses Windows named pipes",
  timeout: 90_000,
}, async t => {
  const directory = path.resolve(chart, "state", "tmp");
  await fs.mkdir(directory, { recursive: true });
  const stateRoot = await fs.mkdtemp(path.join(directory, "calculation-persistence-test-"));
  const store = createRawResourceStore({ rootDir: path.join(stateRoot, "data", "raw") });
  let server;
  t.after(async () => {
    if (server) await server.stop();
    await fs.rm(stateRoot, { recursive: true, force: true });
  });
  const start = 1_795_000_020;
  const candles = Array.from({ length: 270 }, (_, index) => {
    const close = 100 + (index * 13 % 41);
    return { time: start + index * 5, open: close, high: close + 1, low: close - 1, close };
  });
  let raw = store.get(store.write({ broker: "TEST", symbol: "PERSIST", timeframe: "5S", candles: candles.slice(0, 240) }).id);
  const other = store.get(store.write({ broker: "OTHER", symbol: "PERSIST", timeframe: "5S", candles }).id);
  function cached(chartTimeframe, source = raw, tabId = "restored-tab") {
    const query = new URLSearchParams({ id: source.id, chartId: source.chartId, chartTimeframe, tabId });
    return fetch(`${server.origin}/api/reactions/cached?${query}`);
  }
  server = await launch(stateRoot);
  assert.equal((await cached(30)).status, 404);
  const results = new Map();
  const request = { id: raw.id, chartId: raw.chartId, direction: "bullish", timeframe: 30,
    from: start, to: start + 1_140, blueLines: true, liveSession: true, tabId: "original-tab" };
  for (const chartTimeframe of [30, 60]) {
    const requestId = `durable-apply-${chartTimeframe}`;
    const progress = indicatorProgress(await server.progress(requestId));
    const [response, events] = await Promise.all([
      server.post("", { ...request, chartTimeframe, requestId }), progress,
    ]);
    results.set(chartTimeframe, await indicator(response));
    for (const label of ["Verify RAW input", "Evaluate T/F - Bullish", "Evaluate positions - Bullish",
      "Verify calculation inputs", "Save calculation result"]) {
      assert.ok(events.some(event => event.label === label && event.status === "started"), label);
      assert.ok(events.some(event => event.label === label && event.status === "completed"
        && Number.isFinite(event.durationMs) && event.durationMs >= 0), label);
    }
    assert.equal(events.at(-1).label, "Response ready");
  }
  assert.equal((await cached(30, other)).status, 404);
  await server.stop();
  server = await launch(stateRoot);
  for (const chartTimeframe of [30, 60]) {
    const restored = await cached(chartTimeframe);
    assert.equal(restored.status, 200);
    const { payload, snapshot, proof } = await restored.json();
    assert.deepEqual(withoutTimings(payload), results.get(chartTimeframe));
    assert.equal(snapshot.calculation.chartTimeframe, chartTimeframe);
    assert.equal(proof.tabId, "restored-tab");
  }
  const { payload: cachedPayload, proof } = await (await cached(30)).json();
  async function continueSavedResult() {
    raw = await store.appendLatest(raw, candles.slice(240), 5, store.version(raw.id), new AbortController().signal);
    const response = await server.post("/continue", { id: raw.id, chartId: raw.chartId, tabId: "restored-tab", proof });
    return { payload: await indicator(response), id: response.headers.get("X-QG-Calculation-Id") };
  }
  let updated;
  const chrome = ["C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"];
  for (const executablePath of chrome) {
    if (!(await fs.stat(executablePath).catch(() => null))?.isFile()) continue;
    const browser = await chromium.launch({ executablePath });
    try {
      const context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
      await context.route(/^https:\/\/fonts\.(?:googleapis|gstatic)\.com\//, route => route.fulfill({ body: "", contentType: "text/css" }));
      await context.route("**/api/candle-files/realtime", route => {
        const request = route.request().postDataJSON();
        const file = store.get(request.id);
        if (!file) return route.fulfill({ status: 404, json: { code: "RAW_CHANGED" } });
        return route.fulfill({ json: {
          file: { id: file.id, chartId: file.chartId, count: file.count, to: file.to },
          candles: [], corrections: [], gapCandles: [],
          verification: { status: "verified", verifiedCount: file.count, totalCount: file.count },
        } });
      });
      const tab = await context.newPage();
      const errors = [];
      tab.on("pageerror", error => errors.push(error.message));
      tab.on("console", message => { if (message.type() === "error" || message.type() === "warning") errors.push(message.text()); });
      const initialUrl = `${server.origin}/?chartId=${raw.chartId}&tf=30`;
      await tab.goto(initialUrl);
      await tab.waitForSelector('#indicatorStatusFooter[data-state="active"]', { timeout: 10_000 }).catch(error => {
        throw new Error(`${error.message}\n${errors.join("\n")}`);
      });
      const cacheRestoreStarted = Promise.withResolvers();
      const releaseCacheRestore = Promise.withResolvers();
      await tab.route("**/api/reactions/cached?*", async route => {
        cacheRestoreStarted.resolve();
        await releaseCacheRestore.promise;
        await route.continue();
      }, { times: 1 });
      await tab.reload();
      const realtimeDuringRestore = tab.locator("#realtimeChartPopup");
      try {
        await cacheRestoreStarted.promise;
        await tab.locator("#realtimeStatusFooter").click();
        await realtimeDuringRestore.waitFor();
      } finally {
        releaseCacheRestore.resolve();
      }
      await tab.waitForSelector('#indicatorStatusFooter[data-state="active"]', { timeout: 10_000 });
      await tab.locator("#loading").waitFor({ state: "hidden" });
      assert.equal(await realtimeDuringRestore.isVisible(), true);
      await tab.keyboard.press("Escape");
      await tab.locator("#indicatorStatusFooter").click();
      await tab.locator('[data-indicator-tab="info"]').click();
      const duration = await tab.locator(".info-last-calculation strong").textContent();
      const [, minutes, seconds, milliseconds] = duration.match(/^(?:(\d+)m )?(\d+(?:\.\d+)?)s$|^(\d+(?:\.\d+)?)ms$/) ?? [];
      const displayedMs = milliseconds !== undefined ? Number(milliseconds) : Number(minutes ?? 0) * 60_000 + Number(seconds) * 1000;
      assert.equal(Math.abs(displayedMs - cachedPayload.timings.bridgeTotalMs) <= 0.5, true,
        `Expected cached Engine timing of ${cachedPayload.timings.bridgeTotalMs}ms, got ${duration}`);
      await tab.locator("#closeIndicator").click();
      const otherTab = await context.newPage();
      await otherTab.goto(tab.url());
      await otherTab.waitForSelector('#indicatorStatusFooter[data-state="active"]', { timeout: 10_000 });
      await tab.bringToFront();
      await tab.waitForSelector('#indicatorStatusFooter[data-state="active"]', { timeout: 10_000 });
      await tab.locator("#copyRawFilename").click();
      assert.equal(await tab.evaluate(() => navigator.clipboard.readText()), raw.id.split("/").at(-1));
      const footer = await tab.locator(".status-runtime .status-state b").allTextContents();
      const unexpected = footer[0] !== "Healthy" ? (await (await fetch(`${server.origin}/api/error-journal`)).json()).entries : [];
      assert.deepEqual(footer, ["Healthy", "Indicator", "Project cache", "FARAZ", "Real-Time", "Live-Calculation"],
        JSON.stringify(unexpected.map(({ event, error, route }) => ({ event, error, route }))));
      const styles = await tab.locator(".status-runtime .status-state").evaluateAll(states => states.map(state => {
        const label = getComputedStyle(state.querySelector("b"));
        const dot = state.querySelector(".dot").getBoundingClientRect();
        const item = getComputedStyle(state);
        return [label.fontSize, label.fontWeight, dot.width, dot.height, item.gap, item.paddingInline,
          getComputedStyle(state, "::before").content];
      }));
      assert.ok(styles.every(style => JSON.stringify(style) === JSON.stringify(styles[0])));
      assert.equal(styles[0][2], styles[0][3]);
      assert.equal(styles[0].at(-1), "none");
      const borders = await tab.locator(".statusbar .status-cluster").evaluateAll(groups =>
        groups.map(group => Number((parseFloat(getComputedStyle(group).borderTopWidth) * group.currentCSSZoom).toFixed(3))));
      assert.deepEqual(borders, [1, 1, 1]);
      assert.equal(await tab.locator(".statusbar .status-separator").count(), 2);
      await tab.setViewportSize({ width: 390, height: 720 });
      const clockInset = await tab.locator("#clock").evaluate(clock => {
        const footer = clock.closest(".statusbar");
        return [footer.getBoundingClientRect().right - clock.getBoundingClientRect().right,
          Number.parseFloat(getComputedStyle(footer).paddingRight)];
      });
      assert.deepEqual(clockInset, [8, 8]);
      await tab.setViewportSize({ width: 1280, height: 720 });
      await tab.waitForSelector('#realtimeStatusFooter[data-state="active"]');
      assert.equal(await tab.locator("#liveCalculationStatusFooter").getAttribute("data-state"), "inactive");

      const cacheButton = tab.locator("#cacheStatusFooter");
      const cacheDialog = tab.locator("#cacheClearModal");
      await cacheButton.click();
      await tab.locator("#indicatorCacheManager").getByRole("tab", { name: "App cache", exact: true }).click();
      await cacheDialog.waitFor();
      await tab.keyboard.press("Escape");
      await cacheDialog.waitFor({ state: "hidden" });
      assert.equal(await tab.evaluate(() => document.activeElement.id), "cacheStatusFooter");

      const realtimeButton = tab.locator("#realtimeStatusFooter");
      const preview = tab.locator("#realtimeChartPreview");
      const realtimePopup = tab.locator("#realtimeChartPopup");
      await realtimeButton.hover();
      await preview.waitFor();
      await tab.waitForFunction(() => /Next poll\s+\d/.test(document.querySelector("#realtimeChartPreview").innerText)
        && /Full verification\s+\d/.test(document.querySelector("#realtimeChartPreview").innerText));
      const previewBounds = await preview.boundingBox();
      const footerBounds = await realtimeButton.boundingBox();
      assert.ok(previewBounds.y + previewBounds.height <= footerBounds.y);
      assert.equal(await realtimeButton.getAttribute("aria-expanded"), "false");
      await realtimeButton.click();
      await realtimePopup.waitFor();
      await preview.waitFor({ state: "hidden" });
      assert.equal(await realtimeButton.getAttribute("aria-expanded"), "true");
      await realtimePopup.locator("[data-enable]").click();
      await tab.keyboard.press("Escape");
      await realtimePopup.waitFor({ state: "hidden" });
      assert.equal(await tab.evaluate(() => document.activeElement.id), "realtimeStatusFooter");
      await tab.locator("#chart").hover();
      await realtimeButton.hover();
      await tab.waitForFunction(() => {
        const text = document.querySelector("#realtimeChartPreview")?.innerText ?? "";
        return /Next poll\s+Paused/.test(text) && /Full verification\s+Paused/.test(text);
      });
      await tab.locator("#realtimeChartBtn").click();
      await realtimePopup.locator("[data-enable]").click();
      await tab.keyboard.press("Escape");

      await context.setOffline(true);
      await tab.waitForSelector('#realtimeStatusFooter[data-state="error"]');
      await tab.waitForSelector('#farazStatusFooter[data-state="error"]');
      assert.equal(await tab.locator("#farazStatusFooter .dot").evaluate(dot => getComputedStyle(dot).animationName),
        "status-error-pulse");
      await tab.emulateMedia({ reducedMotion: "reduce" });
      assert.equal(await tab.locator("#farazStatusFooter .dot").evaluate(dot => getComputedStyle(dot).animationName), "none");
      await tab.emulateMedia({ reducedMotion: "no-preference" });
      await context.setOffline(false);

      const [report] = await Promise.all([tab.waitForEvent("popup"), tab.locator("#reportBtn").click()]);
      assert.equal(new URL(report.url()).searchParams.get("follow"), "1");
      await report.waitForSelector('#review-timeline');
      const initialHash = await report.locator("body").getAttribute("data-payload-hash");
      const reportId = new URL(report.url()).pathname.slice("/info/".length);
      const latestUrl = `${server.origin}/api/info/${reportId}?latest=1`;
      const latest = await fetch(latestUrl);
      assert.equal(latest.status, 200);
      assert.equal((await fetch(latestUrl, { headers: { "If-None-Match": latest.headers.get("etag") } })).status, 304);
      await report.locator("#filter-search").fill("Reaction");
      updated = await continueSavedResult();
      await report.waitForFunction(hash => document.body.dataset.payloadHash !== hash, initialHash);
      assert.equal(await report.locator("#filter-search").inputValue(), "Reaction");
      assert.equal(await report.locator(".event").count(), reviewRecords(updated.payload).length);
      assert.notEqual((await (await server.getReport(reportId)).json()).snapshot.calculation.calculationId, updated.id);
      await report.close();
      await tab.bringToFront();
      // The report can see the new RAW before the Chart tab has synchronized its inventory.
      const currentRawFilename = raw.id.split("/").at(-1);
      await tab.waitForFunction(filename => document.querySelector("#copyRawFilename")?.title.endsWith(filename), currentRawFilename);
      const restoredTimeframe = tab.waitForResponse(response => {
        const url = new URL(response.url());
        return url.pathname === "/api/reactions/cached" && url.searchParams.get("chartTimeframe") === "60"
          && url.searchParams.get("id") === raw.id;
      });
      await tab.locator("#timeframeMenuButton").click();
      await tab.locator('[data-timeframe-select="60"]').click();
      await tab.waitForURL("**&tf=60");
      assert.equal((await restoredTimeframe).status(), 200);
      await tab.waitForSelector('#indicatorStatusFooter[data-state="active"]', { timeout: 10_000 });

      const settingsTab = await browser.newPage({ viewport: { width: 1280, height: 820 } });
      await settingsTab.route(/^https:\/\/fonts\.(?:googleapis|gstatic)\.com\//, route => route.fulfill({ body: "", contentType: "text/css" }));
      await settingsTab.addInitScript(() => {
        window.overlayLabels = [];
        const { clearRect, fillText } = CanvasRenderingContext2D.prototype;
        CanvasRenderingContext2D.prototype.clearRect = function (...args) {
          if (this.canvas.id === "draw") window.overlayLabels = [];
          return clearRect.apply(this, args);
        };
        CanvasRenderingContext2D.prototype.fillText = function (label, ...args) {
          if (this.canvas.id === "draw") window.overlayLabels.push(String(label));
          return fillText.call(this, label, ...args);
        };
      });
      const marker = candles[120];
      await settingsTab.route("**/api/reactions/cached?*", async route => {
        const response = await route.fetch();
        if (!response.ok()) return route.fulfill({ response });
        const record = await response.json();
        const bullish = record.payload.directions.bullish;
        const segment = bullish.calculationSegments?.[0] || bullish;
        segment.trendTransitions = [{ direction: "bullish", sourceTime: marker.time,
          eventTime: marker.time + 3, iconCandleTime: marker.time, iconCandleHigh: marker.high }];
        await route.fulfill({ json: record });
      });
      await settingsTab.goto(initialUrl);
      await settingsTab.waitForFunction(() => window.overlayLabels.includes("2026-11-18 14:47:00"));
      await settingsTab.locator("#indicatorStatusFooter").click();
      const sectionNames = ["Foundation", "Secondary", "PH-PL"];
      const configure = settingsTab.locator('[data-indicator-page="inputs"]');
      const moduleSwitch = selector => configure.locator(".module-row").filter({ has: settingsTab.locator(selector) });
      assert.deepEqual(await configure.locator(".style-group-header strong").allTextContents(), [...sectionNames, "Positions", "Liquidity"]);
      assert.deepEqual(await configure.locator(".style-group-header").evaluateAll(headers =>
        headers.map(header => header.getAttribute("aria-expanded"))), ["true", "true", "true", "true", "true"]);
      for (const viewport of [{ width: 1280, height: 820 }, { width: 700, height: 680 }]) {
        await settingsTab.setViewportSize(viewport);
        await settingsTab.locator(".indicator-body").evaluate(body => { body.scrollTop = body.scrollHeight; });
        const panelPosition = () => settingsTab.locator(".indicator-panel").evaluate(panel => ({
          header: panel.querySelector(".indicator-header").getBoundingClientRect().top,
          footer: panel.querySelector(":scope > footer").getBoundingClientRect().bottom,
          scroll: panel.scrollTop,
        }));
        const before = await panelPosition();
        assert.equal(before.scroll, 0);
        for (const selector of ["#phGroupVisible", "#plGroupVisible"]) {
          const input = settingsTab.locator(selector);
          await moduleSwitch(selector).click();
          assert.equal(await input.isChecked(), false);
          assert.deepEqual(await panelPosition(), before, `${selector} moved the outer panel on click`);
          await input.press("Space");
          assert.equal(await input.isChecked(), true);
          assert.deepEqual(await panelPosition(), before, `${selector} moved the outer panel on keyboard activation`);
        }
      }
      await settingsTab.setViewportSize({ width: 1280, height: 820 });
      await moduleSwitch("#secondaryTfVisible").click();
      assert.equal(await configure.locator("#secondaryTfVisible").isChecked(), false);
      assert.equal(await configure.locator("#foundationTfVisible").isChecked(), true);
      assert.equal(await configure.locator("#primaryTfVisible").isChecked(), true);
      await moduleSwitch("#trendLineVisible").click();
      await settingsTab.waitForFunction(() => !window.overlayLabels.includes("2026-11-18 14:47:00"));
      await moduleSwitch("#trendLineVisible").click();
      await settingsTab.waitForFunction(() => window.overlayLabels.includes("2026-11-18 14:47:00"));
      await configure.locator('[data-style-group="primary"] .style-group-header').click();
      assert.equal(await configure.locator("#mblGroupVisible").isVisible(), false);

      await settingsTab.locator('[data-indicator-tab="style"]').click();
      const appearance = settingsTab.locator('[data-indicator-page="style"]');
      assert.deepEqual(await appearance.locator(".style-group-header strong").allTextContents(), [...sectionNames, "Positions", "Liquidity"]);
      assert.equal(await appearance.locator('[aria-expanded="false"]').count(), 0);
      await settingsTab.locator("#secondaryTfSize").selectOption("14");
      await settingsTab.reload();
      await settingsTab.waitForSelector('#indicatorStatusFooter[data-state="active"]');
      await settingsTab.locator("#indicatorStatusFooter").click();
      await settingsTab.locator('[data-indicator-tab="style"]').click();
      assert.equal(await appearance.locator('[aria-expanded="false"]').count(), 0);
      assert.equal(await settingsTab.locator("#secondaryTfSize").inputValue(), "14");
      await settingsTab.close();
    } finally {
      await browser.close();
    }
    break;
  }
  const { payload: continuedPayload, id: continuedId } = updated || await continueSavedResult();
  await server.stop();
  server = await launch(stateRoot);
  assert.deepEqual(withoutTimings((await (await cached(30)).json()).payload), continuedPayload);
  assert.deepEqual(withoutTimings((await (await cached(60)).json()).payload), results.get(60));
  assert.equal((await server.getReport(continuedId)).status, 200);
  const cleared = await fetch(`${server.origin}/api/reactions/cache?scope=all&layers=calculations`, { method: "DELETE" });
  assert.equal(cleared.status, 200);
  assert.equal((await cached(30)).status, 404);
  assert.equal((await cached(60)).status, 404);
  assert.equal((await server.getReport(continuedId)).status, 404);
  const stale = await server.post("/continue", { id: raw.id, chartId: raw.chartId, tabId: "restored-tab", proof });
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).code, "CALCULATION_CACHE_CLEARED");
});

test("a tab catches up after five minutes and recovers its checkpoint across a restart", {
  skip: process.platform !== "win32" && "Selected-range Engine input uses Windows named pipes",
  timeout: 180_000,
}, async () => {
  const directory = path.resolve(chart, "state", "tmp");
  await fs.mkdir(directory, { recursive: true });
  const stateRoot = await fs.mkdtemp(path.join(directory, "live-recovery-test-"));
  const store = createRawResourceStore({ rootDir: path.join(stateRoot, "data", "raw") });
  const rawFixture = process.env.TRADINGBOT_LIVE_TEST_RAW;
  const rows = rawFixture ? JSON.parse(await fs.readFile(rawFixture, "utf8")) : Array.from({ length: 650 }, (_, i) => {
    const mid = 100 + (i * 13 % 41) - i / 17;
    const open = mid + (i % 3), close = mid - (i % 2);
    return { time: 1_795_000_020 + i * 5, open, high: Math.max(open, close) + i % 7,
      low: Math.min(open, close) - i % 5, close };
  });
  const initialCount = rows.length - 100;
  let raw = store.get(store.write({ broker: "TEST", symbol: "RECOVERY", timeframe: "5S", candles: rows.slice(0, initialCount) }).id);
  const chartId = raw.chartId;
  const requests = ["bullish", "bearish"].map(direction => ({ chartId, direction, timeframe: direction === "bullish" ? 30 : 60,
    chartTimeframe: 30, from: Math.floor(rows[18].time / 30) * 30,
    to: Math.floor(rows[initialCount - 42].time / 30) * 30, blueLines: true }));
  let server;
  async function restart() {
    await server.stop();
    server = null;
    server = await launch(stateRoot);
  }
  try {
    server = await launch(stateRoot);
    const cache = path.join(stateRoot, "cache", "indicator-calculations");
    // Polling updates the latest result and leaves ordinary reports alone.
    const cacheFiles = async () => (await fs.readdir(cache, { recursive: true }))
      .filter(entry => !entry.split(/[\\/]/).some(part => ["live", "active", "live-reports"].includes(part)));
    const legacyResponse = await server.post("", { ...requests[0], id: raw.id });
    const baseline = await indicator(legacyResponse);
    const legacyId = legacyResponse.headers.get("X-QG-Calculation-Id");
    const legacyFile = path.join(cache, legacyId);
    const legacyContents = await fs.readFile(legacyFile, "utf8");
    await fs.writeFile(legacyFile, JSON.stringify({ timeframe: 30, directions: {}, marker: "disk-cache" }));
    const freshResponse = await server.post("", { ...requests[0], id: raw.id });
    assert.deepEqual(await indicator(freshResponse), baseline);
    assert.equal(freshResponse.headers.get("X-QG-Cache"), "bypass");
    assert.notEqual(freshResponse.headers.get("X-QG-Calculation-Id"), legacyId);
    const originalCacheFiles = await cacheFiles();

    const emptyTab = { chartId, tabId: "unapplied-tab" };
    const missing = await server.post("/continue", { id: raw.id, ...emptyTab, calculationId: legacyId });
    assert.equal(missing.status, 404);
    assert.equal((await missing.json()).code, "NO_INDICATOR_CALCULATION");

    const checkpoints = [];
    const openedReports = [];
    const alertMonitors = requests.map(({ direction }) => {
      const rule = normalizeAlertRule({ id: direction, name: direction, enabled: true, sound: false,
        seconds: 3, steps: [[`${direction}:reaction`]] });
      const monitor = createAlertMonitor();
      monitor.baseline(raw.to);
      return { rule, monitor, matches: 0 };
    });
    for (const [index, request] of requests.entries()) {
      const tabId = "applied-tab-" + index;
      const response = await server.post("", { ...request, tabId, id: raw.id, liveSession: true });
      const actual = await indicator(response);
      if (index === 0) assert.deepEqual(actual, baseline);
      assert.equal(response.headers.get("X-QG-Cache"), "bypass");
      const sessionId = response.headers.get("X-QG-Live-Session");
      const proof = JSON.parse(response.headers.get("X-QG-Live-Proof"));
      const reportId = response.headers.get("X-QG-Calculation-Id");
      assert(sessionId && proof);
      assert.match(reportId, /^live\/RECOVERY\/30s\/[a-f0-9]{16}\/[a-f0-9]{32}\/[a-f0-9]{32}$/);
      const report = await server.getReport(reportId);
      assert.equal(report.status, 200);
      assert.equal((await report.json()).snapshot.calculation.direction, request.direction);
      const saved = await server.saveReport(reportId);
      assert.equal(saved.status, 200);
      openedReports.push(reportId);
      checkpoints.push({ sessionId, proof, tabId });
    }
    assert.deepEqual(await cacheFiles(), originalCacheFiles);
    assert.match(await fs.readFile(legacyFile, "utf8"), /disk-cache/);
    await fs.writeFile(legacyFile, legacyContents);

    const otherTab = await server.post("/continue", { id: raw.id, ...checkpoints[0], ...emptyTab });
    assert.equal(otherTab.status, 404);
    assert.equal((await otherTab.json()).code, "NO_INDICATOR_CALCULATION");

    for (const count of [initialCount + 60, initialCount + 73]) {
      const oldId = raw.id;
      raw = await store.appendLatest(raw, rows.slice(raw.count, count), 5, store.version(raw.id), new AbortController().signal);
      assert.notEqual(raw.id, oldId);
      assert.equal(raw.chartId, chartId);
      const restarted = count !== initialCount + 60;
      if (restarted) await restart();
      for (const [index, checkpoint] of checkpoints.entries()) {
        const before = await cacheFiles();
        const response = await server.post("/continue", { id: raw.id, chartId, ...checkpoint });
        const actual = await indicator(response);
        assert.notEqual(response.headers.get("X-QG-Calculation-Id"), openedReports[index]);
        const alert = alertMonitors[index];
        const matches = alert.monitor.advance([alert.rule], actual, raw.to);
        alert.matches += matches.length;
        assert.ok(matches.every(({ events: [event] }) => event.direction === requests[index].direction && event.time > rows[initialCount - 1].time));
        assert.deepEqual(alert.monitor.advance([alert.rule], actual, raw.to), []);
        if (restarted) {
          const sessionId = response.headers.get("X-QG-Live-Session");
          assert(sessionId && sessionId !== checkpoint.sessionId);
          checkpoint.sessionId = sessionId;
        }
        checkpoint.proof = JSON.parse(response.headers.get("X-QG-Live-Proof"));
        assert.equal(checkpoint.proof.request.from, requests[index].from);
        assert.equal(checkpoint.proof.request.direction, requests[index].direction);
        assert.equal(checkpoint.proof.to, Math.floor(raw.to / 30) * 30);
        assert.deepEqual(await cacheFiles(), before);
        const expected = await indicator(await server.post("", { ...requests[index], id: raw.id, to: checkpoint.proof.to }));
        assert.deepEqual(actual, expected);
        const repeated = await server.post("/continue", { id: raw.id, chartId, ...checkpoint });
        assert.deepEqual(await indicator(repeated), actual);
        assert.notEqual(repeated.headers.get("X-QG-Calculation-Id"), response.headers.get("X-QG-Calculation-Id"));
      }
    }
    if (!rawFixture) assert.ok(alertMonitors.some(alert => alert.matches > 0),
      `The synthetic live extension should trigger Reaction rules, got ${alertMonitors.map(alert => alert.matches).join(", ")}.`);
    await restart();
    for (const [index, reportId] of openedReports.entries()) {
      const report = await server.getReport(reportId);
      assert.equal(report.status, 200);
      assert.equal((await report.json()).snapshot.calculation.to, requests[index].to);
    }
    const idleRequestId = "restart-current-range";
    const idleProgress = await server.progress(idleRequestId);
    const [idle, idleEvents] = await Promise.all([
      server.post("/continue", { id: raw.id, chartId, ...checkpoints[0], keepAlive: true, requestId: idleRequestId }),
      indicatorProgress(idleProgress),
    ]);
    assert.equal(idleEvents.filter(event =>
      event.status === "started" && event.label === "Build live market chronology").length, 1);
    await indicator(idle);
    checkpoints[0].sessionId = idle.headers.get("X-QG-Live-Session");
    const ping = await server.post("/continue", { id: raw.id, chartId, ...checkpoints[0], keepAlive: true });
    assert.equal(ping.status, 204);

    const modified = { ...rows[1], close: rows[1].low };
    if (modified.close === rows[1].close) modified.close = rows[1].high;
    assert.notEqual(modified.close, rows[1].close);
    await fs.writeFile(raw.dataPath, JSON.stringify([rows[0], modified, ...rows.slice(2, raw.count)]));
    const requestId = "historical-revision-recovery";
    const recoveryProgress = await server.progress(requestId);
    const [rebuild, recoveryEvents] = await Promise.all([
      server.post("/continue", { id: raw.id, chartId, ...checkpoints[0], requestId }),
      indicatorProgress(recoveryProgress),
    ]);
    assert.equal(recoveryEvents.filter(event =>
      event.status === "started" && event.label === "Build live market chronology").length, 1);
    const actual = await indicator(rebuild);
    const expected = await indicator(await server.post("", { ...requests[0], id: raw.id,
      to: Math.floor(raw.to / 30) * 30 }));
    assert.deepEqual(actual, expected);

    const fresh = await server.post("/continue", { id: raw.id, ...emptyTab });
    assert.equal(fresh.status, 404);
    assert.equal((await fresh.json()).code, "NO_INDICATOR_CALCULATION");
  } finally {
    if (server) await server.stop();
    assert.equal(path.dirname(stateRoot), directory);
    await fs.rm(stateRoot, { recursive: true, force: true });
  }
});

test("manual Apply freezes one RAW across clients, then its worker catches up", {
  skip: process.platform !== "win32" && "Selected-range Engine input uses Windows named pipes",
  timeout: 45_000,
}, async () => {
  const directory = path.resolve(chart, "state", "tmp");
  await fs.mkdir(directory, { recursive: true });
  const stateRoot = await fs.mkdtemp(path.join(directory, "apply-raw-pause-test-"));
  const store = createRawResourceStore({ rootDir: path.join(stateRoot, "data", "raw") });
  const from = Math.floor(Date.now() / 30_000) * 30 - 1_200;
  const rows = Array.from({ length: 220 }, (_, index) => {
    const price = 100 + (index * 13 % 41);
    return { time: from + index * 5, open: price, high: price + 2, low: price - 2, close: price + 1 };
  });
  const marketFixture = path.join(stateRoot, "market.json");
  const secrets = path.join(stateRoot, "secret");
  const raw = store.get(store.write({ broker: "TEST", symbol: "PAUSE", timeframe: "5S", candles: rows.slice(0, 211) }).id);
  const other = store.get(store.write({ broker: "TEST", symbol: "OTHER", timeframe: "5S", candles: rows.slice(0, 211) }).id);
  const cursor = file => ({ id: file.id, chartId: file.chartId, lastCandleTime: file.to, baseSha256: file.metadata.dataSha256 });
  const [original, sidecar] = await Promise.all([fs.readFile(raw.dataPath), fs.readFile(raw.metaPath)]);
  const request = { id: raw.id, chartId: raw.chartId, tabId: "manual-apply-tab", direction: "bullish",
    timeframe: 30, chartTimeframe: 30, from, to: raw.to, blueLines: true, liveSession: true, manualApply: true,
    rawSha256: raw.metadata.dataSha256 };
  let server;
  try {
    await fs.mkdir(secrets);
    await fs.writeFile(path.join(secrets, "faraz-session.dpapi.json"), JSON.stringify({ format: "clear-text",
      "x-access-token": "test-token", farazSession: "test-session", storageState: { cookies: [], origins: [] } }));
    await fs.writeFile(marketFixture, JSON.stringify(rows));
    server = await launch(stateRoot, marketFixture, raw.dataPath);
    const waitFor = async (condition, message) => {
      const deadline = Date.now() + 10_000;
      while (!(await condition())) {
        assert.ok(Date.now() < deadline, message);
        await new Promise(resolve => setTimeout(resolve, 20));
      }
    };

    await server.marketGate("PUT");
    const inFlight = server.update({ ...cursor(raw), phase: "latest" });
    inFlight.catch(() => {});
    await waitFor(async () => (await server.marketGate()).requests === 1, "The other client's FARAZ fetch did not start");
    const apply = server.post("", request);
    apply.catch(() => {});
    const paused = await inFlight;
    assert.equal(paused.status, 409);
    assert.equal((await paused.json()).code, "RAW_APPLY_PAUSED");
    await waitFor(async () => (await server.rawReadGate()).reads === 1, "Apply did not reach RAW capture");
    assert.deepEqual(await server.marketGate(), { requests: 1, cancelled: 1 });
    for (const options of [{ phase: "latest" }, { phase: "recent", previousTail: raw.to - 5 }, { verifyAll: true }]) {
      const response = await readRealtimeUpdate(await server.update({ ...cursor(raw), ...options }, { Accept: "application/x-ndjson" }));
      assert.equal(response.status, 409);
      assert.equal(response.result.code, "RAW_APPLY_PAUSED");
    }
    assert.deepEqual(await server.marketGate(), { requests: 1, cancelled: 1 });
    assert.equal((await server.update({ ...cursor(other), phase: "latest" })).status, 200);
    assert.deepEqual(await fs.readFile(raw.dataPath), original);
    assert.deepEqual(await fs.readFile(raw.metaPath), sidecar);

    await server.rawReadGate("POST");
    const applied = await apply;
    await indicator(applied);
    const sessionId = applied.headers.get("X-QG-Live-Session");
    const proof = JSON.parse(applied.headers.get("X-QG-Live-Proof"));
    assert.ok(sessionId);
    assert.equal(proof.rawSha256, raw.metadata.dataSha256);

    await server.rawReadGate("PUT");
    const cancel = new AbortController();
    const abandoned = server.post("", request, cancel.signal);
    const rejected = assert.rejects(abandoned, { name: "AbortError" });
    await waitFor(async () => (await server.rawReadGate()).reads === 2, "The second Apply did not pause the RAW");
    cancel.abort();
    await rejected;
    await waitFor(async () => (await server.rawReadGate()).cancelled === 1, "The cancelled Apply did not stop reading RAW");

    let updated;
    await waitFor(async () => {
      const response = await server.update({ ...cursor(raw), phase: "latest" });
      updated = await response.json();
      if (updated.code === "RAW_APPLY_PAUSED") return false;
      assert.equal(response.status, 200, JSON.stringify(updated));
      return true;
    }, "RAW catch-up stayed paused after cancellation");
    assert.deepEqual(updated.candles, rows.slice(211));
    const stale = await server.post("", request);
    assert.equal(stale.status, 409);
    assert.equal((await stale.json()).code, "RAW_APPLY_STALE");
    const continued = await server.post("/continue", {
      id: updated.file.id, chartId: raw.chartId, tabId: request.tabId, sessionId, proof,
      rawSha256: updated.file.metadata.dataSha256,
    });
    const result = await indicator(continued);
    assert.equal(continued.headers.get("X-QG-Live-Session"), null, "Catch-up must reuse the Apply worker");
    assert.deepEqual(result, await indicator(await server.post("", {
      ...request, id: updated.file.id, rawSha256: updated.file.metadata.dataSha256,
      to: Math.floor(updated.file.to / 30) * 30, liveSession: false,
    })));
  } finally {
    if (server) {
      await server.rawReadGate("POST");
      await server.stop();
    }
    assert.equal(path.dirname(stateRoot), directory);
    await fs.rm(stateRoot, { recursive: true, force: true });
  }
});

test("a confirmed realtime append continues in the same worker and matches a fresh Apply", {
  skip: process.platform !== "win32" && "Selected-range Engine input uses Windows named pipes",
  timeout: 45_000,
}, async () => {
  const directory = path.resolve(chart, "state", "tmp");
  await fs.mkdir(directory, { recursive: true });
  const stateRoot = await fs.mkdtemp(path.join(directory, "live-append-test-"));
  const store = createRawResourceStore({ rootDir: path.join(stateRoot, "data", "raw") });
  const first = Math.floor(Date.now() / 30_000) * 30 - 1_200;
  const rows = Array.from({ length: 220 }, (_, index) => {
    const price = 100 + (index * 13 % 41);
    return { time: first + index * 5, open: price, high: price + 2, low: price - 2, close: price + 1 };
  });
  const marketFixture = path.join(stateRoot, "market.json");
  const secrets = path.join(stateRoot, "secret");
  await fs.mkdir(secrets);
  await fs.writeFile(path.join(secrets, "faraz-session.dpapi.json"), JSON.stringify({ format: "clear-text",
    "x-access-token": "test-token", farazSession: "test-session", storageState: { cookies: [], origins: [] } }));
  await fs.writeFile(marketFixture, JSON.stringify(rows));
  const raw = store.get(store.write({ broker: "TEST", symbol: "APPEND", timeframe: "5S", candles: rows.slice(0, 215) }).id);
  const request = { id: raw.id, chartId: raw.chartId, tabId: "realtime-append-tab", direction: "bullish",
    timeframe: 30, chartTimeframe: 30, from: first, to: Math.floor(raw.to / 30) * 30, blueLines: true };
  let server;
  try {
    server = await launch(stateRoot, marketFixture, "", 0, chart, true);
    const pendingSeed = server.post("", { ...request, liveSession: true });
    pendingSeed.catch(() => {});
    const readDeadline = Date.now() + 10_000;
    while ((await server.rawReadGate()).reads < 1) {
      assert.ok(Date.now() < readDeadline, "Apply did not pin the input before starting Python");
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    let response, updated;
    try {
      response = await server.update({ id: raw.id, chartId: raw.chartId, lastCandleTime: raw.to,
        baseSha256: raw.metadata.dataSha256, phase: "latest" });
      updated = await response.json();
      assert.notEqual(updated.file?.id, raw.id);
      await assert.rejects(fs.stat(raw.dataPath), { code: "ENOENT" });
    } finally {
      await server.rawReadGate("POST");
    }
    const seed = await pendingSeed;
    await indicator(seed);
    const sessionId = seed.headers.get("X-QG-Live-Session");
    const proof = JSON.parse(seed.headers.get("X-QG-Live-Proof"));
    assert.ok(sessionId && proof);
    assert.equal(proof.rawSha256, raw.metadata.dataSha256);
    assert.equal(response.status, 200, JSON.stringify(updated));
    assert.equal(updated.supportsRecentVerification, true);
    assert.deepEqual(updated.candles, rows.slice(215));
    const replayResponse = await server.update({ id: raw.id, chartId: raw.chartId, lastCandleTime: raw.to,
      baseSha256: raw.metadata.dataSha256, phase: "replay" });
    const replayed = await replayResponse.json();
    assert.equal(replayResponse.status, 200, JSON.stringify(replayed));
    assert.deepEqual(replayed.candles, updated.candles);
    assert.equal(replayed.file.metadata.dataSha256, updated.file.metadata.dataSha256);
    const cacheQuery = new URLSearchParams({ id: raw.id, chartId: raw.chartId,
      chartTimeframe: request.chartTimeframe, tabId: request.tabId, cacheId: seed.headers.get("X-QG-Cache-Id") });
    const afterRename = await fetch(`${server.origin}/api/reactions/cached?${cacheQuery}`);
    assert.equal(afterRename.status, 200, "A concurrent RAW rename must not hide a saved calculation");
    const restored = await afterRename.json();
    assert.equal(restored.proof.cacheId, cacheQuery.get("cacheId"));
    assert.equal(restored.proof.rawSha256, raw.metadata.dataSha256);
    const recentResponse = await server.update({ id: replayed.file.id, chartId: raw.chartId,
      lastCandleTime: replayed.file.to, baseSha256: replayed.file.metadata.dataSha256, phase: "recent", previousTail: raw.to });
    const recent = await recentResponse.json();
    assert.equal(recentResponse.status, 200, JSON.stringify(recent));
    assert.equal(recent.verification.checkedCount, rows.length - 1);
    assert.deepEqual(recent.corrections, []);
    assert.equal(recent.file.metadata.dataSha256, replayed.file.metadata.dataSha256);
    const requestId = "verified-realtime-progress";
    const progressResponse = await server.progress(requestId);
    const [continued, events] = await Promise.all([
      server.post("/continue", { id: replayed.file.id, chartId: raw.chartId, tabId: request.tabId, sessionId, proof, requestId }),
      indicatorProgress(progressResponse),
    ]);
    const actual = await indicator(continued);
    assert.equal(continued.headers.get("X-QG-Live-Session"), null, "A successful append must reuse its worker");
    assert.equal(events.at(-1).status, "finished");
    assert.ok(events.some(event => event.status === "started" && event.label === "Reaction geometry • Bullish"));
    const completed = events.filter(event => event.completedStages !== undefined);
    assert.deepEqual(completed.map(event => event.completedStages), [1, 2, 3, 4, 5]);
    assert.ok(completed.every(event => event.totalStages === 6));
    const expected = await indicator(await server.post("", { ...request, id: updated.file.id, to: Math.floor(updated.file.to / 30) * 30 }));
    assert.deepEqual(actual, expected);
    const restoredTab = "append-restored-tab";
    cacheQuery.set("tabId", restoredTab);
    const resumedCache = await (await fetch(`${server.origin}/api/reactions/cached?${cacheQuery}`)).json();
    const resumeId = "verified-realtime-resume";
    const resumeProgress = await server.progress(resumeId);
    const [resumedCalculation, resumeEvents] = await Promise.all([
      server.post("/continue", { id: replayed.file.id, chartId: raw.chartId, tabId: restoredTab,
        proof: resumedCache.proof, requestId: resumeId }),
      indicatorProgress(resumeProgress),
    ]);
    assert.deepEqual(await indicator(resumedCalculation), expected);
    assert.ok(resumedCalculation.headers.get("X-QG-Live-Session"));
    assert.notEqual(resumedCalculation.headers.get("X-QG-Live-Session"), sessionId);
    assert.ok(resumeEvents.some(event => event.label === "Recover live Engine checkpoint"));
    assert.ok(resumeEvents.every(event => event.label !== "Load Reaction engine"), "Recovery must reuse the verified native checkpoints");
    const reportId = continued.headers.get("X-QG-Calculation-Id");
    const report = await server.getReport(reportId);
    const review = await report.json();
    assert.equal(report.status, 200);
    assert.equal(review.snapshot.calculation.calculationId, reportId);
    const [liveTiming] = review.snapshot.reportTiming.live;
    assert.equal(liveTiming.id, reportId);
    assert.ok(liveTiming.elapsedMs >= liveTiming.durationMs);
    assert.equal(continued.headers.get("X-QG-Live-Elapsed-Ms"), liveTiming.elapsedMs.toFixed(2));
    const { timings, ...reviewed } = review.payload;
    assert.deepEqual(reviewed, actual);

    const requestForTab = { id: updated.file.id, chartId: raw.chartId, tabId: request.tabId, sessionId, proof,
      rawSha256: updated.file.metadata.dataSha256 };
    const current = store.get(updated.file.id);
    const repaired = await store.appendLatest(current, [], 5, store.version(current.id), new AbortController().signal,
      { corrections: [{ ...rows[25], close: rows[25].open }] });
    assert.equal(repaired.id, current.id);
    assert.notEqual(repaired.metadata.dataSha256, requestForTab.rawSha256);
    const superseded = await server.post("/continue", { ...requestForTab, requestId: "superseded-tab-snapshot" });
    assert.equal(superseded.status, 409);
    assert.equal((await superseded.json()).code, "RAW_SNAPSHOT_SUPERSEDED");
    const syncHeaders = { "X-QG-Realtime-Sync": "1" };
    const browserSync = await server.post("/continue", requestForTab, undefined, syncHeaders);
    assert.equal(browserSync.status, 200);
    assert.equal(browserSync.headers.get("X-QG-Realtime-Sync"), "1");
    assert.equal((await browserSync.json()).code, "RAW_SNAPSHOT_SUPERSEDED");
    const advanced = await indicator(await server.post("/continue", {
      ...requestForTab, rawSha256: repaired.metadata.dataSha256,
      proof: JSON.parse(continued.headers.get("X-QG-Live-Proof")),
    }));
    assert.deepEqual(advanced, await indicator(await server.post("", {
      ...request, id: repaired.id, to: Math.floor(repaired.to / 30) * 30,
    })));
    const journal = await (await fetch(`${server.origin}/api/error-journal`)).json();
    assert.ok(!journal.entries.some(entry => entry.requestId === "superseded-tab-snapshot"));

    const repairRange = { ...request, id: repaired.id, from: first + 30,
      to: Math.floor(repaired.to / 30) * 30 };
    const expectedRepair = await indicator(await server.post("", repairRange));
    const priorReads = (await server.rawReadGate("PUT")).reads;
    const rebuilding = server.post("", { ...repairRange, liveSession: true,
      rawSha256: repaired.metadata.dataSha256 }, undefined, syncHeaders);
    rebuilding.catch(() => {});
    const cursor = { id: repaired.id, chartId: repaired.chartId, lastCandleTime: repaired.to,
      baseSha256: repaired.metadata.dataSha256 };
    const streamHeaders = { Accept: "application/x-ndjson" };
    const nextCandle = { ...rows.at(-1), time: repaired.to + 5 };
    let updatedCursor;
    try {
      const deadline = Date.now() + 10_000;
      while ((await server.rawReadGate()).reads === priorReads) {
        assert.ok(Date.now() < deadline, "The automatic repair did not start");
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      const competing = await server.update({ ...cursor, phase: "recent", previousTail: raw.to }, streamHeaders);
      assert.equal(competing.status, 200);
      const deferred = await readRealtimeUpdate(competing);
      assert.equal(deferred.status, 409);
      assert.equal(deferred.result.code, "RAW_HISTORY_REPAIR");
      await fs.writeFile(marketFixture, JSON.stringify([...rows, nextCandle]));
      const latest = await readRealtimeUpdate(await server.update({ ...cursor, phase: "latest" }, streamHeaders));
      assert.equal(latest.status, 200);
      assert.deepEqual(latest.result.candles, [nextCandle]);
      updatedCursor = { ...cursor, id: latest.result.file.id, lastCandleTime: nextCandle.time,
        baseSha256: latest.result.file.metadata.dataSha256 };
    } finally {
      await server.rawReadGate("POST");
    }
    const rebuilt = await indicator(await rebuilding);
    assert.deepEqual(rebuilt, expectedRepair);
    const resumed = await server.update({ ...updatedCursor, phase: "recent", previousTail: raw.to }, streamHeaders);
    assert.equal((await readRealtimeUpdate(resumed)).status, 200);
  } finally {
    if (server) await server.stop();
    assert.equal(path.dirname(stateRoot), directory);
    await fs.rm(stateRoot, { recursive: true, force: true });
  }
});
