import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Writable } from "node:stream";

import { createCandleFileHandler, sendCandleFile } from "../../server/candle-file-response.js";
import { createRawResourceStore } from "../../server/raw-resource-store.js";

function responseCapture() {
  const headers = new Map();
  const chunks = [];
  const response = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(Buffer.from(chunk));
      callback();
    },
  });
  response.statusCode = 200;
  response.setHeader = (name, value) => headers.set(name.toLowerCase(), String(value));
  response.writeHead = (status, values) => {
    response.statusCode = status;
    for (const [name, value] of Object.entries(values)) response.setHeader(name, value);
  };
  return { response, headers, chunks };
}

test("candle responses revalidate an unchanged RAW file across browser tabs", async (t) => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "candle-response-"));
  t.after(() => fs.rmSync(rootDir, { recursive: true, force: true }));
  const dataPath = path.join(rootDir, "raw.json");
  const payload = JSON.stringify([{ time: 100, open: 1, high: 1, low: 1, close: 1 }]);
  fs.writeFileSync(dataPath, payload);

  const first = responseCapture();
  await sendCandleFile({ headers: {} }, first.response, dataPath);
  assert.equal(Buffer.concat(first.chunks).toString("utf8"), payload);
  assert.equal(first.headers.get("cache-control"), "private, no-cache");
  assert.ok(first.headers.get("etag"));

  const second = responseCapture();
  await sendCandleFile({ headers: { "if-none-match": first.headers.get("etag") } }, second.response, dataPath);
  assert.equal(second.response.statusCode, 304);
  assert.equal(Buffer.concat(second.chunks).length, 0);

  const head = responseCapture();
  await sendCandleFile({ method: "HEAD", headers: {} }, head.response, dataPath);
  assert.equal(head.response.statusCode, 200);
  assert.equal(head.headers.get("content-length"), String(Buffer.byteLength(payload)));
  assert.deepEqual(head.headers, first.headers);
  assert.equal(head.chunks.length, 0);

  const wildcard = responseCapture();
  await sendCandleFile({ method: "HEAD", headers: { "if-none-match": "*" } }, wildcard.response, dataPath);
  assert.equal(wildcard.response.statusCode, 304);
  assert.equal(wildcard.chunks.length, 0);
});

test("a same-size edit with the original mtime sends current RAW bytes", async t => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "candle-rewrite-"));
  t.after(() => fs.rmSync(rootDir, { recursive: true, force: true }));
  const dataPath = path.join(rootDir, "raw.json");
  const savedTime = new Date("2026-01-02T03:04:05Z");
  fs.writeFileSync(dataPath, "[1]");
  fs.utimesSync(dataPath, savedTime, savedTime);
  const first = responseCapture();
  await sendCandleFile({ headers: {} }, first.response, dataPath);

  const replacement = path.join(rootDir, "replacement.json");
  fs.writeFileSync(replacement, "[2]");
  fs.utimesSync(replacement, savedTime, savedTime);
  fs.renameSync(replacement, dataPath);
  const second = responseCapture();
  await sendCandleFile({ headers: { "if-none-match": first.headers.get("etag") } }, second.response, dataPath);
  assert.equal(second.response.statusCode, 200);
  assert.equal(Buffer.concat(second.chunks).toString(), "[2]");
});

test("a disconnected client settles the file stream", { timeout: 1_000 }, async t => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "candle-disconnect-"));
  t.after(() => fs.rmSync(rootDir, { recursive: true, force: true }));
  const dataPath = path.join(rootDir, "raw.json");
  fs.writeFileSync(dataPath, Buffer.alloc(256 * 1024));
  const response = new Writable({ write() { this.destroy(); } });
  response.setHeader = () => {};
  await assert.rejects(sendCandleFile({ headers: {} }, response, dataPath), { code: "ERR_STREAM_PREMATURE_CLOSE" });
});

test("the candle endpoint returns the current descriptor when an append wins the resolve/open race", async t => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "candle-raw-rotation-"));
  t.after(() => fs.rmSync(rootDir, { recursive: true, force: true }));
  const store = createRawResourceStore({ rootDir });
  const rows = [100, 105].map(time => ({ time, open: 1, high: 2, low: 1, close: 2 }));
  const initial = store.get(store.write({ broker: "TEST", symbol: "PAIR", timeframe: "5S", candles: rows.slice(0, 1) }).id);
  const successorLookup = t.mock.method(store, "findReadSuccessor");
  const handler = createCandleFileHandler(store, ({ id, chartId, metadata }) => ({ id, chartId, metadata }));
  const get = async (id, chartId, headers = {}) => {
    const captured = responseCapture();
    const end = new Promise(onEnd => captured.response.once("finish", onEnd));
    const query = new URLSearchParams({ id });
    if (chartId) query.set("chartId", chartId);
    await handler({ url: `/api/candles?${query}`, headers }, captured.response);
    await end;
    return { status: captured.response.statusCode, headers: captured.headers, body: Buffer.concat(captured.chunks).toString() };
  };
  const original = await get(initial.id, initial.chartId);
  assert.equal(original.status, 200);
  assert.equal((await get(initial.id, initial.chartId, { "if-none-match": original.headers.get("etag") })).status, 304);
  assert.equal(successorLookup.mock.callCount(), 0);

  const open = fs.promises.open;
  let latest;
  t.mock.method(fs.promises, "open", async (file, ...args) => {
    if (file === initial.dataPath && !latest) {
      latest = await store.appendLatest(initial, rows.slice(1), 5, store.version(initial.id), new AbortController().signal);
    }
    return open(file, ...args);
  });
  const race = await get(initial.id, initial.chartId);
  assert.equal(race.status, 200);
  assert.equal(race.headers.get("cache-control"), "no-store");
  const { code, file } = JSON.parse(race.body);
  assert.equal(code, "RAW_CHANGED");
  assert.equal(file.id, latest.id);
  assert.equal(file.chartId, latest.chartId);
  assert.equal(file.metadata.dataSha256, latest.metadata.dataSha256);
  assert.deepEqual(JSON.parse((await get(initial.id, initial.chartId)).body), JSON.parse(race.body));
  assert.deepEqual(JSON.parse((await get(latest.id, latest.chartId)).body), rows);
  assert.equal((await get(initial.id)).status, 404);
  assert.equal((await get(initial.id, "00000000-0000-4000-8000-000000000000")).status, 404);
  assert.equal((await get(latest.id)).status, 200);
});
