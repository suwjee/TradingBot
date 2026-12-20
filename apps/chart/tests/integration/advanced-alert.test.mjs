import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { formatTehranTimestamp } from "../../src/ui/symbol-format.js";

const root = fileURLToPath(new URL("../../", import.meta.url));
const executablePath = [process.env.TRADINGBOT_TEST_CHROMIUM,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"]
  .find(candidate => candidate && existsSync(candidate));

test("Advanced Alert edits grouped behaviors and validates explicit operators on desktop and compact screens", {
  skip: !executablePath && "Chromium or Edge is required", timeout: 90_000,
}, async () => {
  const tmp = path.join(root, "state", "tmp");
  await fs.mkdir(tmp, { recursive: true });
  const stateRoot = await fs.mkdtemp(path.join(tmp, "tradingbot-advanced-alert-"));
  const previous = process.env.TRADINGBOT_LOCAL_STATE_ROOT;
  process.env.TRADINGBOT_LOCAL_STATE_ROOT = stateRoot;
  let server, browser;
  try {
    server = await createServer({ root, configFile: path.join(root, "vite.config.js"), configLoader: "native",
      cacheDir: path.join(stateRoot, "vite-cache"), server: { host: "127.0.0.1", port: 0, ws: false } });
    await server.listen();
    const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
    browser = await chromium.launch({ executablePath, headless: true });
    for (const viewport of [{ width: 1440, height: 900 }, { width: 1024, height: 768 }, { width: 768, height: 1024 }, { width: 375, height: 812 }]) {
      const mobile = viewport.width < 600;
      const context = await browser.newContext({ viewport, hasTouch: mobile, isMobile: mobile, deviceScaleFactor: 1,
        userAgent: mobile ? "Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36" : undefined,
        reducedMotion: "reduce" });
      await context.route(/^https:\/\/fonts\./, route => route.abort());
      const page = await context.newPage();
      if (viewport.width === 1440) await page.addInitScript(() => {
        window.alertAudio = [];
        window.alertDesktop = [];
        window.Notification = class {
          static permission = "granted";
          constructor(title, options) { window.alertDesktop.push({ title, body: options.body }); }
        };
        window.AudioContext = class {
          state = "running";
          currentTime = 10;
          sampleRate = 8000;
          destination = {};
          createBuffer(_channels, length) {
            const samples = new Float32Array(length);
            return { sampleRate: this.sampleRate, getChannelData: () => samples };
          }
          createGain() { return { gain: { value: 1 }, connect() {}, disconnect() {} }; }
          createBufferSource() {
            const trace = { stops: [] };
            const source = { connect() {}, disconnect() {}, start() {}, stop(time) { trace.stops.push(time ?? null); } };
            trace.end = () => source.onended();
            window.alertAudio.push(trace);
            return source;
          }
        };
      });
      page.setDefaultTimeout(10_000);
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      const chartId = "d8b9d091-945f-4a8d-8a1a-52e7ff93a1a7", otherId = "11111111-1111-4111-8111-111111111111";
      const cacheId = "a".repeat(32), newerCacheId = "c".repeat(32);
      let editorCatalog = false;
      const charts = [{ chartId, id: "RAW/a.json", broker: "FOREXCOM", symbol: "XAUUSD", timeframe: "5S",
        updatedAt: "2026-12-18 17:00:00 Asia/Tehran" },
      { chartId: otherId, id: "RAW/b.json", broker: "FOREXCOM", symbol: "XAUUSD", timeframe: "5S",
        updatedAt: "2026-12-18T14:00:00Z" }];
      const caches = [{ chartId, cacheId, name: "FOREXCOM:XAUUSD D8B9D091", direction: "bullish", timeframe: 30, chartTimeframe: 5,
        from: 1797600000, to: 1797600300, currentSourceFile: "RAW/a.json", calculatedAt: "2026-12-18T14:00:00Z" },
      { chartId: otherId, cacheId: "b".repeat(32), name: "Other cache", direction: "bearish", timeframe: 30, chartTimeframe: 5,
        from: 1797600000, to: 1797600300, currentSourceFile: "RAW/b.json", calculatedAt: "2026-12-18T16:00:00Z" },
      { chartId, cacheId: newerCacheId, name: "Newer cache with earlier data", direction: "bearish", timeframe: 30, chartTimeframe: 5,
        from: 1797600000, to: 1797600200, currentSourceFile: "RAW/a.json", calculatedAt: "2026-12-18T15:00:00Z" }];
      await page.route("**/api/symbols", route => editorCatalog ? route.fulfill({ json: charts }) : route.continue());
      await page.route("**/api/reactions/caches", route => route.fulfill({ json: { entries: caches } }));
      await page.goto(`${origin}/advance-alert?chartId=old&tf=30`);
      await page.waitForURL("**/advanced-alert");
      assert.equal(await page.locator("[data-behavior-filter], [data-state-select], .alert-layout").count(), 0);
      assert.equal(await page.locator(".alert-dashboard").evaluate(element =>
        element.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }))), true);
      editorCatalog = true;
      await page.getByRole("button", { name: "New rule" }).click();
      const editorDialog = page.locator(".alert-editor-dialog");
      assert.equal(await page.getByRole("dialog", { name: "New rule" }).isVisible(), true);
      const editorBounds = async () => Promise.all([
        editorDialog.boundingBox(), editorDialog.locator(".alert-editor-body").boundingBox(), editorDialog.locator("footer").boundingBox(),
      ]);
      const generalBounds = await editorBounds();
      assert.ok(generalBounds[0].y >= 8);
      assert.ok(generalBounds[0].height >= viewport.height * .90);
      assert.ok(Math.abs((viewport.height - generalBounds[0].height) / 2 - generalBounds[0].y) <= 1);
      const tabs = await editorDialog.locator("[data-editor-tab]").evaluateAll(buttons =>
        buttons.map(button => [button.clientWidth, button.clientHeight]));
      assert.ok(tabs.every(([width, height]) => Math.abs(width - tabs[0][0]) <= 1 && height === tabs[0][1]));
      assert.equal(await page.getByText("Select AND or OR between steps.", { exact: false }).count(), 0);
      await page.getByRole("textbox", { name: "Rule name" }).fill(`Rule ${viewport.width}`);
      await page.locator('[data-picker="chart"] summary[aria-disabled="false"]').click();
      assert.deepEqual(await page.locator('[data-pick="chart"]').evaluateAll(buttons => buttons.map(button => button.dataset.value)), [otherId, chartId]);
      await page.locator('[data-pick="chart"]').filter({ hasText: "D8B9D091" }).click();
      assert.equal(await page.locator('[data-picker="chart"] [data-picker-value]').textContent(), "D8B9D091");
      await page.locator('[name="timeframe"]').selectOption("30");
      await page.locator('[data-picker="cache"] summary').click();
      assert.deepEqual(await page.locator('[data-pick="cache"]').evaluateAll(buttons => buttons.map(button => button.dataset.value)), [newerCacheId, cacheId]);
      await page.locator(`[data-pick="cache"][data-value="${cacheId}"]`).click();
      assert.equal(await page.locator('[data-picker="cache"] [data-picker-value]').textContent(), cacheId);
      if (process.env.TRADINGBOT_ALERT_CAPTURE && viewport.width === 1440)
        await page.screenshot({ path: path.join(process.env.TRADINGBOT_ALERT_CAPTURE, "advanced-alert-general.png") });
      await page.locator('[data-action="next"]').click();
      assert.deepEqual(await editorBounds(), generalBounds);
      const first = page.locator('[data-step="0"]');
      const field = (row, name) => row.locator(`[data-step-field="${name}"]`);
      assert.deepEqual(await field(first, "behavior").locator("optgroup").evaluateAll(groups => groups.map(group => [group.label,
        [...group.querySelectorAll("option")].map(option => option.value)])), [
        ["Foundation", ["a", "s", "e", "order-audit"]], ["Secondary", ["stopall"]],
        ["PH-PL", ["ph", "pl", "change-direction"]], ["Etc...", ["active-liquidity"]],
      ]);
      await field(first, "behavior").selectOption("a");
      assert.equal(await field(first, "verdict").isVisible(), false);
      assert.equal(await field(first, "action").evaluate(input => input.required), true);
      await field(first, "behavior").selectOption("stopall");
      assert.equal(await field(first, "na").isVisible(), true);
      assert.equal(await field(first, "na").locator('option[value=""]').textContent(), "Any");
      await field(first, "behavior").selectOption("e");
      assert.equal(await field(first, "na").isVisible(), false);
      assert.equal(await field(first, "number").inputValue(), "");
      assert.equal(await field(first, "number").getAttribute("placeholder"), "Any");
      for (const name of ["direction", "verdict", "family"]) {
        assert.equal(await field(first, name).locator('option[value=""]').textContent(), "Any");
        assert.equal(await field(first, name).inputValue(), "");
      }
      const fieldLayout = await first.locator(".alert-step-fields").evaluate(row => ({
        tops: [...row.querySelectorAll("label:not([hidden]) :is(select, input)")].map(input => input.getBoundingClientRect().top),
        scrollWidth: row.scrollWidth, clientWidth: row.clientWidth,
      }));
      assert.equal(fieldLayout.tops.length, 6);
      assert.ok(fieldLayout.tops.every(top => Math.abs(top - fieldLayout.tops[0]) < 1), `Fields must be on one row at ${viewport.width}px`);
      if (mobile) assert.ok(fieldLayout.scrollWidth > fieldLayout.clientWidth, "Compact rows must scroll within the step");
      else if (viewport.width >= 1024) assert.ok(fieldLayout.scrollWidth <= fieldLayout.clientWidth + 1, `Fields should fit at ${viewport.width}px`);
      await field(first, "direction").selectOption("bullish");
      await field(first, "action").selectOption("stop");
      await field(first, "family").selectOption("red");
      await field(first, "verdict").selectOption("F");
      await field(first, "number").fill("2");
      if (mobile) {
        await field(first, "number").scrollIntoViewIfNeeded();
        const reachable = await field(first, "number").evaluate(input => {
          const row = input.closest(".alert-step-fields");
          const bounds = input.getBoundingClientRect();
          const container = row.getBoundingClientRect();
          return row.scrollLeft > 0 && bounds.left >= container.left - 1 && bounds.right <= container.right + 1;
        });
        assert.ok(reachable, "The last field must be reachable inside the scrollable row");
      }
      await page.getByRole("button", { name: "Add step" }).click();
      const second = page.locator('[data-step="1"]');
      await field(second, "behavior").selectOption("a");
      await field(second, "direction").selectOption("bullish");
      await field(second, "behavior").selectOption("change-direction");
      assert.equal(await field(second, "direction").isVisible(), false);
      assert.equal(await field(second, "direction").isDisabled(), true);
      assert.equal(await field(second, "action").isVisible(), false);
      assert.equal(await field(second, "verdict").isVisible(), false);
      assert.equal(await field(second, "changeTo").evaluate(input => input.required), true);
      assert.deepEqual(await second.locator("label:not([hidden]) [data-step-field]").evaluateAll(fields => fields.map(input => input.dataset.stepField)), ["behavior", "changeTo"]);
      const save = page.getByRole("button", { name: "Save rule" });
      await page.locator('[data-action="next"]').click();
      assert.equal(await second.locator('[data-step-operator="0"]:checked').count(), 0);
      assert.equal(await page.locator("[data-editor]").isVisible(), true);
      await second.locator(".alert-operator-options label").filter({ hasText: "OR" }).click();
      await page.locator('[data-action="next"]').click();
      assert.equal(await page.locator("[data-editor]").isVisible(), true);
      await field(second, "changeTo").selectOption("bearish");
      assert.equal(await page.locator(".alert-scroll").evaluate(element => element.scrollWidth <= element.clientWidth + 1), true);
      if (process.env.TRADINGBOT_ALERT_CAPTURE) {
        await first.locator(".alert-step-fields").evaluate(element => { element.scrollLeft = 0; });
        await page.locator(".alert-editor-dialog .alert-dialog-body").evaluate(element => { element.scrollTop = 0; });
        await page.screenshot({ path: path.join(process.env.TRADINGBOT_ALERT_CAPTURE, `advanced-alert-editor-${viewport.width}.png`) });
      }
      await page.locator('[data-action="next"]').click();
      const desktop = editorDialog.getByRole("checkbox", { name: "Desktop", exact: true });
      const alarm = editorDialog.getByRole("checkbox", { name: "Alarm", exact: true });
      assert.equal(await desktop.isChecked(), true);
      await desktop.uncheck();
      assert.equal(await desktop.isChecked(), false);
      await desktop.check();
      for (const name of ["Telegram", "Email", "SMS", "Voice"]) {
        const channel = editorDialog.getByRole("checkbox", { name, exact: true });
        assert.equal(await channel.isDisabled(), true);
        assert.equal(await channel.isChecked(), false);
      }
      await alarm.uncheck();
      assert.equal(await editorDialog.getByLabel("Alarm sound").isDisabled(), true);
      await alarm.check();
      await editorDialog.getByLabel("Alarm sound").selectOption("beacon");
      await editorDialog.getByLabel("Duration in seconds").fill("12");
      await editorDialog.locator('[name="playback"]').selectOption("unlimited");
      assert.equal(await editorDialog.getByLabel("Duration in seconds").isDisabled(), true);
      await editorDialog.locator('[name="playback"]').selectOption("timed");
      assert.equal(await editorDialog.getByLabel("Duration in seconds").inputValue(), "12");
      const message = "بررسی سیگنال\nInspect the confirmed reversal.";
      await editorDialog.getByLabel("Message", { exact: true }).fill(message);
      if (mobile) {
        await desktop.uncheck();
        await editorDialog.locator('[name="playback"]').selectOption("unlimited");
      }
      if (viewport.width === 1440) {
        await editorDialog.getByRole("button", { name: "Preview sound" }).click();
        await editorDialog.getByRole("button", { name: "Stop preview" }).click();
        assert.deepEqual(await page.evaluate(() => window.alertAudio.at(-1).stops), [13, null]);
      }
      assert.deepEqual(await editorBounds(), generalBounds);
      if (process.env.TRADINGBOT_ALERT_CAPTURE && (viewport.width === 1440 || mobile))
        await page.screenshot({ path: path.join(process.env.TRADINGBOT_ALERT_CAPTURE, `advanced-alert-notifications-${viewport.width}.png`) });
      const beforeSave = Date.now();
      await save.click();
      editorCatalog = false;
      await page.locator("[data-editor]").waitFor({ state: "hidden" });
      const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("qg:alert-rules:v1")));
      const saved = stored.find(rule => rule.name === `Rule ${viewport.width}`);
      assert.ok(saved.activatedAt >= beforeSave && saved.activatedAt <= Date.now());
      assert.deepEqual(saved.operators, ["OR"]);
      assert.deepEqual(saved.scope, { chartId, cacheId, timeframe: 30, chartTimeframe: 5, chartName: "FOREXCOM:XAUUSD", direction: "bullish" });
      assert.equal(saved.steps[0].number, 2);
      assert.equal(saved.steps[0].family, "red");
      assert.equal(saved.steps[1].changeTo, "bearish");
      assert.equal(saved.steps[1].direction, "");
      assert.equal(saved.tone, "beacon");
      assert.equal(saved.playback, mobile ? "unlimited" : "timed");
      assert.equal(saved.desktop, !mobile);
      assert.equal(saved.seconds, 12);
      assert.equal(saved.message, message);
      const response = await page.request.patch(`${origin}/api/workspace-preferences`, { data: { key: "alert-rules", value: stored } });
      assert.equal(response.status(), 200);
      await page.reload();
      const ruleName = `Rule ${viewport.width}`;
      const ruleRow = name => page.locator(".alert-rule-row").filter({ has: page.getByText(name, { exact: true }) });
      await page.getByRole("button", { name: `Edit rule: ${ruleName}`, exact: true }).waitFor();
      assert.equal(await ruleRow(ruleName).locator(".alert-rule-description").count(), 0);
      assert.doesNotMatch(await ruleRow(ruleName).textContent(), /FOREXCOM|D8B9D091|Chart ID|Cache ID/);
      assert.deepEqual(await ruleRow(ruleName).locator(".alert-rule-step-list li > span").allTextContents(),
        ["E red 2 bullish (F) Stop", "Change direction to bearish"]);
      assert.equal(await ruleRow(ruleName).locator(".alert-rule-summary > :last-child").getAttribute("class"), "alert-rule-channels");
      editorCatalog = true;
      await page.getByRole("button", { name: `Edit rule: ${ruleName}`, exact: true }).click();
      assert.deepEqual(await editorBounds(), generalBounds);
      await page.locator('[data-editor-tab="2"]').click();
      assert.equal(await editorDialog.getByLabel("Alarm sound").inputValue(), "beacon");
      assert.equal(await editorDialog.getByLabel("Message", { exact: true }).inputValue(), message);
      await page.locator('[data-editor-tab="1"]').click();
      assert.equal(await field(first, "action").inputValue(), "stop");
      assert.equal(await field(second, "changeTo").inputValue(), "bearish");
      assert.equal(await field(second, "direction").isVisible(), false);
      assert.equal(await second.locator('[data-step-operator="0"]:checked').inputValue(), "OR");
      if (viewport.width === 1440) {
        await page.locator('[data-action="add-step"]').evaluate(button => {
          for (let index = 0; index < 12; index += 1) button.click();
        });
        assert.ok(await editorDialog.locator(".alert-editor-body").evaluate(body => body.scrollHeight > body.clientHeight));
        assert.deepEqual(await editorBounds(), generalBounds);
      }
      await page.keyboard.press("Escape");
      await page.locator(".alert-editor-dialog").waitFor({ state: "hidden" });
      const readSavedRule = () => page.evaluate(id => JSON.parse(localStorage.getItem("qg:alert-rules:v1")).find(rule => rule.id === id), saved.id);
      assert.equal((await readSavedRule()).activatedAt, saved.activatedAt, "Cancel leaves the active interval intact.");
      if (viewport.width === 1440) {
        await page.getByRole("button", { name: `Edit rule: ${ruleName}`, exact: true }).click();
        await page.locator('[data-picker="cache"] summary[aria-disabled="false"]').waitFor();
        await page.locator('[data-editor-tab="2"]').click();
        await save.click();
        await editorDialog.waitFor({ state: "hidden" });
        assert.ok((await readSavedRule()).activatedAt > saved.activatedAt, "Saving an existing enabled rule begins a new active interval.");
        await page.getByRole("button", { name: `Rule log: ${ruleName}`, exact: true }).click();
        assert.equal(await page.getByText("No triggers recorded yet", { exact: true }).isVisible(), true);
        await page.getByRole("button", { name: "Close rule log" }).click();
        const activeRule = await readSavedRule();
        const eventTime = Math.floor(activeRule.activatedAt / 1000) + 10;
        const event = { id: "fixture-event", ruleId: saved.id, ruleName, message, scope: saved.scope, symbol: "TEST:XAUUSD", time: eventTime,
          activatedAt: activeRule.activatedAt, observedAt: (eventTime + 4) * 1000, events: [{ step: 2, time: eventTime, sourceTime: eventTime - 5,
            label: "Change direction · to Bearish" }], sound: false };
        const fixtureEvents = [event];
        await page.route("**/api/advanced-alert/state?*", route => {
          const after = Number(new URL(route.request().url()).searchParams.get("after"));
          return route.fulfill({ json: { cursor: fixtureEvents.length, statuses: {}, events: fixtureEvents.slice(after) } });
        });
        editorCatalog = false;
        await page.reload();
        await ruleRow(ruleName).locator(".alert-rule-state[data-state=triggered]").waitFor();
        assert.equal(await ruleRow(ruleName).locator(".alert-rule-state").textContent(), "Triggered");
        assert.doesNotMatch(await ruleRow(ruleName).textContent(), /TEST:XAUUSD/);
        assert.equal(await page.locator('[data-count="triggered"]').textContent(), "1");
        await page.getByRole("button", { name: `Rule log: ${ruleName}`, exact: true }).click();
        assert.equal(await page.locator("[data-log-count]").textContent(), "1 trigger");
        assert.equal(await page.locator(".alert-log-entry").count(), 1);
        assert.equal(await page.locator(".alert-log-step-label").textContent(), "Change direction · to Bearish");
        assert.equal(await page.locator(".alert-log-step-index").textContent(), "2");
        assert.equal(await page.locator(".alert-log-message").textContent(), message);
        assert.equal(await page.locator("[data-trigger-time]").getAttribute("datetime"), new Date(event.time * 1000).toISOString());
        assert.equal(await page.locator("[data-recorded-time]").getAttribute("datetime"), new Date(event.observedAt).toISOString());
        assert.equal(await page.locator("[data-log-activation] time").getAttribute("datetime"), new Date(event.activatedAt).toISOString());
        assert.equal(await page.locator(".alert-log-event-list time").getAttribute("datetime"), new Date(event.events[0].time * 1000).toISOString());
        assert.match(await page.locator(".alert-log-event-list time").textContent(), /Event candle .* Tehran/);
        if (process.env.TRADINGBOT_ALERT_CAPTURE) await page.screenshot({ path: path.join(process.env.TRADINGBOT_ALERT_CAPTURE, "advanced-alert-rule-log.png") });
        await page.getByRole("button", { name: "Close rule log" }).click();
        await page.getByRole("button", { name: `Duplicate rule: ${ruleName}`, exact: true }).click();
        const copyName = `${ruleName} - copy`;
        assert.equal(await ruleRow(copyName).locator(".alert-rule-state").textContent(), "Enabled");
        const copies = await page.evaluate(() => JSON.parse(localStorage.getItem("qg:alert-rules:v1")));
        const copy = copies.find(rule => rule.name === copyName);
        assert.notEqual(copy.id, saved.id);
        assert.deepEqual(copy.steps, saved.steps);
        assert.deepEqual(copy.operators, saved.operators);
        assert.ok(copy.activatedAt > saved.activatedAt);
        await ruleRow(copyName).locator(".alert-rule-switch").click();
        assert.equal(await ruleRow(copyName).getByRole("switch").isChecked(), false);
        assert.equal(await ruleRow(copyName).locator(".alert-rule-state").textContent(), "Disabled");
        const disabled = await page.evaluate(id => JSON.parse(localStorage.getItem("qg:alert-rules:v1")).find(rule => rule.id === id), copy.id);
        assert.equal(disabled.activatedAt, copy.activatedAt);
        await ruleRow(copyName).locator(".alert-rule-switch").click();
        const reactivated = await page.evaluate(id => JSON.parse(localStorage.getItem("qg:alert-rules:v1")).find(rule => rule.id === id), copy.id);
        assert.ok(reactivated.activatedAt > copy.activatedAt);
        await ruleRow(copyName).locator(".alert-rule-switch").click();
        await page.locator(".alert-state-tabs").getByRole("button", { name: "Triggered", exact: true }).click();
        assert.equal(await ruleRow(ruleName).isVisible(), true);
        assert.equal(await ruleRow(copyName).count(), 0);
        await page.locator(".alert-state-tabs").getByRole("button", { name: "Disabled", exact: true }).click();
        assert.equal(await ruleRow(ruleName).count(), 0);
        assert.equal(await ruleRow(copyName).isVisible(), true);
        await page.locator(".alert-state-tabs").getByRole("button", { name: "All", exact: true }).click();
        await page.getByRole("searchbox", { name: "Search rules" }).fill("missing-rule");
        assert.equal(await page.getByText("No matching rules", { exact: true }).isVisible(), true);
        await page.getByRole("searchbox", { name: "Search rules" }).fill("copy");
        assert.equal(await ruleRow(copyName).isVisible(), true);
        assert.equal(await ruleRow(ruleName).count(), 0);
        await page.getByRole("searchbox", { name: "Search rules" }).fill("");
        if (process.env.TRADINGBOT_ALERT_CAPTURE) {
          if (await page.locator("#toastClose").isVisible()) await page.locator("#toastClose").click();
          await page.evaluate(() => document.activeElement?.blur());
          await page.screenshot({ path: path.join(process.env.TRADINGBOT_ALERT_CAPTURE, "advanced-alert-dashboard-1440.png") });
        }
        const remove = page.getByRole("button", { name: `Delete rule: ${copyName}`, exact: true });
        const confirm = page.getByRole("button", { name: `Confirm delete: ${copyName}`, exact: true });
        const trash = await remove.locator("svg").innerHTML();
        await remove.click();
        assert.equal(await confirm.isVisible(), true);
        assert.notEqual(await confirm.locator("svg").innerHTML(), trash);
        assert.equal(await confirm.evaluate(button => button.classList.contains("alert-delete-confirm")), true);
        assert.equal(await page.getByRole("dialog", { name: "Delete rule?" }).count(), 0);
        assert.equal(await ruleRow(copyName).isVisible(), true);
        await confirm.press("Escape");
        assert.equal(await remove.evaluate(button => button === document.activeElement), true);
        await remove.click();
        await page.getByRole("searchbox", { name: "Search rules" }).click();
        assert.equal(await remove.isVisible(), true);
        assert.equal(await ruleRow(copyName).isVisible(), true);
        await remove.click();
        await confirm.click();
        assert.equal(await ruleRow(copyName).count(), 0);
        const legacy = { id: "legacy-rule", name: "Legacy alert", enabled: true, sound: false, seconds: 3,
          steps: [["s-red", "s-blue"], ["stopall-1"]] };
        await page.evaluate(rule => {
          const existing = JSON.parse(localStorage.getItem("qg:alert-rules:v1"));
          localStorage.setItem("qg:alert-rules:v1", JSON.stringify([...existing, rule]));
        }, legacy);
        await page.reload();
        await page.getByRole("button", { name: "Edit rule: Legacy alert", exact: true }).click();
        await page.locator('[data-editor-tab="1"]').click();
        assert.equal(await page.getByRole("dialog", { name: "Edit rule" }).getByText("S Red or S Blue", { exact: true }).isVisible(), true);
        await page.keyboard.press("Escape");
        const restoredLegacy = await page.evaluate(() => JSON.parse(localStorage.getItem("qg:alert-rules:v1")).find(rule => rule.id === "legacy-rule"));
        assert.deepEqual(restoredLegacy, legacy);

        // Re-enabling a previously triggered rule starts a new interval and retains earlier logs.
        await ruleRow(ruleName).locator(".alert-rule-switch").click();
        await ruleRow(ruleName).locator(".alert-rule-switch").click();
        assert.equal(await ruleRow(ruleName).locator(".alert-rule-state").textContent(), "Enabled");
        assert.equal(await page.locator('[data-count="triggered"]').textContent(), "0");
        await page.getByRole("button", { name: `Rule log: ${ruleName}`, exact: true }).click();
        assert.equal(await page.locator("[data-log-count]").textContent(), "1 trigger");
        await page.getByRole("button", { name: "Close rule log" }).click();

        await page.goto(`${origin}/chart`);
        const announcements = page.getByRole("region", { name: "Triggered Advanced Alerts" });
        await announcements.waitFor();
        assert.equal(await announcements.locator("p").textContent(), message);
        assert.equal(await announcements.getByText("Change direction · to Bearish", { exact: true }).isVisible(), true);
        assert.equal(await announcements.locator("[data-announcement-steps] time").getAttribute("datetime"), new Date(event.events[0].time * 1000).toISOString());
        assert.equal(await announcements.locator("[data-announcement-steps] time").textContent(), `Event candle ${formatTehranTimestamp(event.events[0].time)} Tehran`);
        if (process.env.TRADINGBOT_ALERT_CAPTURE)
          await page.screenshot({ path: path.join(process.env.TRADINGBOT_ALERT_CAPTURE, "advanced-alert-on-chart.png") });
        const dismiss = announcements.getByRole("button", { name: `Dismiss alert: ${ruleName}`, exact: true });
        await dismiss.click();
        await announcements.waitFor({ state: "hidden" });
        await Promise.all([
          page.waitForResponse(response => response.url().includes("/api/advanced-alert/state?after=0")),
          page.reload(),
        ]);
        assert.equal(await announcements.isVisible(), false);
        await page.evaluate(() => document.body.click());
        const firstStep = { step: 1, time: event.time - 5, sourceTime: event.time - 10, label: "Bullish StopAll-2 (T)" };
        fixtureEvents.push({ ...event, id: "timed", ruleName: "Timed alert", desktop: true, sound: true,
          events: [firstStep, ...event.events], activatedAt: (firstStep.time - 1) * 1000,
          playback: "timed", tone: "beacon", seconds: 12, observedAt: event.observedAt + 1000 });
        fixtureEvents.push({ ...event, id: "unlimited", ruleName: "Unlimited alert", sound: true,
          playback: "unlimited", tone: "beacon", seconds: 12, observedAt: event.observedAt + 2000 });
        await announcements.getByText("Unlimited alert", { exact: true }).waitFor();
        assert.deepEqual(await page.evaluate(() => window.alertAudio.map(item => item.stops)), [[22], []]);
        assert.deepEqual(await page.evaluate(() => window.alertDesktop), [{
          title: "TradingBot · Timed alert", body: `${message}\nTEST:XAUUSD\n${firstStep.label} · Event candle ${formatTehranTimestamp(firstStep.time)} Tehran\nChange direction · to Bearish · Event candle ${formatTehranTimestamp(event.events[0].time)} Tehran`,
        }]);
        const timedCard = announcements.locator(".advanced-alert-announcement").filter({ hasText: "Timed alert" });
        assert.deepEqual(await timedCard.locator("[data-announcement-steps] time").evaluateAll(times => times.map(time => time.dateTime)),
          [firstStep, ...event.events].map(step => new Date(step.time * 1000).toISOString()));
        await announcements.getByRole("button", { name: "Dismiss alert: Unlimited alert" }).click();
        assert.deepEqual(await page.evaluate(() => window.alertAudio.map(item => item.stops)), [[22], [null]]);
        await page.evaluate(() => window.alertAudio[0].end());
        assert.equal(await announcements.getByText("Timed alert", { exact: true }).isVisible(), true);
        await announcements.getByRole("button", { name: "Dismiss alert: Timed alert" }).click();
        await page.goto(`${origin}/advanced-alert`);
      }
      assert.equal(await page.locator(".alert-scroll").evaluate(element => element.scrollWidth <= element.clientWidth + 1), true);
      if (process.env.TRADINGBOT_ALERT_CAPTURE && mobile) await page.screenshot({ path: path.join(process.env.TRADINGBOT_ALERT_CAPTURE, "advanced-alert-dashboard-375.png") });
      assert.deepEqual(errors, []);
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
