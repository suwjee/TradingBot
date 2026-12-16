import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createWorkspacePreferencesApi } from "../../server/workspace-preferences.js";
import { orderSymbolFiles } from "../../src/features/symbol-inventory.js";
import { createWorkspacePreferences } from "../../src/features/workspace-preferences.js";
import { clearAppliedBrowserSettings } from "../../src/features/applied-settings.js";

const chartId = "11111111-1111-4111-8111-111111111111";
const bookmarkKey = `bookmark:${chartId}`;

test("clearing browser settings removes indicator overrides and viewport state while keeping saved drawings", () => {
  const drawingKey = `market-canvas:${chartId}:drawings`;
  const data = new Map([
    [`market-canvas:${chartId}:indicator-runtime:v1`, "{}"],
    [`market-canvas:${chartId}:indicator-overrides:v1`, "{}"],
    [`chart-visible-bars:${chartId}:30`, "400"],
    [drawingKey, "[]"],
  ]);
  clearAppliedBrowserSettings({
    get length() { return data.size; },
    key: index => [...data.keys()][index],
    removeItem: key => data.delete(key),
  });
  assert.deepEqual([...data.keys()], [drawingKey]);
});

test("workspace preferences merge independently and reopen from disk", async (t) => {
  const cache = await fs.mkdtemp(path.join(os.tmpdir(), "tradingbot-preferences-"));
  const serve = () => createWorkspacePreferencesApi(cache);
  let handle = serve();
  const server = http.createServer((req, res) => {
    req.url = new URL(req.url, "http://localhost").search || "/";
    return handle(req, res, () => res.writeHead(404).end());
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(cache, { recursive: true, force: true });
  });
  const endpoint = `http://127.0.0.1:${server.address().port}/api/workspace-preferences`;
  const patch = (key, value, settingsResetId) => fetch(endpoint, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ key, value, settingsResetId }),
  });
  const realtime = { enabled: false, intervalMs: 120_000, indicatorCalculation: true };
  const key = `realtime:${chartId}`;
  const responses = await Promise.all([patch(bookmarkKey, true), patch(key, realtime), patch("drawing-order", ["cursor", "line"])]);
  assert.deepEqual(responses.map((response) => response.status), [200, 200, 200]);
  assert.equal((await patch("../secret", true)).status, 400);
  assert.equal((await patch(key, { intervalMs: 0 })).status, 400);
  handle = serve();
  const { preferences } = await (await fetch(endpoint)).json();
  assert.deepEqual(preferences, { [bookmarkKey]: true, [key]: realtime, "drawing-order": ["cursor", "line"] });
  const viewport = `viewport:${chartId}:30`;
  assert.equal((await patch("chart-settings", { zoom: 120, priceDecimals: 3 })).status, 200);
  assert.equal((await patch(viewport, 3600.5)).status, 200);
  handle = serve();
  const reopened = await (await fetch(endpoint)).json();
  assert.deepEqual(reopened.preferences["chart-settings"], { zoom: 120, priceDecimals: 3 });
  assert.equal(reopened.preferences[viewport], 3600.5);
  const reset = await (await fetch(endpoint + "?scope=settings", { method: "DELETE" })).json();
  assert.ok(reset.settingsResetId);
  handle = serve();
  assert.deepEqual(await (await fetch(endpoint)).json(), {
    preferences: { [bookmarkKey]: true, "indicator-enabled": false }, settingsResetId: reset.settingsResetId,
  });
  assert.equal((await patch("chart-settings", { zoom: 120 })).status, 409);
  assert.equal((await patch("chart-settings", { zoom: 130 }, reset.settingsResetId)).status, 200);
  assert.equal((await patch(bookmarkKey, false)).status, 200);
});

test("an unsynced browser preference replays after restarting against a stale server value", async () => {
  const data = new Map();
  const storage = {
    get length() { return data.size; },
    getItem: (key) => data.get(key),
    setItem: (key, value) => data.set(key, value),
    key: (index) => [...data.keys()][index],
  };
  const offline = createWorkspacePreferences({ storage, fetcher: async () => ({ ok: false }) });
  offline.set(bookmarkKey, false);
  const requests = [];
  const reconnect = createWorkspacePreferences({
    storage,
    async fetcher(_url, request) {
      if (request.method === "PATCH") requests.push(JSON.parse(request.body));
      return { ok: true, json: async () => ({ preferences: { [bookmarkKey]: true } }) };
    },
  });
  await reconnect.load();
  assert.equal(reconnect.get(bookmarkKey), false);
  assert.deepEqual(requests, [{ key: bookmarkKey, value: false }]);
  assert.equal(JSON.parse([...data.values()][0]).pending, false);
});

test("a dropped preference write retries on a healthy heartbeat without reloading or overwriting a newer edit", async () => {
  const writes = [];
  const data = new Map();
  const storage = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) };
  let now = 0;
  const preferences = createWorkspacePreferences({
    storage, now: () => now,
    async fetcher(_url, request) {
      writes.push(JSON.parse(request.body));
      if (writes.length <= 2) throw new TypeError("Failed to fetch");
      return { ok: true };
    },
  });
  preferences.set("indicator-enabled", false);
  await new Promise(resolve => setImmediate(resolve));
  preferences.set("indicator-enabled", true);
  await new Promise(resolve => setImmediate(resolve));
  await preferences.retryPending();
  assert.equal(writes.length, 2, "Back off before replaying a failed write");
  assert.equal(JSON.parse([...data.values()][0]).pending, true);
  now += 10_000;
  await preferences.retryPending();
  assert.deepEqual(writes.map(write => write.value), [false, true, true]);
  assert.equal(JSON.parse([...data.values()][0]).pending, false);
  await preferences.retryPending();
  assert.equal(writes.length, 3);
});

test("preferences wait locally during a known outage and retry a transient server failure", async () => {
  const writes = [];
  let online = false;
  let now = 0;
  const preferences = createWorkspacePreferences({
    canSync: () => online,
    now: () => now,
    async fetcher(_url, request) {
      writes.push(JSON.parse(request.body));
      return writes.length === 1 ? { ok: false, status: 503 } : { ok: true, status: 200 };
    },
  });
  preferences.set("indicator-enabled", false);
  preferences.set("indicator-enabled", true);
  await preferences.retryPending();
  assert.deepEqual(writes, []);
  online = true;
  await preferences.retryPending();
  await preferences.retryPending();
  assert.deepEqual(writes.map(write => write.value), [true]);
  now += 3_000;
  await preferences.retryPending();
  await preferences.retryPending();
  assert.deepEqual(writes.map(write => write.value), [true, true]);
});

test("bookmarked RAW files are listed ahead of newer RAW and creation time beats append time", () => {
  const files = [
    { id: "recently-appended", createdAt: "2026-11-24 08:00:00 Asia/Tehran", savedAt: Infinity },
    { id: "new-import", createdAt: "2026-11-26 08:00:00 Asia/Tehran" },
    { id: "bookmark", createdAt: "2026-11-20 08:00:00 Asia/Tehran" },
  ];
  assert.deepEqual(orderSymbolFiles(files, ({ id }) => id === "bookmark").map(({ id }) => id), [
    "bookmark", "new-import", "recently-appended",
  ]);
  assert.equal(files[0].id, "recently-appended");
});
