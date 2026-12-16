import test from "node:test";
import assert from "node:assert/strict";

import { cacheClearLayers, clearDrawingStorage, clearIndicatorStorage, selectedCacheLayers } from "../../src/features/indicator-cache.js";

function storageWith(keys) {
  const values = new Map(keys.map((key) => [key, "value"]));
  return {
    get length() { return values.size; },
    key(index) { return [...values.keys()][index] ?? null; },
    removeItem(key) { values.delete(key); },
    has(key) { return values.has(key); },
  };
}

test("symbol cache clearing removes every file context for that symbol only", () => {
  const first = "market-canvas:file-a:indicator-settings:v1";
  const second = "market-canvas:file-b:indicator-overrides:v1";
  const other = "market-canvas:file-c:indicator-settings:v1";
  const storage = storageWith([first, second, other]);

  assert.equal(clearIndicatorStorage(storage, {
    scope: "symbol",
    fileIds: ["file-a", "file-b"],
  }), 2);
  assert.equal(storage.has(first), false);
  assert.equal(storage.has(second), false);
  assert.equal(storage.has(other), true);
});

test("cache scopes expose secret only for all charts", () => {
  assert.equal(cacheClearLayers("current").includes("secret"), false);
  assert.equal(cacheClearLayers("all").includes("secret"), true);
  assert.equal(cacheClearLayers("symbol").includes("drawings"), true);
});

test("selected cache layers reject secret for a symbol-scoped clear", () => {
  assert.deepEqual(
    selectedCacheLayers("symbol", ["calculations", "secret", "drawings"]),
    ["calculations", "drawings"],
  );
});

test("drawing cache clearing honors the selected chart scope", () => {
  const first = "market-canvas:file-a:drawings";
  const other = "market-canvas:file-b:drawings";
  const storage = storageWith([first, other]);

  assert.equal(clearDrawingStorage(storage, { scope: "symbol", fileId: "file-a" }), 1);
  assert.equal(storage.has(first), false);
  assert.equal(storage.has(other), true);
});
import { cacheManagerMarkup, cacheSavedAge } from "../../src/features/calculation-cache-manager.js";
test("project cache formats Saved with elapsed seconds and removes the resume option", () => {
  const saved = Date.UTC(2026, 11, 1);
  const elapsed = (12 * 86400 + 10 * 3600 + 23 * 60 + 32) * 1_000;
  assert.equal(cacheSavedAge(new Date(saved).toISOString(), saved + elapsed), "12d  10h  23m  32s ago");
  assert.equal(cacheSavedAge(saved / 1_000, saved + 3_900), "3s ago");
  assert.equal(cacheSavedAge(saved / 1_000, saved - 50), "0s ago");
  assert.doesNotMatch(cacheManagerMarkup(() => ""), /data-cache-resume|Continue Live after load/);
});
