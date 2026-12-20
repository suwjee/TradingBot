import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test, { after, before } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const root = fileURLToPath(new URL("../../", import.meta.url));
const executablePath = [process.env.TRADINGBOT_TEST_CHROMIUM, "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find(candidate => candidate && existsSync(candidate));
const options = { skip: !executablePath && "Chromium or Edge is required", timeout: 45_000 };
let server, browser, origin;

before(async () => {
  if (!executablePath) return;
  server = await createServer({ root, configFile: false, optimizeDeps: { noDiscovery: true },
    server: { host: "127.0.0.1", port: 0, ws: false, watch: null } });
  await server.listen();
  origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ executablePath });
});

after(async () => {
  await browser?.close();
  await server?.close();
});

async function fixture(t, time, mount, settings = {}) {
  const page = await browser.newPage({ timezoneId: "UTC", ...settings });
  t.after(() => page.close());
  const at = new Date(time);
  await page.clock.install({ time: at.getTime() - 10_000 });
  await page.clock.pauseAt(at);
  await page.route(`${origin}/clock-visuals-test`, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
      <button id="realtimeChartBtn"></button>
      <footer class="statusbar">
        <button id="realtimeFooter"></button>
        <button id="clock" class="status-cluster status-clock" aria-expanded="false">
          <time><span data-clock-date></span> <span data-clock-time></span></time>
        </button>
      </footer>
      <script type="module">
        import { mountMarketClock } from "/src/features/market-clock.js";
        import { mountRealtimeChart } from "/src/features/realtime-chart.js";
        import "/src/styles/tokens.css";
        import "/src/styles/app.css";
        import "/src/styles/realtime-chart.css";
        ${mount}
      </script>`,
  }));
  await page.goto(`${origin}/clock-visuals-test`);
  return page;
}

const mountGoldClock = `mountMarketClock({ trigger: document.querySelector("#clock"),
  getInstrument: () => ({ broker: "FOREXCOM", symbol: "XAUUSD" }) });`;

function colorChannels(page, color) {
  return page.evaluate(value => {
    const context = document.createElement("canvas").getContext("2d");
    context.fillStyle = value;
    context.fillRect(0, 0, 1, 1);
    return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
  }, color);
}

test("the market clock pulses green for the five minutes before the DST-adjusted reopen", options, async t => {
  const page = await fixture(t, "2026-03-08T21:54:59.999Z", mountGoldClock);
  const clock = page.locator("#clock");
  assert.equal(await clock.getAttribute("data-market-state"), "closed");
  assert.equal(await clock.evaluate(node => node.getAnimations().length), 0);

  await page.clock.runFor(1);
  const colors = await clock.evaluate(node => {
    const [pulse] = node.getAnimations();
    if (!pulse) return null;
    pulse.pause();
    pulse.currentTime = 0;
    const color = getComputedStyle(node).backgroundColor;
    pulse.currentTime = pulse.effect.getTiming().duration / 2;
    return [color, getComputedStyle(node).backgroundColor];
  });
  assert.ok(colors, "The pulse starts exactly five minutes before reopening");
  assert.notEqual(colors[0], colors[1], "The pulse fades between the tint and gray");
  const [red, green, blue] = await colorChannels(page, colors[0]);
  assert.ok(green - red >= 30 && green > blue, "Reopening uses a distinct green tint");
  assert.equal(await page.locator("[data-market-transition]").textContent(), "Opens in");
  assert.equal(await page.locator("[data-market-remaining]").textContent(), "00:05:00");

  await page.clock.fastForward(299_999);
  assert.equal(await clock.evaluate(node => node.getAnimations().length), 1);
  await page.clock.runFor(1);
  assert.equal(await clock.evaluate(node => node.getAnimations().length), 0);
  assert.equal(await clock.getAttribute("data-market-state"), "open");
  assert.equal(await page.locator("[data-market-next]").count(), 0);
});

test("a holiday close uses a steady red tint for reduced motion and clears it at the boundary", options, async t => {
  const page = await fixture(t, "2026-12-24T18:39:59.999Z", mountGoldClock, { reducedMotion: "reduce" });
  const clock = page.locator("#clock");
  const readStyle = () => clock.evaluate(node => {
    const { color, backgroundColor } = getComputedStyle(node);
    return { color, backgroundColor, animations: node.getAnimations().length };
  });
  const normal = await readStyle();

  await page.clock.runFor(1);
  const warning = await readStyle();
  assert.notEqual(warning.backgroundColor, normal.backgroundColor);
  const [red, green, blue] = await colorChannels(page, warning.backgroundColor);
  assert.ok(red - green >= 30 && red - blue >= 30, "Closing uses a distinct red tint");
  assert.equal(warning.color, normal.color);
  assert.equal(warning.animations, 0);
  assert.equal(await page.locator("[data-market-transition]").textContent(), "Closes in");
  assert.equal(await page.locator("[data-market-remaining]").textContent(), "00:05:00");

  await page.clock.fastForward(300_000);
  assert.equal(await clock.getAttribute("data-market-state"), "closed");
  assert.deepEqual(await readStyle(), normal);
});

test("the compact market clock shows the countdown, switches at reopen, and reveals Tehran time on tap", options, async t => {
  const page = await fixture(t, "2026-03-08T21:59:59Z", mountGoldClock, {
    viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true,
  });
  const button = page.locator("#clock");
  assert.equal(await button.locator("time").isVisible(), false);
  assert.equal(await button.locator("[data-market-clock-label]").innerText(), "Opens in");
  assert.equal(await button.locator("[data-market-clock-value]").innerText(), "00:00:01");
  await button.tap();
  const localTime = page.locator("[data-market-local-time]");
  assert.equal(await localTime.innerText(), "2026-03-09 01:29:59");
  assert.equal(await localTime.getAttribute("datetime"), "2026-03-08T21:59:59.000Z");
  await page.clock.runFor(1_000);
  assert.equal(await button.locator("[data-market-clock-label]").innerText(), "Closes in");
  assert.equal(await localTime.innerText(), "2026-03-09 01:30:00");
});

test("the compact market clock reports Open for continuous spot trading", options, async t => {
  const page = await fixture(t, "2026-03-07T21:59:59Z", `
    mountMarketClock({ trigger: document.querySelector("#clock"),
      getInstrument: () => ({ broker: "COINBASE", symbol: "BTCUSD" }) });
  `, { viewport: { width: 768, height: 1024 }, hasTouch: true, isMobile: true });
  const button = page.locator("#clock");
  assert.equal(await button.locator(".market-clock-compact").innerText(), "Open");
  await button.tap();
  assert.equal(await page.locator("[data-market-transition]").innerText(), "24/7 trading");
  assert.equal(await page.locator("[data-market-local-time]").innerText(), "2026-03-08 01:29:59");
});

const mountFiveSecondPoll = `
  window.polls = [];
  mountRealtimeChart({
    trigger: document.querySelector("#realtimeChartBtn"),
    footerTrigger: document.querySelector("#realtimeFooter"),
    getChartId: () => "fixture",
    getSourceTimeframeSeconds: () => 5,
    getPreferences: () => ({ intervalMs: 5000 }),
    runUpdate: ({ verifyAll }) => {
      if (verifyAll) return "";
      window.polls.push(Date.now());
      return new Promise(resolve => { window.completePoll = resolve; });
    },
  });`;

function ringAngle(page) {
  return page.locator(".realtime-chart-icon").first().evaluate(node => {
    const gradient = getComputedStyle(node, "::before").backgroundImage;
    return Number(gradient.match(/([\d.]+)deg\b/)?.[1]);
  });
}

test("the polling ring sweeps between scheduler ticks and snaps to the next countdown after a poll", options, async t => {
  const page = await fixture(t, "2026-03-08T22:00:00Z", mountFiveSecondPoll);
  const angleAtStart = await ringAngle(page);
  await page.clock.runFor(250);
  const midTickAngle = await ringAngle(page);
  assert.ok(midTickAngle > angleAtStart + 10 && midTickAngle < angleAtStart + 20);
  assert.deepEqual(await page.evaluate(() => window.polls), []);

  await page.clock.runFor(1750);
  assert.equal(await ringAngle(page), 360, "The ring is full throughout the active poll");
  assert.deepEqual(await page.evaluate(() => window.polls), [Date.parse("2026-03-08T22:00:02Z")]);
  await page.evaluate(() => window.completePoll({}));
  assert.equal(await ringAngle(page), 0, "Finishing the poll resets directly to the new countdown");
  await page.clock.runFor(250);
  assert.ok(await ringAngle(page) > 10 && await ringAngle(page) < 20);
});

test("Next Verify All displays a live day, hour, minute and second countdown in market standby", options, async t => {
  const page = await fixture(t, "2026-03-07T06:31:52Z", `
    mountRealtimeChart({
      trigger: document.querySelector("#realtimeChartBtn"),
      footerTrigger: document.querySelector("#realtimeFooter"),
      getChartId: () => "fixture",
      getInstrument: () => ({ broker: "FOREXCOM", symbol: "XAUUSD" }),
      getSourceTimeframeSeconds: () => 5,
      getPreferences: () => ({ enabled: true, intervalMs: 5000 }),
      runUpdate: () => "",
    });`);
  await page.locator("#realtimeChartBtn").click();
  const timer = page.locator("[data-verify-countdown]");
  const readSeconds = async () => {
    const text = await timer.innerText();
    const parts = /^(\d+)d (\d+)h (\d+)m (\d+)s$/.exec(text);
    assert.ok(parts, text);
    const [, days, hours, minutes, seconds] = parts.map(Number);
    return days * 86_400 + hours * 3600 + minutes * 60 + seconds;
  };
  const before = await readSeconds();
  await page.clock.runFor(1000);
  assert.equal(await readSeconds(), before - 1);
  await page.mouse.click(1000, 600);
  assert.equal(await page.locator("#realtimeChartPopup").isVisible(), false);
});

test("the reduced-motion ring keeps its discrete updates and the original polling deadline", options, async t => {
  const page = await fixture(t, "2026-03-08T22:00:00Z", mountFiveSecondPoll, { reducedMotion: "reduce" });
  const angleAtStart = await ringAngle(page);
  await page.clock.runFor(250);
  assert.equal(await ringAngle(page), angleAtStart);
  await page.clock.runFor(1750);
  assert.deepEqual(await page.evaluate(() => window.polls), [Date.parse("2026-03-08T22:00:02Z")]);
  assert.equal(await ringAngle(page), 360);
});

test("market standby replaces the filling ring with a gray slashed polling icon", options, async t => {
  const page = await fixture(t, "2026-11-20T22:04:59.999Z", `
    mountRealtimeChart({
      trigger: document.querySelector("#realtimeChartBtn"),
      footerTrigger: document.querySelector("#realtimeFooter"),
      getChartId: () => "fixture",
      getInstrument: () => ({ broker: "FOREXCOM", symbol: "XAUUSD" }),
      getSourceTimeframeSeconds: () => 5,
      getPreferences: () => ({ enabled: true, intervalMs: 5000 }),
      runUpdate: () => "",
    });`);
  const control = page.locator("#realtimeChartBtn");
  assert.match(await control.getAttribute("class"), /\bis-live\b/);
  await page.clock.runFor(1);
  assert.equal(await control.getAttribute("aria-label"), "Real-time Chart · Standby (market closed)");
  assert.doesNotMatch(await control.getAttribute("class"), /\bis-live\b/);
  const styles = await control.locator(".realtime-chart-icon").evaluate(node => {
    const { color } = getComputedStyle(node);
    const { transform, backgroundImage } = getComputedStyle(node, "::before");
    const reference = document.createElement("span");
    reference.style.color = "var(--ui-text-muted)";
    node.append(reference);
    const muted = getComputedStyle(reference).color;
    reference.remove();
    return { color, muted, transform, backgroundImage };
  });
  assert.equal(styles.color, styles.muted);
  assert.equal(styles.backgroundImage, "none");
  assert.notEqual(styles.transform, "none");
});
