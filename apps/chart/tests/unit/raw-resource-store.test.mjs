import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

test("startup finishes interrupted same-name repairs and renamed RAW publications", async t => {
  const moduleUrl = new URL("../../server/raw-resource-store.js", import.meta.url).href;
  const { createRawResourceStore } = await import(moduleUrl);
  const candle = time => ({ time, open: 1, high: 3, low: 1, close: 2 });
  for (const kind of ["repair", "append"]) await t.test(kind, t => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "raw-interrupted-"));
    t.after(() => fs.rmSync(rootDir, { recursive: true, force: true }));
    const store = createRawResourceStore({ rootDir });
    const original = store.write({ broker: "TEST", symbol: "RECOVERY", timeframe: "5S", candles: [candle(100)] });
    const crashed = spawnSync(process.execPath, ["--input-type=module", "-e", `
      import fs from "node:fs";
      import { createRawResourceStore } from ${JSON.stringify(moduleUrl)};
      const [rootDir, id, type] = process.argv.slice(1);
      const store = createRawResourceStore({ rootDir });
      const raw = store.get(id);
      const rename = fs.renameSync;
      fs.renameSync = (from, to) => {
        rename(from, to);
        if (from.endsWith(".data.tmp")) process.exit(77);
      };
      const row = { time: type === "repair" ? 100 : 105, open: 1, high: 3, low: 1, close: 3 };
      const latest = type === "append" ? [row] : [];
      const repairs = type === "repair" ? [row] : [];
      await store.appendLatest(raw, latest, 5, store.version(id), new AbortController().signal, {
        corrections: repairs, verification: { schemaVersion: 1, status: "verified", nextIndex: 0,
          ranges: [[0, latest.length]], verifiedCount: 1 + latest.length, totalCount: 1 + latest.length },
      });
    `, rootDir, original.id, kind], { encoding: "utf8", timeout: 5000 });
    assert.equal(crashed.status, 77, crashed.stderr);
    const restarted = createRawResourceStore({ rootDir });
    const [recovered] = restarted.list();
    assert.deepEqual(restarted.list().map(raw => raw.chartId), [original.chartId]);
    assert.equal(recovered.metadata.candleVerification.status, "verified");
    const expected = kind === "repair" ? [{ ...candle(100), close: 3 }] : [candle(100), { ...candle(105), close: 3 }];
    assert.deepEqual(restarted.read(recovered.id), expected);
    assert.ok(!fs.readdirSync(path.dirname(recovered.dataPath)).some(name => name.startsWith(".update-")));
    assert.deepEqual(createRawResourceStore({ rootDir }).list().map(raw => raw.id), [recovered.id]);
  });
});

test("direct inventory lookup only accepts exactly listed regular RAW paths", async t => {
  const { createRawResourceStore } = await import("../../server/raw-resource-store.js");
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "raw-exact-id-"));
  t.after(() => fs.rmSync(rootDir, { recursive: true, force: true }));
  const store = createRawResourceStore({ rootDir });
  const written = store.write({ broker: "TEST", symbol: "LOOKUP", timeframe: "5S",
    candles: [{ time: 100, open: 1, high: 2, low: 1, close: 2 }] });
  const [listed] = store.list();
  assert.equal(store.getListed(written.id), listed);
  assert.equal(store.getListed(written.id.replaceAll("/", "\\")), null);
  assert.equal(store.getListed(written.id.replace(/\.json$/, ".JSON")), null);
  assert.equal(store.getListed(written.id.replace(/^TEST/, "Test")), null);
  fs.symlinkSync(path.join(rootDir, "TEST"), path.join(rootDir, "LINK"), process.platform === "win32" ? "junction" : "dir");
  assert.equal(store.getListed(written.id.replace(/^TEST/, "LINK")), null);
});

