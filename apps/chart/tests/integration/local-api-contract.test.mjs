import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { createRawResourceStore } from "../../server/raw-resource-store.js";

const root = fileURLToPath(new URL("../../", import.meta.url));

test("the live API catalog matches HTTP routes and their allowed methods", { timeout: 25_000 }, async () => {
  const tmp = path.join(root, "state", "tmp");
  await fs.mkdir(tmp, { recursive: true });
  const stateRoot = await fs.mkdtemp(path.join(tmp, "local-api-contract-"));
  const previous = process.env.TRADINGBOT_LOCAL_STATE_ROOT;
  const previousLauncher = process.env.TRADINGBOT_LAUNCHER_PID;
  process.env.TRADINGBOT_LOCAL_STATE_ROOT = stateRoot;
  delete process.env.TRADINGBOT_LAUNCHER_PID;
  let server;
  try {
    const raw = createRawResourceStore({ rootDir: path.join(stateRoot, "data", "raw") });
    const rows = [{ time: 1_795_000_020, open: 100, close: 101, high: 102, low: 99 }];
    const item = raw.write({ broker: "TEST", symbol: "API", timeframe: "5S", candles: rows });
    server = await createServer({ root, configFile: path.join(root, "vite.config.js"), configLoader: "native",
      cacheDir: path.join(stateRoot, "vite-cache"), optimizeDeps: { noDiscovery: true, include: [] },
      server: { host: "127.0.0.1", port: 0, watch: null, ws: false } });
    await server.listen();
    const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
    const request = (path, options) => fetch(origin + path, { signal: AbortSignal.timeout(4_000), ...options });

    const index = await request("/api");
    assert.equal(index.status, 200);
    assert.equal(index.headers.get("cache-control"), "no-store");
    const { routes } = await index.json();
    const byPath = new Map(routes.map(route => [route.path, route]));
    assert.equal(byPath.size, routes.length);
    assert.deepEqual(await (await request("/api/")).json(), { routes });
    assert.deepEqual(byPath.get("/api/health").methods, ["GET"]);
    assert.deepEqual(byPath.get("/api/workspace-preferences").methods, ["GET", "PATCH", "DELETE"]);
    assert.deepEqual(byPath.get("/api/faraz/candles/download").methods, ["GET", "HEAD"]);
    assert.deepEqual(byPath.get("/api/candles").methods, ["GET", "HEAD"]);
    assert.deepEqual(byPath.get("/api/info/{id}").methods, ["GET", "POST"]);
    assert.equal(byPath.get("/api/reactions/progress").stream, "text/event-stream");
    assert.equal(byPath.get("/api/candle-files/clock").stream, "text/event-stream");

    const archivedReport = "/api/info/API/5s/bullish/1-2--0000000000000000.json";
    for (const { path, methods } of routes) {
      const url = path === "/api/info/{id}" ? "/api/info/live/00000000000000000000000000000000" : path;
      const method = ["PUT", "POST", "DELETE"].find(method => !methods.includes(method));
      const response = await request(url, { method });
      assert.equal(response.status, 405, url);
      assert.equal(response.headers.get("allow"), methods.join(", "), url);
      assert.equal((await response.json()).code, "API_METHOD_NOT_ALLOWED", url);
    }
    const saveArchived = await request(archivedReport, { method: "POST" });
    assert.equal(saveArchived.status, 405);
    assert.equal(saveArchived.headers.get("allow"), "GET");
    assert.equal((await saveArchived.json()).code, "API_METHOD_NOT_ALLOWED");

    for (const url of ["/api/unknown", "/api/symbols/extra", "/api/faraz/auth/status/extra"]) {
      const response = await request(url);
      assert.equal(response.status, 404, url);
      assert.equal((await response.json()).code, "API_ROUTE_NOT_FOUND", url);
    }
    const health = await request("/api/health");
    assert.deepEqual(await health.json(), { ready: true, launcherAlive: null });
    process.env.TRADINGBOT_LAUNCHER_PID = String(process.pid);
    assert.deepEqual(await (await request("/api/health")).json(), { ready: true, launcherAlive: true });
    assert.equal((await (await request("/api/runtime")).json()).launcherAlive, true);

    const rawUrl = `/api/candles?${new URLSearchParams({ id: item.id, chartId: item.chartId })}`;
    const candles = await request(rawUrl);
    const tag = candles.headers.get("etag");
    assert.deepEqual(await candles.json(), rows);
    const head = await request(rawUrl, { method: "HEAD" });
    assert.equal(head.status, 200);
    assert.equal(head.headers.get("etag"), tag);
    assert.equal(head.headers.get("content-length"), candles.headers.get("content-length"));
    assert.equal(await head.text(), "");
    assert.equal((await request(rawUrl, { headers: { "If-None-Match": `W/${tag}` } })).status, 304);
    assert.equal((await request(rawUrl, { method: "HEAD", headers: { "If-None-Match": "*" } })).status, 304);

    for (const url of ["/api/candle-files/clock", "/api/reactions/progress?requestId=route-test-1"]) {
      const stream = await request(url);
      assert.match(stream.headers.get("content-type"), /^text\/event-stream/);
      const reader = stream.body.getReader();
      assert.ok((await reader.read()).value.length);
      await reader.cancel();
    }
  } finally {
    if (server) await server.close();
    if (previous === undefined) delete process.env.TRADINGBOT_LOCAL_STATE_ROOT;
    else process.env.TRADINGBOT_LOCAL_STATE_ROOT = previous;
    if (previousLauncher === undefined) delete process.env.TRADINGBOT_LAUNCHER_PID;
    else process.env.TRADINGBOT_LAUNCHER_PID = previousLauncher;
    await fs.rm(stateRoot, { recursive: true, force: true });
  }
});
