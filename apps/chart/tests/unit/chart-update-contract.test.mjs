import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const mainSource = fs.readFileSync(new URL("../../src/main.js", import.meta.url), "utf8");
const exporterSource = fs.readFileSync(new URL("../../src/features/candle-export.js", import.meta.url), "utf8");
const appCss = fs.readFileSync(new URL("../../src/styles/app.css", import.meta.url), "utf8");
const viteSource = fs.readFileSync(new URL("../../vite.config.js", import.meta.url), "utf8");

test("chart toolbar leaves RAW updates and whole-file verification to Real-Time", () => {
  assert.doesNotMatch(mainSource, /updateDataBtn|updateChoiceModal|function runChartUpdate\(/);
  assert.doesNotMatch(appCss, /updateDataBtn|update-choice-dialog/);
  assert.match(mainSource, /runUpdate:\s*runRealtimeChartUpdate/);
  assert.match(mainSource, /verifyAll \? \{ verifyAll: true, catchUp, catchUpThrough, verificationBoundary \} : \{ phase \}/);
  assert.match(mainSource, /applyRealtimeCandles\(updatedFile, candles, corrections, gapCandles\)/);
});

test("FARAZ session checks normalize stored symbols without dropping bare Binance symbols", () => {
  assert.match(exporterSource, /function farazSymbol\(value\)/);
  assert.match(exporterSource, /saved\.symbols\.map\(value => normalizeFarazSymbol\(value\)\)\.filter\(Boolean\)/);
  assert.match(exporterSource, /return normalizeFarazSymbol\(value\) \|\| normalizeFarazSymbol\(defaultSymbol\)/);
  assert.match(exporterSource, /symbolName: farazSymbol\(\$id\(view, "candleExportSymbol"\)\.value\.trim\(\)\)/);
});

test("choosing a newer symbol aborts the obsolete chart-file request", () => {
  assert.match(mainSource, /symbolLoadController\?\.abort\(\)/);
  assert.match(mainSource, /signal:\s*controller\.signal/);
  assert.match(mainSource, /if \(loadRevision !== symbolLoadRevision\) return;/);
});

test("symbol inventory exposes non-secret RAW coverage metadata to chart updates", () => {
  assert.match(viteSource, /metadata:\s*item\.metadata,/);
});

test("the candle endpoint uses the read handler and the shared inventory descriptor", () => {
  assert.match(viteSource, /useApiRoute\(server\.middlewares, '\/api\/candles', \['GET', 'HEAD'\], createCandleFileHandler\(rawStore, describeRawFile\)\)/);
  assert.match(viteSource, /return rawStore\.list\(\)\.map\(describeRawFile\)/);
});

test("chart import and export keep the source filenames in the transfer manifest", () => {
  assert.match(mainSource, /chartTransferBtn/);
  assert.match(mainSource, /showDirectoryPicker\(\{ mode: "readwrite" \}\)/);
  assert.match(mainSource, /bundle\.manifest\.rawFile/);
  assert.match(mainSource, /bundle\.manifest\.metadataFile/);
  assert.match(mainSource, /bundle\.manifest\.drawingsFile/);
  assert.match(viteSource, /\/api\/chart-transfer\/export/);
  assert.match(viteSource, /drawingFilename: path\.basename\(target\)/);
  assert.match(viteSource, /\/api\/chart-transfer\/import/);
});

test("deleting a chart removes its RAW file and durable chart artifacts", () => {
  const deleteEndpoint = viteSource.split("useApiRoute(server.middlewares, '/api/candle-files/delete'")[1]
    .split("useApiRoute(server.middlewares, '/api/candle-files/cut'")[0];
  assert.match(deleteEndpoint, /rawStore\.remove\(valid\.id\)/);
  assert.match(deleteEndpoint, /removeChartArtifacts\(valid\)/);
  assert.match(mainSource, /market-canvas:\$\{item\.chartId \|\| item\.id\}:drawings/);
});

test("inventory refreshes coalesce while a symbols request is already running", () => {
  assert.match(mainSource, /let inventoryRefreshPromise = null/);
  assert.match(mainSource, /if \(inventoryRefreshPromise\) return inventoryRefreshPromise/);
  assert.match(mainSource, /inventoryRefreshPromise = trackedRefresh;\s*return trackedRefresh/);
});