test("only committed chronological appends supply a contiguous exact RAW delta", async t => {
  const { createRawResourceStore } = await import("../../server/raw-resource-store.js");
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "raw-lineage-"));
  t.after(() => fs.rmSync(rootDir, { recursive: true, force: true }));
  const store = createRawResourceStore({ rootDir });
  const rows = [100, 105, 110, 115].map(time => ({ time, open: 1, high: 3, low: 1, close: 2 }));
  const initial = store.get(store.write({ broker: "TEST", symbol: "LINEAGE", timeframe: "5S", candles: rows.slice(0, 1) }).id);
  const append = (file, candle, options) => store.appendLatest(file, [candle], 5, store.version(file.id), new AbortController().signal, options);
  const first = await append(initial, rows[1]);
  const second = await append(first, rows[2]);
  const delta = store.readAppendDelta(second, initial.metadata.dataSha256);
  assert.equal(delta.toString(), `,${JSON.stringify(rows[1])},${JSON.stringify(rows[2])}`);
  assert.equal(store.canServeAppendSnapshot(first), true);
  assert.equal(store.readAppendDelta(second, "unknown"), null);

  const corrected = await append(second, rows[3], { corrections: [{ ...rows[0], close: 3 }] });
  assert.equal(store.readAppendDelta(corrected, second.metadata.dataSha256), null);
  assert.equal(store.canServeAppendSnapshot(first), false);
  assert.equal(store.canServeAppendSnapshot(second), false);
});

test("large commits retain exact append ancestry without keeping a reusable byte delta", async t => {
  const { createRawResourceStore } = await import("../../server/raw-resource-store.js");
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "raw-large-lineage-"));
  t.after(() => fs.rmSync(rootDir, { recursive: true, force: true }));
  const store = createRawResourceStore({ rootDir });
  const candle = time => ({ time, open: 100.12345, high: 102.12345, low: 99.12345, close: 101.12345 });
  const initial = store.get(store.write({ broker: "TEST", symbol: "LINEAGE", timeframe: "5S", candles: [candle(100)] }).id);
  const append = (file, incoming, options) => store.appendLatest(file, incoming, 5, store.version(file.id), new AbortController().signal, options);
  const rows = Array.from({ length: 4000 }, (_, index) => candle(105 + index * 5));
  assert.ok(Buffer.byteLength(JSON.stringify(rows)) > 256 * 1024);
  const large = await append(initial, rows);
  const baseSha256 = initial.metadata.dataSha256;
  assert.equal(store.hasCommittedAppend(large, baseSha256), true);
  assert.equal(store.readAppendDelta(large, baseSha256), null);
  assert.equal(store.readCommittedCandleAppend(large, { id: initial.id, lastCandleTime: initial.to, baseSha256 }), null);
  const small = await append(large, [candle(large.to + 5)]);
  assert.equal(store.hasCommittedAppend(small, baseSha256), true);
  assert.equal(store.readAppendDelta(small, baseSha256), null);
  assert.ok(store.readAppendDelta(small, large.metadata.dataSha256));
  const repaired = await append(small, [candle(small.to + 5)], { corrections: [{ ...candle(100), close: 102 }] });
  assert.equal(store.hasCommittedAppend(repaired, small.metadata.dataSha256), false);
  assert.equal(store.hasCommittedAppend(repaired, baseSha256), false);
});

test("an obsolete RAW filename resolves only to the same chart in the same market after restart", async t => {
  const { createRawResourceStore } = await import("../../server/raw-resource-store.js");
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "raw-read-successor-"));
  t.after(() => fs.rmSync(rootDir, { recursive: true, force: true }));
  const store = createRawResourceStore({ rootDir });
  const rows = [100, 105, 110, 115].map(time => ({ time, open: 1, high: 3, low: 1, close: 2 }));
  const identity = { broker: "TEST", symbol: "LINEAGE", timeframe: "5S" };
  const initial = store.get(store.write({ ...identity, candles: rows.slice(0, 1) }).id);
  const append = (file, candle, options) => store.appendLatest(file, [candle], 5, store.version(file.id), new AbortController().signal, options);
  const first = await append(initial, rows[1]);
  const latest = await append(first, rows[2], { corrections: [{ ...rows[0], close: 3 }] });
  const unrelated = store.write({ ...identity, candles: rows.slice(1) });
  store.write({ ...identity, timeframe: "10S", candles: rows.slice(0, 1), chartId: initial.chartId });
  const reopened = createRawResourceStore({ rootDir });

  assert.equal(reopened.resolve(initial.id), null);
  assert.equal(reopened.findReadSuccessor(initial.id, initial.chartId)?.id, latest.id);
  assert.equal(reopened.findReadSuccessor(first.id, initial.chartId)?.id, latest.id);
  assert.equal(reopened.findReadSuccessor(initial.id, unrelated.chartId), null);
  assert.equal(reopened.findReadSuccessor(`../${initial.id}`, initial.chartId), null);
  assert.equal(reopened.findReadSuccessor(initial.id, "invalid"), null);
  const duplicate = store.write({ ...identity, candles: rows, chartId: initial.chartId });
  assert.equal(reopened.findReadSuccessor(initial.id, initial.chartId), null);
  assert.equal(reopened.remove(duplicate.id), true);
  assert.equal(reopened.remove(latest.id), true);
  assert.equal(reopened.findReadSuccessor(initial.id, initial.chartId), null);
});

test("RAW publication discards its staged pair when the original changes during retry backoff", async t => {
  const { createRawResourceStore } = await import("../../server/raw-resource-store.js");
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "raw-sharing-revision-"));
  t.after(() => fs.rmSync(rootDir, { recursive: true, force: true }));
  const store = createRawResourceStore({ rootDir });
  const first = { time: 100, open: 1, high: 3, low: 1, close: 2 };
  const updated = { ...first, close: 3 };
  const initial = store.get(store.write({ broker: "TEST", symbol: "PAIR", timeframe: "5S", candles: [first] }).id);
  const originalSidecar = fs.readFileSync(initial.metaPath, "utf8");
  const originalRename = fs.renameSync;
  let attempts = 0;
  t.mock.method(fs, "renameSync", (source, target) => {
    if (source.endsWith(".data.tmp") && ++attempts === 1) {
      queueMicrotask(() => fs.writeFileSync(initial.dataPath, JSON.stringify([updated])));
      throw Object.assign(new Error("Simulated Windows RAW sharing violation."), { code: "EPERM" });
    }
    return originalRename(source, target);
  });

  const result = await store.appendLatest(initial, [{ ...first, time: 105 }], 5, store.version(initial.id), new AbortController().signal);
  assert.equal(result, null);
  assert.equal(attempts, 1);
  assert.deepEqual(store.read(initial.id), [updated]);
  assert.equal(fs.readFileSync(initial.metaPath, "utf8"), originalSidecar);
  assert.deepEqual(fs.readdirSync(path.dirname(initial.dataPath)).sort(), [path.basename(initial.dataPath), path.basename(initial.metaPath)].sort());
});

test("same-name RAW repairs retry a lock before replacing the current data", async t => {
  const { createRawResourceStore } = await import("../../server/raw-resource-store.js");
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "raw-sharing-repair-"));
  t.after(() => fs.rmSync(rootDir, { recursive: true, force: true }));
  const store = createRawResourceStore({ rootDir });
  const row = { time: 100, open: 1, high: 3, low: 1, close: 2 };
  const initial = store.get(store.write({ broker: "TEST", symbol: "PAIR", timeframe: "5S", candles: [row] }).id);
  const originalRename = fs.renameSync;
  let attempts = 0;
  t.mock.method(fs, "renameSync", (source, target) => {
    if (source.endsWith(".data.tmp") && ++attempts === 1) {
      throw Object.assign(new Error("Simulated Windows RAW sharing violation."), { code: "EBUSY" });
    }
    return originalRename(source, target);
  });

  const corrected = { ...row, close: 3 };
  const result = await store.appendLatest(initial, [], 5, store.version(initial.id), new AbortController().signal,
    { corrections: [corrected] });
  assert.equal(attempts, 2);
  assert.equal(result.chartId, initial.chartId);
  assert.equal(result.id, initial.id);
  assert.deepEqual(store.read(result.id), [corrected]);
  assert.notEqual(result.metadata.dataSha256, initial.metadata.dataSha256);
  assert.deepEqual(fs.readdirSync(path.dirname(initial.dataPath)).sort(), [path.basename(initial.dataPath), path.basename(initial.metaPath)].sort());
});

test("RAW cleanup preserves the original publication failure and attempts both staged files", async t => {
  const { createRawResourceStore } = await import("../../server/raw-resource-store.js");
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "raw-cleanup-failure-"));
  t.after(() => fs.rmSync(rootDir, { recursive: true, force: true }));
  const store = createRawResourceStore({ rootDir });
  const row = { time: 100, open: 1, high: 3, low: 1, close: 2 };
  const initial = store.get(store.write({ broker: "TEST", symbol: "PAIR", timeframe: "5S", candles: [row] }).id);
  const previousMetadata = fs.readFileSync(initial.metaPath);
  const originalRename = fs.renameSync;
  const originalRemove = fs.rmSync;
  const publicationFailure = Object.assign(new Error("RAW publication failed."), { code: "ENOSPC" });
  let removedStagedMetadata = false;
  t.mock.method(fs, "renameSync", (source, target) => {
    if (source.endsWith(".data.tmp")) throw publicationFailure;
    return originalRename(source, target);
  });
  t.mock.method(fs, "rmSync", (file, options) => {
    if (file.endsWith(".data.tmp")) throw Object.assign(new Error("RAW cleanup failed."), { code: "EIO" });
    if (file.endsWith(".meta.tmp")) removedStagedMetadata = true;
    return originalRemove(file, options);
  });

  await assert.rejects(store.appendLatest(initial, [{ ...row, time: 105 }], 5,
    store.version(initial.id), new AbortController().signal), error => error === publicationFailure);
  assert.equal(removedStagedMetadata, true);
  assert.deepEqual(store.read(initial.id), [row]);
  assert.deepEqual(fs.readFileSync(initial.metaPath), previousMetadata);
});

test("RAW store writes compact candles with a broker and symbol metadata sidecar", async (t) => {
  const { createRawResourceStore } = await import("../../server/raw-resource-store.js");
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "raw-store-"));
  t.after(() => fs.rmSync(rootDir, { recursive: true, force: true }));
  const candles = [
    { time: 100, open: 1, high: 2, low: 1, close: 2 },
    { time: 105, open: 2, high: 3, low: 2, close: 3 },
  ];
  const item = createRawResourceStore({ rootDir }).write({
    broker: "TEST", symbol: "PAIR", timeframe: "5S", candles,
    requestedRange: { from: 100, to: 105 }, source: "faraz",
  });
  assert.match(item.id, /^TEST\/PAIR\/RAW TEST_PAIR 5S FROM \d{4}-\d{2}-\d{2} /);
  assert.deepEqual(JSON.parse(fs.readFileSync(item.dataPath, "utf8")), candles);
  const metadata = JSON.parse(fs.readFileSync(item.metaPath, "utf8"));
  assert.equal(metadata.broker, "TEST");
  assert.equal(metadata.symbol, "PAIR");
  assert.equal(metadata.filename, path.basename(item.dataPath));
  assert.equal(metadata.count, candles.length);
  assert.equal(metadata.dataBytes, fs.statSync(item.dataPath).size);
  assert.equal(metadata.actualRange.from, "1970-01-01 03:31:40 Asia/Tehran");
  assert.equal(metadata.actualRange.to, "1970-01-01 03:31:45 Asia/Tehran");
  assert.equal(metadata.requestedRange.from, "1970-01-01 03:31:40 Asia/Tehran");
  assert.equal(metadata.requestedRange.to, "1970-01-01 03:31:45 Asia/Tehran");
  assert.equal(Object.hasOwn(metadata, "dataMtimeMs"), false);
  assert.equal(JSON.stringify(metadata).includes('"from":100'), false);
  assert.match(metadata.chartId, /^[0-9a-f-]{36}$/i);
  assert.equal(item.chartId, metadata.chartId);
});

test("RAW store heals a missing sidecar with a stable chart ID", async (t) => {
  const { createRawResourceStore } = await import("../../server/raw-resource-store.js");
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "raw-chart-id-"));
  t.after(() => fs.rmSync(rootDir, { recursive: true, force: true }));
  const store = createRawResourceStore({ rootDir });
  const item = store.write({ broker: "FXCM", symbol: "ABC", timeframe: "5S", candles: [
    { time: 100, open: 1, high: 1, low: 1, close: 1 },
    { time: 105, open: 1, high: 1, low: 1, close: 1 },
  ] });
  fs.rmSync(item.metaPath);

  const healed = store.list()[0];
  assert.match(healed.chartId, /^[0-9a-f-]{36}$/i);
  assert.equal(JSON.parse(fs.readFileSync(item.metaPath, "utf8")).chartId, healed.chartId);
  assert.equal(store.list()[0].chartId, healed.chartId);
});

test("RAW inventory reuses an unchanged validated snapshot and invalidates it after a RAW change", async (t) => {
  const { createRawResourceStore } = await import("../../server/raw-resource-store.js");
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "raw-inventory-cache-"));
  t.after(() => fs.rmSync(rootDir, { recursive: true, force: true }));
  const store = createRawResourceStore({ rootDir });
  const item = store.write({
    broker: "FXCM", symbol: "CACHE", timeframe: "5S",
    candles: [{ time: 100, open: 1, high: 1, low: 1, close: 1 }],
  });

  const readFileSync = fs.readFileSync;
  let rawReads = 0;
  fs.readFileSync = function instrumentedRead(target, ...args) {
    if (path.resolve(String(target)) === path.resolve(item.dataPath)) rawReads += 1;
    return readFileSync.call(this, target, ...args);
  };
  t.after(() => { fs.readFileSync = readFileSync; });

  assert.equal(store.list()[0].count, 1);
  assert.equal(store.list()[0].count, 1);
  assert.equal(rawReads, 1);

  fs.writeFileSync(item.dataPath, JSON.stringify([
    { time: 100, open: 1, high: 1, low: 1, close: 1 },
    { time: 105, open: 2, high: 2, low: 2, close: 2 },
  ]));
  const changedTime = new Date(Date.now() + 2_000);
  fs.utimesSync(item.dataPath, changedTime, changedTime);

  assert.equal(store.list()[0].count, 2);
  assert.equal(rawReads, 2);
});

test("RAW store replaces an invalid chart ID and preserves an explicit chart ID", async (t) => {
  const { createRawResourceStore } = await import("../../server/raw-resource-store.js");
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "raw-chart-id-invalid-"));
  t.after(() => fs.rmSync(rootDir, { recursive: true, force: true }));
  const store = createRawResourceStore({ rootDir });
  const item = store.write({
    broker: "FXCM", symbol: "ABC", timeframe: "5S",
    chartId: "11111111-1111-4111-8111-111111111111",
    candles: [{ time: 100, open: 1, high: 1, low: 1, close: 1 }],
  });
  assert.equal(item.chartId, "11111111-1111-4111-8111-111111111111");
  const metadata = JSON.parse(fs.readFileSync(item.metaPath, "utf8"));
  metadata.chartId = "not-a-uuid";
  fs.writeFileSync(item.metaPath, JSON.stringify(metadata));
  const healed = store.list()[0];
  assert.match(healed.chartId, /^[0-9a-f-]{36}$/i);
  assert.notEqual(healed.chartId, "not-a-uuid");
});

test("RAW store rejects traversal IDs and lists nested logical resources", async (t) => {
  const { createRawResourceStore } = await import("../../server/raw-resource-store.js");
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "raw-store-"));
  t.after(() => fs.rmSync(rootDir, { recursive: true, force: true }));
  const store = createRawResourceStore({ rootDir });
  store.write({ broker: "FXCM", symbol: "ABC", timeframe: "5S", candles: [{ time: 100, open: 1, high: 1, low: 1, close: 1 }], source: "faraz" });
  assert.equal(store.resolve("../secret"), null);
  assert.equal(store.list().length, 1);
  assert.equal(store.list()[0].symbol, "ABC");
});

test("RAW store deletion removes the candle file and its metadata sidecar together", async (t) => {
  const { createRawResourceStore } = await import("../../server/raw-resource-store.js");
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "raw-store-"));
  t.after(() => fs.rmSync(rootDir, { recursive: true, force: true }));
  const store = createRawResourceStore({ rootDir });
  const item = store.write({ broker: "FXCM", symbol: "ABC", timeframe: "5S", candles: [{ time: 100, open: 1, high: 1, low: 1, close: 1 }] });

  assert.equal(store.remove(item.id), true);
  assert.equal(fs.existsSync(item.dataPath), false);
  assert.equal(fs.existsSync(item.metaPath), false);
  assert.equal(store.list().length, 0);
});

test("RAW store reuses an identical identity but rejects different bytes at the same identity", async (t) => {
  const { createRawResourceStore } = await import("../../server/raw-resource-store.js");
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "raw-collision-"));
  t.after(() => fs.rmSync(rootDir, { recursive: true, force: true }));
  const store = createRawResourceStore({ rootDir });
  const first = [{ time: 100, open: 1, high: 1, low: 1, close: 1 }];
  const different = [{ time: 100, open: 2, high: 2, low: 2, close: 2 }];
  const item = store.write({ broker: "FXCM", symbol: "USOIL", timeframe: "5S", candles: first });
  assert.equal(store.write({ broker: "FXCM", symbol: "USOIL", timeframe: "5S", candles: first }).id, item.id);
  assert.throws(() => store.write({ broker: "FXCM", symbol: "USOIL", timeframe: "5S", candles: different }), /different RAW file already exists/i);
});

test("RAW store records a human-readable gap checkpoint while hydrating runtime seconds", async (t) => {
  const { createRawResourceStore } = await import("../../server/raw-resource-store.js");
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "raw-store-"));
  t.after(() => fs.rmSync(rootDir, { recursive: true, force: true }));
  const store = createRawResourceStore({ rootDir });
  const item = store.write({
    broker: "FXCM", symbol: "ABC", timeframe: "5S",
    candles: [{ time: 100, open: 1, high: 1, low: 1, close: 1 }, { time: 105, open: 1, high: 1, low: 1, close: 1 }],
  });

  store.recordFarazCoverage(item.id, {
    timeframeSeconds: 5,
    retryCount: 4,
    chartUpToDate: true,
    ranges: [{ from: 100, to: 105, status: "source_missing" }],
  });
  const recorded = store.recordFarazCoverage(item.id, {
    timeframeSeconds: 5,
    retryCount: 4,
    chartUpToDate: true,
    ranges: [{ from: 100, to: 105, status: "complete" }],
  });

  assert.equal(recorded.farazCoverage.chartUpToDate, true);
  assert.equal(recorded.farazCoverage.checkedFrom, 100);
  assert.equal(recorded.farazCoverage.checkedTo, 105);
  assert.deepEqual(recorded.farazCoverage.ranges.map(({ from, to, status }) => ({ from, to, status })), [
    { from: 100, to: 105, status: "complete" },
  ]);
  const persisted = JSON.parse(fs.readFileSync(item.metaPath, "utf8"));
  assert.equal(persisted.farazCoverage.checkedFrom, "1970-01-01 03:31:40 Asia/Tehran");
  assert.equal(persisted.farazCoverage.checkedTo, "1970-01-01 03:31:45 Asia/Tehran");
  assert.deepEqual(persisted.farazCoverage.ranges.map(({ from, to, status }) => ({ from, to, status })), [
    { from: "1970-01-01 03:31:40 Asia/Tehran", to: "1970-01-01 03:31:45 Asia/Tehran", status: "complete" },
  ]);
  assert.equal(/"(?:from|to|checkedFrom|checkedTo)":\s*\d/.test(JSON.stringify(persisted)), false);
  const freshStore = createRawResourceStore({ rootDir });
  assert.deepEqual(freshStore.get(item.id).metadata.farazCoverage, recorded.farazCoverage);
  assert.deepEqual(JSON.parse(fs.readFileSync(item.metaPath, "utf8")), persisted);
});

test("FARAZ empty coverage marks only its own RAW file checked", async (t) => {
  const { createRawResourceStore } = await import("../../server/raw-resource-store.js");
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "raw-coverage-scope-"));
  t.after(() => fs.rmSync(rootDir, { recursive: true, force: true }));
  const store = createRawResourceStore({ rootDir });
  const rows = [100, 105].map((time) => ({ time, open: 1, high: 1, low: 1, close: 1 }));
  const first = store.write({ broker: "FXCM", symbol: "ONE", timeframe: "5S", candles: rows });
  const second = store.write({ broker: "FXCM", symbol: "TWO", timeframe: "5S", candles: rows });
  const metadata = store.recordFarazCoverage(first.id, {
    timeframeSeconds: 5, ranges: [{ from: 100, to: 105, status: "source_missing" }],
  });
  assert.equal(metadata.farazCoverage.chartUpToDate, true);
  assert.equal(metadata.farazCoverage.status, "faraz_checked");
  assert.equal(store.list().find((item) => item.id === second.id).metadata.farazCoverage, undefined);
});

test("RAW store persists a readable gap-check checkpoint even when no gaps exist", async (t) => {
  const { createRawResourceStore } = await import("../../server/raw-resource-store.js");
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "raw-checkpoint-"));
  t.after(() => fs.rmSync(rootDir, { recursive: true, force: true }));
  const store = createRawResourceStore({ rootDir });
  const rows = [100, 105].map((time) => ({ time, open: 1, high: 1, low: 1, close: 1 }));
  const item = store.write({ broker: "FXCM", symbol: "USOIL", timeframe: "5S", candles: rows });
  const runtime = store.recordFarazCoverage(item.id, { timeframeSeconds: 5, ranges: [], checkedThrough: 105, mode: "gap-full" });
  const persisted = JSON.parse(fs.readFileSync(item.metaPath, "utf8"));

  assert.equal(runtime.farazCoverage.checkedThrough, 105);
  assert.equal(persisted.farazCoverage.checkedThrough, "1970-01-01 03:31:45 Asia/Tehran");
  assert.equal(persisted.farazCoverage.lastMode, "gap-full");
});

test("RAW migration reports first and preserves the legacy file as migrated after applying", async (t) => {
  const { migrateFlatRawFiles } = await import("../../server/migrate-raw-resources.js");
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "raw-migrate-"));
  t.after(() => fs.rmSync(rootDir, { recursive: true, force: true }));
  const legacy = path.join(rootDir, "RAW TEST_PAIR 5S FROM 100 TO 105.json");
  fs.writeFileSync(legacy, JSON.stringify([
    { time: 100, open: 1, high: 1, low: 1, close: 1 },
    { time: 105, open: 1, high: 1, low: 1, close: 1 },
  ]));
  assert.equal(migrateFlatRawFiles({ rootDir, apply: false }).candidates.length, 1);
  assert.equal(fs.existsSync(legacy), true);
  const report = migrateFlatRawFiles({ rootDir, apply: true });
  assert.equal(report.moved.length, 1);
  assert.equal(fs.existsSync(`${legacy}.migrated`), true);
  assert.match(report.moved[0].id, /^TEST\/PAIR\//);
});
