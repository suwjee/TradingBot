import { createErrorJournal } from "./server/error-journal.js";
import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { finished } from 'node:stream/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { fetch as localFetch } from 'undici';
import { createFarazCandleApi, parseResolutionToSeconds } from './server/faraz-candle-api.js';
import { createChartTransferBundle, importChartTransferBundle } from './server/chart-transfer.js';
import { runIndicatorRangeCalculation, withIndicatorRawSnapshot } from './server/indicator-range-input.js';
import { migrateFlatRawFiles } from './server/migrate-raw-resources.js';
import { createRawResourceStore } from './server/raw-resource-store.js';
import { createCandleFileHandler } from './server/candle-file-response.js';
import { resolveLocalStatePaths } from './server/local-state-paths.js';
import { createCalculationCoordinator, parseEngineConcurrency } from './server/calculation-coordinator.js';
import { readBoundedBody } from './server/request-body.js';
import { createWorkspacePreferencesApi, readWorkspacePreferences } from './server/workspace-preferences.js';
import { createAdvancedAlertBackground } from './server/advanced-alert-background.js';
import { localApiIndex, sendApiJson, sendApiMethodNotAllowed, useApiRoute } from './server/api-routing.js';
import { projectCacheUsage, storedFileUsage } from './server/project-cache-usage.js';
import { createForexCalendar } from './server/forex-calendar.js';
import { createProgressChannels } from './server/progress-channels.js';
import { assertRawInputUnchanged, captureRawInputIdentity, RawInputChangedError } from './server/raw-input-identity.js';
import { createRawUpdateGate, rawApplyPaused } from './server/raw-update-gate.js';
import { writeAtomicCalculationCache, writeCalculationCache } from './server/calculation-cache.js';
import { calculationDirectories, calculationFiles, calculationRecordFile, isCacheId, normalizeCalculationName,
  parseCalculationRecord, readCalculationMetadata, updateCalculationNames, writeCalculationRecord } from './server/calculation-records.js';
import { isCalculationReportId, isLiveReportId, liveReportLocation } from './src/features/manual-review/tab.js';
import { createLiveEngineSessions, LiveEngineError, startLiveEngineWorker } from './server/live-engine-sessions.js';
import { indicatorDigest, restoreRawSnapshot, serializeLiveIndicator } from './server/live-engine-recovery.js';
import { chartWatchOptions, preserveOpenChart } from './server/ui-live-update.js';
import { createChartScreenshotApi } from './server/chart-screenshot.js';
import { createRealtimeClock } from './server/realtime-clock.js';
import { parseCookingStrategy } from './src/features/cooking/strategy.js';
import { chartTimeframes } from './src/features/chart-timeframes.js';

// Anchor source paths to this config and local state to the chart-owned subtree.
// Vite may be launched from either the repository root or apps/chart.
const chartRoot = path.dirname(fileURLToPath(import.meta.url));
const workspaceRoot = path.resolve(chartRoot, '..', '..');
const localState = resolveLocalStatePaths(workspaceRoot);
const runtimeInstance = randomUUID();
const launcherSession = process.env.TRADINGBOT_LAUNCHER_SESSION || runtimeInstance;
const errorJournal = createErrorJournal(localState.cache);
const inputDir = localState.raw;
const rawStore = createRawResourceStore({ rootDir: inputDir });
const rawUpdateGate = createRawUpdateGate();
const isRawFilePaused = id => rawUpdateGate.hasPauses() && rawUpdateGate.isPaused(rawStore.get(id)?.chartId);
const bridgePath = path.join(workspaceRoot, 'engine', 'bridge', 'trading_pipeline.py');
const liveBridgePath = path.join(workspaceRoot, 'engine', 'bridge', 'live_pipeline.py');
const cookingBridgePath = path.join(workspaceRoot, 'engine', 'bridge', 'cooking_conditions.py');
const cookingCatalogPath = path.join(workspaceRoot, 'engine', 'bridge', 'cooking_catalog.json');
const pipelineRoot = path.join(workspaceRoot, 'engine', 'pipeline');
const enginePath = path.join(pipelineRoot, 'reaction_engine.py');
const blueEnginePath = path.join(pipelineRoot, 'blue_line_detector.py');
const aEnginePath = path.join(pipelineRoot, 'a_zone_detector.py');
const sEnginePath = path.join(pipelineRoot, 's_zone_detector.py');
const eEnginePath = path.join(pipelineRoot, 'e_zone_detector.py');
const stopAllEnginePath = path.join(pipelineRoot, 'lifecycle_engine.py');
const orderEnginePath = path.join(pipelineRoot, 'order_audit_engine.py');
const directionPolicyPath = path.join(pipelineRoot, 'direction_policy.py');
const coreUtilsPath = path.join(pipelineRoot, 'core_utils.py');
const primaryEnginePath = path.join(pipelineRoot, 'PL_PH_detector.py');
const trueFalseEnginePath = path.join(pipelineRoot, 'true_false.py');
const positionSourcePaths = [
  path.join(workspaceRoot, 'engine', 'buy_algorithm.py'),
  path.join(workspaceRoot, 'engine', 'sell_algorithm.py'),
  path.join(pipelineRoot, 'position_rules.py'),
];
const indicatorRangeInputPath = path.join(chartRoot, 'server', 'indicator-range-input.js');
const calculationSources = [bridgePath, enginePath, blueEnginePath, aEnginePath, sEnginePath, eEnginePath, stopAllEnginePath, orderEnginePath, directionPolicyPath, coreUtilsPath, primaryEnginePath, trueFalseEnginePath, ...positionSourcePaths, indicatorRangeInputPath];
const pythonCommand = process.env.TRADINGBOT_PYTHON || 'python';
let launcherUpdate = null;
const engineArgs = ['--engine', enginePath, '--blue-engine', blueEnginePath, '--a-engine', aEnginePath,
  '--s-engine', sEnginePath, '--e-engine', eEnginePath, '--stopall-engine', stopAllEnginePath];
// Limit polling to UI and Engine sources on VMware shared folders. RAW, cache and server
// sources stay outside the watcher so an edit cannot restart the workstation.
const useVitePolling = process.env.TRADINGBOT_VITE_POLLING !== 'false';
const vitePollingInterval = Math.max(500, Number(process.env.TRADINGBOT_VITE_POLL_INTERVAL_MS) || 1_500);
const engineStyles = path.join(workspaceRoot, 'engine', 'styles');
const liveUpdateEngineSources = [liveBridgePath, ...calculationSources.filter(file => file.endsWith('.py'))];
const viteWatchOptions = chartWatchOptions({
  chartRoot, engineStyles, engineSources: liveUpdateEngineSources,
  enabled: useVitePolling, interval: vitePollingInterval,
});

function calculationSourceFingerprint(additionalSources = []) {
  const hash = createHash('sha256');
  for (const file of [...calculationSources, ...additionalSources]) {
    // Content, not mtimes or version labels: same-size edits and preserved file
    // timestamps must invalidate an in-flight calculation. Basenames keep
    // the identity portable between real checkouts of these maintained files.
    hash.update(path.basename(file));
    hash.update('\0');
    hash.update(createHash('sha256').update(fs.readFileSync(file)).digest());
  }
  return hash.digest('hex');
}

function liveSourceFingerprint(sourceFingerprint) {
  try {
    return createHash('sha256').update(sourceFingerprint).update(fs.readFileSync(liveBridgePath)).digest('hex');
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

function calculationSourceRevision(live) {
  const sourceFingerprint = calculationSourceFingerprint();
  return { sourceFingerprint, workerFingerprint: live ? liveSourceFingerprint(sourceFingerprint) : null };
}

function assertCalculationSources({ sourceFingerprint, workerFingerprint }) {
  const current = calculationSourceRevision(Boolean(workerFingerprint));
  if (current.sourceFingerprint !== sourceFingerprint || current.workerFingerprint !== workerFingerprint) {
    throw new LiveEngineError(409, 'Calculation sources changed during execution. Retry after the source update finishes.', 'ENGINE_CHANGED');
  }
}

async function retryChangedCalculationSources(run, report) {
  try {
    return await run();
  } catch (error) {
    if (error.code !== 'ENGINE_CHANGED') throw error;
    report({ status: 'started', label: 'Retry with updated calculation sources' });
    return run();
  }
}
// Durable, human-navigable cache root.  Calculation results must never rely on
// Vite's process memory: restarting the dev server must preserve the exact
// serialized payload and each chart source gets an independent drawing file.
const primaryCacheRoot = localState.cache;
const drawingsDir = path.join(primaryCacheRoot, 'drawings');
const calculationsDir = path.join(primaryCacheRoot, 'indicator-calculations');
const templatesDir = path.join(primaryCacheRoot, 'indicator-templates');
const templatesPath = path.join(templatesDir, 'templates.json');
const progressChannels = createProgressChannels();
const calculationCoordinator = createCalculationCoordinator({
  maxActive: parseEngineConcurrency(process.env.TRADINGBOT_MAX_ENGINE_CONCURRENCY),
});
const activeDetectorChildren = new Set();
const liveEngineSessions = createLiveEngineSessions();
const liveReports = new Map();
const liveSerializations = new WeakMap();
let calculationClearRevision = 0;
const symbolClearRevisions = new Map();

function shutdownCalculations() {
  calculationCoordinator.close();
  liveEngineSessions.close();
  liveReports.clear();
  for (const child of activeDetectorChildren) child.kill();
  progressChannels.close();
}

function publishProgress(requestId, event) {
  progressChannels.publish(requestId, event);
}

function cacheSegment(value, fallback) {
  const cleaned = String(value ?? '')
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
  return cleaned && cleaned !== '.' && cleaned !== '..' ? cleaned : fallback;
}

function identityDigest(identity) {
  return createHash('sha256').update(String(identity)).digest('hex').slice(0, 16);
}

function drawingPath(item) {
  const symbol = cacheSegment(item.symbol, 'unnamed-symbol');
  const identity = item.chartId || item.id;
  return path.join(drawingsDir, symbol, `chart-${identityDigest(identity)}.json`);
}

function legacyDrawingPath(item) {
  const symbol = cacheSegment(item.symbol, 'unnamed-symbol');
  const source = cacheSegment(path.basename(item.id, '.json'), 'source');
  return path.join(drawingsDir, symbol, `${source}--${identityDigest(item.id)}.json`);
}

function resolveDrawingPath(item) {
  const target = drawingPath(item);
  if (fs.existsSync(target)) return target;
  const legacy = legacyDrawingPath(item);
  if (!fs.existsSync(legacy)) return target;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(legacy, target);
  return target;
}

function calculationPath(item, request, runId) {
  const symbol = cacheSegment(item.symbol, 'unnamed-symbol');
  const timeframe = `${request.timeframe}s`;
  const direction = cacheSegment(request.direction, 'direction');
  const filename = `${request.from}-${request.to}--${identityDigest(runId)}.json`;
  return path.join(calculationsDir, symbol, timeframe, direction, filename);
}

function calculationMetadataPath(calculationFile) {
  return `${calculationFile}.info.json`;
}

function calculationId(calculationFile) {
  return path.relative(calculationsDir, calculationFile).split(path.sep).join('/');
}

function calculationMetadata(item, request, reportId) {
  return {
    calculationId: reportId,
    chartId: item.chartId || null,
    symbol: item.symbol,
    broker: item.broker,
    sourceFile: item.id,
    timeframe: request.timeframe,
    chartTimeframe: request.chartTimeframe,
    rawTimeframeSeconds: parseResolutionToSeconds(item.timeframe),
    calculatedAt: new Date().toISOString(),
    direction: request.direction,
    from: request.from,
    to: request.to,
  };
}

function resolveCalculationReport(id) {
  const parts = typeof id === 'string' ? id.split('/') : [];
  if (parts.length !== 4) return null;
  const [symbol, timeframe, direction, filename] = parts;
  if (!/^[a-zA-Z0-9._-]{1,72}$/.test(symbol) || !/^\d+s$/.test(timeframe)
    || !/^(bullish|bearish)$/.test(direction) || !/^\d+-\d+--[a-f0-9]{16}\.json$/.test(filename)) return null;
  const file = path.resolve(calculationsDir, symbol, timeframe, direction, filename);
  return file.startsWith(`${path.resolve(calculationsDir)}${path.sep}`) && fs.existsSync(file) ? file : null;
}

function activeCalculationPath(symbol, timeframe, chartKey) {
  return path.join(calculationsDir, symbol, 'active', timeframe, `${chartKey}.json`);
}

function savedCalculationLocation(item, chartTimeframe, cacheId) {
  return { symbol: cacheSegment(item.symbol, 'unnamed-symbol'), timeframe: `${chartTimeframe}s`,
    chartKey: identityDigest(item.chartId || item.id), cacheId };
}

function legacyCacheId(file) {
  return createHash('sha256').update(calculationId(file)).digest('hex').slice(0, 32);
}

function listSavedCalculations(symbols = calculationDirectories(calculationsDir)) {
  const entries = new Map();
  function legacy(file, metadata, type, fallbackTimeframe) {
    if (!metadata) return;
    const cacheId = legacyCacheId(file);
    if (!entries.has(cacheId)) entries.set(cacheId, { file, type, metadata: {
      ...metadata, cacheId, chartTimeframe: metadata.chartTimeframe || fallbackTimeframe || metadata.timeframe,
    } });
    else entries.get(cacheId).legacyFile = file;
  }
  for (const symbol of symbols) {
    const root = path.join(calculationsDir, symbol);
    const active = path.join(root, 'active');
    for (const timeframe of calculationDirectories(active)) {
      const folder = path.join(active, timeframe);
      for (const chartKey of calculationDirectories(folder)) {
        const chartFolder = path.join(folder, chartKey);
        for (const name of calculationFiles(chartFolder)) {
          if (!/^[a-f0-9]{32}\.cache$/.test(name)) continue;
          const file = path.join(chartFolder, name);
          const metadata = readCalculationMetadata(file);
          if (metadata?.cacheId === name.slice(0, -6)) entries.set(metadata.cacheId, { file, metadata, type: 'saved' });
        }
      }
      for (const name of calculationFiles(folder)) {
        if (!/^[a-f0-9]{16}\.json$/.test(name)) continue;
        const file = path.join(folder, name);
        legacy(file, readCalculationRecord(file)?.snapshot?.calculation, 'active', Number(timeframe.slice(0, -1)));
      }
    }
    for (const timeframe of calculationDirectories(root).filter(name => /^\d+s$/.test(name))) {
      for (const direction of ['bullish', 'bearish']) {
        const folder = path.join(root, timeframe, direction);
        for (const name of calculationFiles(folder)) {
          if (!/^\d+-\d+--[a-f0-9]{16}\.json$/.test(name)) continue;
          const file = path.join(folder, name);
          const metadata = readCalculationRecord(calculationMetadataPath(file));
          const [from, to] = name.split('--')[0].split('-').map(Number);
          legacy(file, metadata || { symbol, direction, timeframe: Number(timeframe.slice(0, -1)), from, to,
            calculationId: calculationId(file), calculatedAt: fs.statSync(file).mtime.toISOString() }, 'report');
        }
      }
    }
  }
  return [...entries.values()].sort((a, b) => Date.parse(b.metadata.calculatedAt) - Date.parse(a.metadata.calculatedAt)
    || b.metadata.cacheId.localeCompare(a.metadata.cacheId));
}

function sameCalculationChart(metadata, item) {
  return metadata.chartId ? metadata.chartId === item.chartId : metadata.sourceFile === item.id;
}

function calculationCacheInventory(items) {
  const byChart = new Map(items.map(item => [item.chartId, item]));
  const byFile = new Map(items.map(item => [item.id, item]));
  return listSavedCalculations().map(({ metadata, type, file, legacyFile }) => {
    const item = metadata.chartId ? byChart.get(metadata.chartId) : byFile.get(metadata.sourceFile);
    const { recovery: _recovery, ...publicMetadata } = metadata;
    const sourceBroker = metadata.sourceFile?.split('/').length > 1 ? metadata.sourceFile.split('/')[0] : null;
    const report = metadata.calculationId && !isLiveReportId(metadata.calculationId) ? resolveCalculationReport(metadata.calculationId) : null;
    const files = new Set([file, legacyFile, report].filter(Boolean));
    for (const target of [...files]) {
      if (!target.endsWith('.json')) continue;
      files.add(calculationMetadataPath(target));
      files.add(`${target}.raw-sha256`);
    }
    const bytes = [...files].reduce((sum, target) => sum + storedFileUsage(target).bytes, 0);
    return { ...publicMetadata, bytes, chartId: metadata.chartId || item?.chartId, currentSourceFile: item?.id,
      broker: item?.broker || metadata.broker || sourceBroker, mode: metadata.mode || (type === 'report' ? 'snapshot' : 'live') };
  });
}

function findSavedCalculation(item, chartTimeframe, cacheId) {
  const location = savedCalculationLocation(item, chartTimeframe, cacheId);
  if (cacheId) {
    const file = calculationRecordFile(calculationsDir, location);
    const metadata = readCalculationMetadata(file);
    if (metadata?.cacheId === cacheId && sameCalculationChart(metadata, item)) return { file, metadata, type: 'saved' };
  }
  return listSavedCalculations([location.symbol]).find(({ metadata }) => sameCalculationChart(metadata, item)
    && metadata.chartTimeframe === chartTimeframe && (!cacheId || metadata.cacheId === cacheId));
}

function removedCalculation() {
  return new LiveEngineError(409, 'Calculation cache was cleared. Use Apply again.', 'CALCULATION_CACHE_CLEARED');
}

function guardSavedCalculation(item, chartTimeframe, cacheId) {
  if (!isCacheId(cacheId)) throw removedCalculation();
  const original = findSavedCalculation(item, chartTimeframe, cacheId);
  if (!original) throw removedCalculation();
  return () => {
    const current = original.type === 'saved'
      ? readCalculationMetadata(original.file) : fs.existsSync(original.file) && original.metadata;
    if (!current) throw removedCalculation();
    if (current.calculationId !== original.metadata.calculationId
        || (original.type !== 'saved' && fs.existsSync(calculationRecordFile(calculationsDir,
          savedCalculationLocation(item, chartTimeframe, cacheId))))) throw rawSnapshotSuperseded();
  };
}

function calculationClearGuard(symbol) {
  const revision = calculationClearRevision;
  const symbolRevision = symbolClearRevisions.get(symbol);
  return () => {
    if (calculationClearRevision !== revision || symbolClearRevisions.get(symbol) !== symbolRevision) {
      throw new LiveEngineError(409, 'Calculation cache was cleared. Use Apply again.', 'CALCULATION_CACHE_CLEARED');
    }
  };
}

function readCalculationRecord(file) {
  try {
    const text = fs.readFileSync(file, 'utf8');
    return file.endsWith('.cache') ? parseCalculationRecord(text) : JSON.parse(text);
  } catch (error) {
    if (error?.code === 'ENOENT' || error instanceof SyntaxError) return null;
    throw error;
  }
}

function sendCurrentCalculationReport(req, res, file) {
  const descriptor = fs.openSync(file, 'r');
  try {
    // Use the same open file for the validator and response across atomic replacements.
    const { ino, size, mtimeNs, ctimeNs } = fs.fstatSync(descriptor, { bigint: true });
    const tag = `"${ino}-${size}-${mtimeNs}-${ctimeNs}"`;
    res.setHeader('ETag', tag);
    if (req.headers['if-none-match'] === tag) {
      res.statusCode = 304;
      res.end();
      return;
    }
    const text = fs.readFileSync(descriptor, 'utf8');
    const { payload, snapshot } = file.endsWith('.cache') ? parseCalculationRecord(text) : JSON.parse(text);
    res.end(JSON.stringify({ payload, snapshot }));
  } finally {
    fs.closeSync(descriptor);
  }
}

function livePublication(item, request, to, payload, sourceFingerprint, workerFingerprint, tabId, cacheId, trace) {
  const location = savedCalculationLocation(item, request.chartTimeframe, cacheId);
  const { symbol, timeframe, chartKey } = location;
  const reportId = `live/${symbol}/${timeframe}/${chartKey}/${cacheId}/${randomUUID().replaceAll('-', '')}`;
  let serialized = liveSerializations.get(payload);
  if (!serialized) {
    serialized = serializeLiveIndicator(payload);
    liveSerializations.set(payload, serialized);
  }
  const { output, resultDigest } = serialized;
  const proof = {
    chartId: item.chartId, tabId, cacheId, request, to, workerFingerprint, cached: true,
    rawBytes: item.metadata.dataBytes, rawSha256: item.metadata.dataSha256, resultDigest,
  };
  const calculation = { ...calculationMetadata(item, { ...request, to }, reportId), cacheId, mode: 'live' };
  const file = calculationRecordFile(calculationsDir, location);
  const execution = trace?.snapshot();
  const reportTiming = nextReportTiming(file, calculation, payload.timings, execution);
  const snapshot = JSON.stringify({ timezone: 'Asia/Tehran', calculation,
    execution: execution?.mode === 'apply' ? execution : undefined, reportTiming });
  const report = `{"payload":${output},"snapshot":${snapshot}}`;
  const provenance = JSON.stringify({ sourceFingerprint, proof });
  writeCalculationRecord(file, calculation,
    `{"payload":${output},"snapshot":${snapshot},"provenance":${provenance}}`);
  reportTimings.set(file, reportTiming);
  if (reportTimings.size > 32) reportTimings.delete(reportTimings.keys().next().value);
  liveReports.set(reportId, { report, symbol: item.symbol });
  if (liveReports.size > 16) liveReports.delete(liveReports.keys().next().value);
  return { calculationId: reportId, cacheId, output, proof,
    elapsedMs: execution?.mode === 'live' ? execution.durationMs : undefined };
}

const reportTimings = new Map();
const liveTimingLimit = 1000;

function nextReportTiming(file, calculation, timings, execution) {
  const timing = { id: calculation.calculationId, at: calculation.calculatedAt, from: calculation.from,
    to: calculation.to, durationMs: timings?.bridgeTotalMs ?? execution?.durationMs };
  if (execution?.mode === 'apply') {
    return { full: { ...timing, phasesMs: timings?.phasesMs, execution }, live: [] };
  }
  let previous = reportTimings.get(file);
  if (!previous && fs.existsSync(file)) {
    const stored = readCalculationRecord(file);
    previous = stored?.snapshot.reportTiming;
    if (!previous && stored?.snapshot.execution?.mode === 'apply') {
      const { calculation: base, execution } = stored.snapshot;
      previous = { full: { id: base.calculationId, at: base.calculatedAt, from: base.from, to: base.to,
        durationMs: stored.payload.timings?.bridgeTotalMs, phasesMs: stored.payload.timings?.phasesMs, execution } };
    }
  }
  return { full: previous?.full, live: [...(previous?.live || []).slice(1 - liveTimingLimit),
    { ...timing, elapsedMs: execution?.durationMs }] };
}

function calculationExecution(mode, started = performance.now()) {
  const events = [];
  function record({ status, label, durationMs }) {
    if (mode === 'apply') events.push({ status, label, at: Date.now(), elapsedMs: performance.now() - started, durationMs });
  }
  return { record, snapshot: () => ({ mode, durationMs: performance.now() - started, ...(mode === 'apply' && { events }) }) };
}

function engineCalculationArgs(dataPath, request, bounds, rawTimeframe) {
  return ['--data', dataPath, '--timeframe', String(request.timeframe),
    '--raw-timeframe', String(parseResolutionToSeconds(rawTimeframe)),
    '--from-time', String(bounds.fromTime), '--to-time', String(bounds.toTime),
    '--direction', request.direction, '--blue-lines', request.blueLines ? 'enabled' : 'disabled',
    '--a-zones', 'enabled', '--s-zones', 'enabled', '--bridge-output', '--extended-primary'];
}

function liveEngineSharingKey(chartId, tabId, workerFingerprint, rawTimeframe, request) {
  // A continuation always extends to the requested RAW tail, independently
  // of the end of the range that originally seeded this worker.
  return tabId && JSON.stringify([chartId, workerFingerprint, parseResolutionToSeconds(rawTimeframe),
    request.from, request.timeframe, request.chartTimeframe, request.direction, request.blueLines, request.bridgeOutput]);
}

function seedLiveEngine({ chartId, tabId, cacheId, workerFingerprint, request, sourcePath, args, onProgress, rawSha256, rawTimeframe, signal }) {
  signal?.throwIfAborted();
  const sharingKey = liveEngineSharingKey(chartId, tabId, workerFingerprint, rawTimeframe, request);
  return liveEngineSessions.seed({ chartId, tabId, cacheId, sourceFingerprint: workerFingerprint, request, rawSha256, sharingKey },
    () => startLiveEngineWorker({
      command: pythonCommand, args: [liveBridgePath, ...engineArgs, ...args],
      env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', PYTHONUTF8: '1',
        TRADINGBOT_LIVE_RAW_SOURCE: sourcePath, TRADINGBOT_LIVE_CHART_TIMEFRAME: String(request.chartTimeframe),
        TRADINGBOT_LIVE_SEED_PROGRESS: onProgress ? '1' : '0' },
      onProgress, signal,
    }));
}

function validLiveProof(proof, selected, tabId) {
  const request = proof?.request;
  return proof?.chartId === selected.chartId && proof.tabId === tabId
    && Number.isSafeInteger(proof.to) && request
    && Number.isSafeInteger(request.from) && Number.isSafeInteger(request.to)
    && request.from <= request.to && request.from <= proof.to
    && Number.isSafeInteger(request.timeframe) && request.timeframe > 0
    && Number.isSafeInteger(request.chartTimeframe) && request.chartTimeframe > 0
    && ['bullish', 'bearish'].includes(request.direction) && typeof request.blueLines === 'boolean';
}

const RAW_SNAPSHOT_SUPERSEDED = 'RAW_SNAPSHOT_SUPERSEDED';
const rawSnapshotSuperseded = () => new LiveEngineError(409, 'A newer RAW revision is available. Synchronizing the indicator.', RAW_SNAPSHOT_SUPERSEDED);
const realtimeHistoryRepairs = new Map();

function beginRealtimeHistoryRepair(chartId) {
  const repairs = realtimeHistoryRepairs.get(chartId) || new Set();
  const repair = {
    pinned: false,
    release() {
      repairs.delete(repair);
      if (!repairs.size) realtimeHistoryRepairs.delete(chartId);
    },
  };
  repairs.add(repair);
  realtimeHistoryRepairs.set(chartId, repairs);
  return repair;
}

function isRealtimeHistoryRepairActive(chartId, phase) {
  const repairs = realtimeHistoryRepairs.get(chartId);
  if (!repairs) return false;
  if (phase === 'recent') return true;
  for (const repair of repairs) if (!repair.pinned) return true;
  return false;
}

function sendLiveCalculationFailure(req, res, problem, fallbackStatus) {
  if (problem.code === RAW_SNAPSHOT_SUPERSEDED && req.headers['x-qg-realtime-sync'] === '1') {
    res.setHeader('X-QG-Realtime-Sync', '1');
    res.statusCode = 200;
  } else {
    res.statusCode = problem.status || fallbackStatus;
  }
  res.end(JSON.stringify({ error: problem.message, code: problem.code }));
}

async function recoverLiveEngine({ selected, proof, tabId, cacheId, workerFingerprint, onProgress, signal, historyRepair }) {
  if (!validLiveProof(proof, selected, tabId)) {
    throw new LiveEngineError(404, 'Run an indicator calculation with Apply in this tab before enabling automatic continuation.', 'NO_INDICATOR_CALCULATION');
  }
  const current = await captureRawInputIdentity(selected.dataPath, { includeBytes: true, signal });
  signal.throwIfAborted();
  if (current.sha256 !== selected.metadata.dataSha256) throw rawSnapshotSuperseded();
  if (historyRepair) historyRepair.pinned = true;
  const request = proof.request;
  const { bytes, ...identity } = current;
  const completedSeed = (seed, request, to) => ({
    token: seed.sessionId, fresh: { payload: seed.payload, request, to, identity },
  });
  const runSeed = (rows, sourcePath, applied, to, rawSha256, seedSignal = signal) => runIndicatorRangeCalculation({
    rows, sourcePath, from: applied.from, to, chartTimeframeSeconds: applied.chartTimeframe, signal: seedSignal,
    run: async (input, bounds, taskSignal) => {
      const seed = await seedLiveEngine({
        chartId: selected.chartId, tabId, cacheId, workerFingerprint, request: applied, sourcePath,
        args: engineCalculationArgs(input, applied, bounds, selected.timeframe),
        rawSha256, rawTimeframe: selected.timeframe, onProgress, signal: taskSignal,
      });
      checkSeed(seed, taskSignal);
      return seed;
    },
  });
  function checkSeed(seed, taskSignal = signal) {
    if (taskSignal.aborted && seed?.sessionId) liveEngineSessions.discard(seed.sessionId);
    taskSignal.throwIfAborted();
  }
  const decode = bytes => JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
  const snapshot = proof.workerFingerprint === workerFingerprint && restoreRawSnapshot(bytes, proof);
  if (snapshot) {
    const token = liveEngineSessions.resume({
      chartId: selected.chartId, tabId, cacheId, sourceFingerprint: workerFingerprint, request, proof,
      sharingKey: liveEngineSharingKey(selected.chartId, tabId, workerFingerprint, selected.timeframe, request),
    });
    if (token) return { token };
    const seed = await withIndicatorRawSnapshot(snapshot,
      (sourcePath, taskSignal) => runSeed(decode(snapshot), sourcePath, request, proof.to, proof.rawSha256, taskSignal), { signal })
      .catch(error => {
        signal.throwIfAborted();
        if (error.status === 429 || error.status === 503) throw error;
        return null;
      });
    checkSeed(seed);
    if (seed?.sessionId) {
      if (indicatorDigest(seed.payload) === proof.resultDigest) {
        const currentTo = Math.floor(selected.to / request.chartTimeframe) * request.chartTimeframe;
        if (snapshot === bytes && proof.to === currentTo) return completedSeed(seed, request, currentTo);
        return { token: seed.sessionId };
      }
      liveEngineSessions.discard(seed.sessionId);
    }
  }

  // Only this tab's applied range can initialize a replacement worker.
  // If its exact RAW prefix no longer exists, run it once on current RAW.
  const rows = decode(bytes);
  const first = rows.find(row => row.time >= request.from);
  if (!first) {
    throw new LiveEngineError(503, 'Waiting for RAW candles at the previously applied starting time.', 'RAW_RETRY');
  }
  const from = Math.floor(first.time / request.chartTimeframe) * request.chartTimeframe;
  const to = Math.floor(rows.at(-1).time / request.chartTimeframe) * request.chartTimeframe;
  const recoveredRequest = { ...request, from };
  const seed = await withIndicatorRawSnapshot(bytes, (snapshotPath, taskSignal) =>
    runSeed(rows, snapshotPath, recoveredRequest, to, current.sha256, taskSignal), { signal });
  checkSeed(seed);
  if (!seed.sessionId) throw new LiveEngineError(503, 'The indicator worker is unavailable. Retrying at the next check.');
  return completedSeed(seed, recoveredRequest, to);
}

function ensureStateDirectories() {
  fs.mkdirSync(drawingsDir, { recursive: true });
  fs.mkdirSync(calculationsDir, { recursive: true });
  fs.mkdirSync(templatesDir, { recursive: true });
}

function readTemplates() {
  if (!fs.existsSync(templatesPath)) return {};
  try {
    const value = JSON.parse(fs.readFileSync(templatesPath, 'utf8'));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}

function cacheFileCount(directory) {
  if (!fs.existsSync(directory)) return 0;
  let count = 0;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const child = path.join(directory, entry.name);
    if (entry.isDirectory()) count += cacheFileCount(child);
    else if (entry.isFile() && (entry.name.endsWith('.cache')
      || (entry.name.endsWith('.json') && !entry.name.endsWith('.info.json')))) count++;
  }
  return count;
}

function storedFileCount(directory) {
  if (!fs.existsSync(directory)) return 0;
  let count = 0;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const child = path.join(directory, entry.name);
    if (entry.isDirectory()) count += storedFileCount(child);
    else if (entry.isFile() && entry.name !== '.gitkeep') count++;
  }
  return count;
}

function removeChartArtifacts(item) {
  let drawingsCleared = 0;
  for (const target of new Set([drawingPath(item), legacyDrawingPath(item)])) {
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) continue;
    fs.unlinkSync(target);
    drawingsCleared += 1;
  }

  const owned = listSavedCalculations([cacheSegment(item.symbol, 'unnamed-symbol')])
    .filter(({ metadata }) => sameCalculationChart(metadata, item));
  for (const entry of owned) deleteSavedCalculation(entry);
  return { drawingsCleared, calculationFilesCleared: owned.length };
}

function deleteSavedCalculation({ file, metadata, type, legacyFile }) {
  // Remove the legacy source first so it cannot resurface after deleting the replacement.
  for (const target of [legacyFile, file].filter(Boolean)) {
    reportTimings.delete(target);
    fs.rmSync(target, { force: true });
    if (type === 'report' || target === legacyFile) {
      fs.rmSync(calculationMetadataPath(target), { force: true });
      fs.rmSync(`${target}.raw-sha256`, { force: true });
    }
  }
  for (const id of liveReports.keys()) {
    if (liveReportLocation(id)?.cacheId === metadata.cacheId || id === metadata.calculationId) liveReports.delete(id);
  }
}

function readBody(req, maxBytes = 100_000) {
  return readBoundedBody(req, maxBytes);
}

async function readJson(req, maxBytes = 100_000) {
  let body;
  try { body = JSON.parse(await readBody(req, maxBytes)); }
  catch { throw new Error('Request body must be valid JSON.'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Request body must be a JSON object.');
  return body;
}

function runDetector(args, onProgress = () => {}, signal, { script = bridgePath, input } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(new Error('Server is shutting down.')); return; }
    const child = spawn(pythonCommand, [script, ...engineArgs, ...args], {
      windowsHide: true,
      env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
      stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
    });
    activeDetectorChildren.add(child);
    const stopChild = () => child.kill();
    const releaseChild = () => {
      activeDetectorChildren.delete(child);
      signal?.removeEventListener('abort', stopChild);
    };
    signal?.addEventListener('abort', stopChild, { once: true });
    if (input !== undefined) {
      child.stdin.on('error', () => { /* The process result reports early exit. */ });
      child.stdin.end(JSON.stringify(input));
    }
    let stdout = '', stderr = '', stderrBuffer = '';
    child.stdout.on('data', (part) => { stdout += part; });
    child.stderr.on('data', (part) => {
      stderrBuffer += part;
      const lines = stderrBuffer.split(/\r?\n/);
      stderrBuffer = lines.pop();
      for (const line of lines) {
        if (!line.startsWith('QG_PROGRESS:')) { stderr += `${line}\n`; continue; }
        try { onProgress(JSON.parse(line.slice('QG_PROGRESS:'.length))); }
        catch { stderr += `${line}\n`; }
      }
    });
    child.on('error', (error) => { releaseChild(); reject(error); });
    child.on('close', (code) => {
      releaseChild();
      if (stderrBuffer) stderr += stderrBuffer;
      if (code !== 0) { reject(new Error(stderr || stdout || `Detector exited with ${code}`)); return; }
      if (stderr.trim()) errorJournal.report('WARN', 'ENGINE_BRIDGE_STDERR', new Error(stderr.trim()), {
        component: path.basename(script), action: 'Check the Engine bridge diagnostic for the calculation that completed.',
      });
      resolve(stdout);
    });
  });
}

function describeRawFile(item) {
  return {
    id: item.id,
    chartId: item.chartId || item.metadata?.chartId || null,
    symbol: item.symbol,
    broker: item.broker,
    timeframe: item.timeframe,
    from: item.from,
    to: item.to,
    createdAt: item.metadata.createdAt || null,
    updatedAt: item.metadata.updatedAt || item.savedAt,
    metadata: item.metadata,
    bytes: item.bytes, count: item.count, savedAt: item.savedAt,
  };
}

function inventory() {
  return rawStore.list().map(describeRawFile);
}

function localReadiness() {
  const launcherPid = Number(process.env.TRADINGBOT_LAUNCHER_PID);
  let launcherAlive = null;
  if (Number.isSafeInteger(launcherPid) && launcherPid > 0) {
    try { process.kill(launcherPid, 0); launcherAlive = true; }
    catch (error) { launcherAlive = error.code === 'EPERM'; }
  }
  return { ready: launcherAlive !== false, launcherAlive };
}

function localDataApi() {
  return {
    name: 'local-candle-data-api',
    configureServer(server) {
      const advancedAlerts = createAdvancedAlertBackground({
        cacheRoot: localState.cache,
        readPreferences: () => readWorkspacePreferences(localState.cache).preferences,
        getChart: chartId => rawStore.list().find(file => file.chartId === chartId),
        getCache: (scope, file) => findSavedCalculation(file, scope.chartTimeframe, scope.cacheId)?.metadata,
        isAppend: rawStore.hasCommittedAppend,
        rawSeconds: file => parseResolutionToSeconds(file.timeframe),
        sourceRevision: () => calculationSourceRevision(true),
        fetcher: (url, options) => {
          const address = server.httpServer?.address();
          if (!address || typeof address === 'string') return Promise.reject(new Error('Local HTTP service is unavailable.'));
          const host = address.family === 'IPv6' ? '[::1]' : '127.0.0.1';
          return localFetch(`http://${host}:${address.port}${url}`, options);
        },
        warn: (event, error, context) => errorJournal.report('WARN', event, error, context),
      });
      server.httpServer?.once('listening', () => advancedAlerts.start());
      server.watcher.once('close', () => advancedAlerts.stop());
      useApiRoute(server.middlewares, '/api/advanced-alert/state', ['GET'], (req, res) => {
        const after = Number(new URL(req.url || '/', 'http://localhost').searchParams.get('after'));
        return sendApiJson(res, 200, advancedAlerts.state(after));
      });
      const streams = new Set();
      const trackStream = handler => (req, res) => {
        streams.add(res);
        res.once('close', () => streams.delete(res));
        return handler(req, res);
      };
      const closeServer = server.close.bind(server);
      let closing;
      server.close = () => closing ??= (async () => {
        advancedAlerts.stop();
        // Give open SSE responses time to flush their final chunk before Vite destroys sockets.
        if (streams.size) {
          const drained = Promise.allSettled([...streams].map(res => {
            const flushed = finished(res, { cleanup: true });
            res.end();
            return flushed;
          }));
          await Promise.race([drained, delay(250, undefined, { ref: false })]);
        }
        return closeServer();
      })();
      const forex = createForexCalendar(localState.cache, {
        warn: (event, error, context) => errorJournal.report('WARN', event, error, context),
      });
      if (process.env.TRADINGBOT_LAUNCHER_PID) {
        const calendarTimer = setInterval(() => void forex.refresh(), 60_000);
        calendarTimer.unref();
        server.watcher.once('close', () => clearInterval(calendarTimer));
        void forex.refresh();
      }
      server.middlewares.use(errorJournal.observe);
      const reportLauncher = ({ event, level, message, update } = {}) => {
        if (event === 'PRODUCTION_RELEASE_STATUS') {
          if (update === null) launcherUpdate = null;
          else if (/^v?[0-9][A-Za-z0-9.+-]{0,78}$/.test(update?.currentVersion) &&
              /^v?[0-9][A-Za-z0-9.+-]{0,78}$/.test(update?.latestVersion) &&
              /^[a-f0-9]{40,64}$/.test(update?.revision) && update.currentVersion !== update.latestVersion) {
            const { currentVersion, latestVersion, revision } = update;
            launcherUpdate = { currentVersion, latestVersion, revision };
          }
          return;
        }
        if (typeof event !== 'string' || typeof message !== 'string' || !['ERROR', 'WARN'].includes(level)) return;
        errorJournal.report(level, event, message, { component: 'Launcher' });
      };
      const reportNodeWarning = warning => errorJournal.report('WARN', 'NODE_RUNTIME_WARNING', warning);
      const reportFatalError = error => errorJournal.report('ERROR', 'NODE_FATAL_ERROR', error);
      const viteLogger = server.config.logger;
      const originalViteLog = { warn: viteLogger.warn, error: viteLogger.error };
      for (const [method, level] of [['warn', 'WARN'], ['error', 'ERROR']]) {
        viteLogger[method] = function (message, options) {
          errorJournal.report(level, `VITE_${level}`, options?.error || new Error(message));
          return originalViteLog[method].call(this, message, options);
        };
      }
      process.on('tradingbot:launcher-diagnostic', reportLauncher);
      process.on('warning', reportNodeWarning);
      process.on('uncaughtExceptionMonitor', reportFatalError);
      server.watcher.once('close', () => {
        process.off('tradingbot:launcher-diagnostic', reportLauncher);
        process.off('warning', reportNodeWarning);
        process.off('uncaughtExceptionMonitor', reportFatalError);
        Object.assign(viteLogger, originalViteLog);
      });
      useApiRoute(server.middlewares, '/api/error-journal', ['GET', 'POST', 'DELETE'], errorJournal.api);
      useApiRoute(server.middlewares, '/api/health', ['GET'], (_req, res) => {
        const status = localReadiness();
        return status.ready ? sendApiJson(res, 200, status) : sendApiJson(res, 503,
          { ...status, code: 'LOCAL_LAUNCHER_STOPPED', error: 'The local launcher is stopped.' });
      });
      useApiRoute(server.middlewares, '/api/runtime', ['GET'], (_req, res) => {
        // A serving Chart remains usable while launcher supervision recovers.
        return sendApiJson(res, 200, { ...localReadiness(), ready: true, runtimeInstance, launcherSession, launcherUpdate,
          journalVersion: errorJournal.version(), warnings: errorJournal.warnings() });
      });
      useApiRoute(server.middlewares, '/api/forex-calendar', ['GET'], forex.api);
      useApiRoute(server.middlewares, '/api/app-cache/usage', ['GET'], (_req, res) => {
        return sendApiJson(res, 200, { layers: projectCacheUsage(localState) });
      });
      useApiRoute(server.middlewares, '/api/candle-files/clock', ['GET'], trackStream(createRealtimeClock()), { stream: true });
      useApiRoute(server.middlewares, '/api/workspace-preferences', ['GET', 'PATCH', 'DELETE'], createWorkspacePreferencesApi(localState.cache));
      useApiRoute(server.middlewares, '/api/chart-screenshot', ['POST'], createChartScreenshotApi({
        findChart: chartId => inventory().find(file => file.chartId === chartId),
      }));
      const progressOwners = new Map();
      function claimProgress(id, owner) {
        if (!id) return () => false;
        const owners = progressOwners.get(id) || new Set();
        progressOwners.set(id, owners);
        owners.add(owner);
        return () => {
          if (!owners.delete(owner) || owners.size) return false;
          progressOwners.delete(id);
          return true;
        };
      }
      ensureStateDirectories();
      server.watcher.once('close', shutdownCalculations);
      server.httpServer?.once('close', shutdownCalculations);
      useApiRoute(server.middlewares, '/api/cooking/conditions', ['GET', 'POST'], async (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        const client = new AbortController();
        const onClose = () => { if (!res.writableFinished) client.abort(); };
        res.once('close', onClose);
        try {
          if (req.method === 'GET') {
            res.end(await fs.promises.readFile(cookingCatalogPath));
            return;
          }
          const body = await readJson(req);
          const selected = rawStore.getListed(body.id);
          if (!selected || !body.chartId || selected.chartId !== body.chartId) {
            throw new Error('Open the RAW chart again before running Cooking.');
          }
          if (body.rawSha256 !== selected.metadata.dataSha256) throw new RawInputChangedError();
          const textStrategy = typeof body.strategy === 'string';
          const strategy = textStrategy
            ? parseCookingStrategy(body.strategy, JSON.parse(await fs.promises.readFile(cookingCatalogPath, 'utf8')))
            : { ...body, tf: body.timeframe };
          const from = strategy.from === '*' ? Number(selected.from) : strategy.from;
          const to = strategy.to === '*' ? Number(selected.to) : strategy.to;
          const rawSeconds = parseResolutionToSeconds(selected.timeframe);
          if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to)
              || from < Number(selected.from) || to > Number(selected.to) || from > to) {
            throw new Error('The range must be inside the open RAW chart.');
          }
          const compatible = timeframe => Number.isSafeInteger(timeframe) && timeframe >= rawSeconds
            && timeframe % rawSeconds === 0 && timeframe <= 86400;
          const timeframes = strategy.tf === '*'
            ? [...new Set([rawSeconds, ...chartTimeframes.map(({ s }) => s)])].filter(compatible)
            : [strategy.tf];
          const directions = strategy.direction === '*' ? ['bullish', 'bearish'] : [strategy.direction];
          if (!Number.isSafeInteger(rawSeconds) || rawSeconds < 1 || !timeframes.length
              || !timeframes.every(compatible) || !directions.every(direction => ['bullish', 'bearish'].includes(direction))) {
            throw new Error('Use a bullish or bearish trend and a timeframe compatible with the RAW interval.');
          }
          const sourcePath = selected.dataPath;
          const calculated = await calculationCoordinator.run(Symbol(), async (_publish, signal) => {
            const source = await captureRawInputIdentity(sourcePath, { signal });
            if (source.sha256 !== body.rawSha256) throw new RawInputChangedError();
            const cookingSources = [cookingBridgePath, cookingCatalogPath];
            const revision = calculationSourceFingerprint(cookingSources);
            const runs = [];
            for (const timeframe of timeframes) {
              for (const direction of directions) {
                signal.throwIfAborted();
                const args = engineCalculationArgs(sourcePath, { timeframe, direction, blueLines: true },
                  { fromTime: Number(selected.from), toTime: to }, selected.timeframe);
                let output;
                try {
                  output = await runDetector(args, undefined, signal, {
                    script: cookingBridgePath, input: { from, to, paths: strategy.paths, stages: strategy.stages },
                  });
                } catch (error) {
                  signal.throwIfAborted();
                  try { output = JSON.parse(error.message).error; }
                  catch { throw error; }
                  throw new Error(output || 'The condition calculation failed.');
                }
                runs.push({ timeframe, direction, ...JSON.parse(output) });
              }
            }
            await assertRawInputUnchanged(sourcePath, source, { signal });
            if (calculationSourceFingerprint(cookingSources) !== revision) {
              throw new LiveEngineError(409, 'Cooking calculation sources changed. Run again to use the current sources.');
            }
            return textStrategy ? { runs } : runs[0];
          }, undefined, { signal: client.signal });
          if (!client.signal.aborted) res.end(JSON.stringify(calculated));
        } catch (error) {
          if (!client.signal.aborted) {
            res.statusCode = error instanceof RawInputChangedError ? 409 : (error.status || 400);
            res.end(JSON.stringify({ error: error.message }));
          }
        } finally {
          res.off('close', onClose);
        }
      });
      useApiRoute(server.middlewares, '/api/reactions/progress', ['GET'], trackStream((req, res) => {
        const requestId = new URL(req.url ?? '', 'http://localhost').searchParams.get('requestId');
        if (!requestId || !/^[a-zA-Z0-9-]{8,80}$/.test(requestId)) return sendApiJson(res, 400, { error: 'Invalid progress request.' });
        if (progressChannels.shouldStopReconnect(requestId)) {
          res.writeHead(204, { 'Cache-Control': 'no-store' });
          res.end();
          return;
        }
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive' });
        res.write(': connected\n\n');
        const detach = progressChannels.attach(requestId, res);
        res.once('close', detach);
      }), { stream: true });
      useApiRoute(server.middlewares, '/api/symbols', ['GET'], (_req, res) => {
        return sendApiJson(res, 200, inventory());
      });
      useApiRoute(server.middlewares, '/api/info/{id}', ['GET', 'POST'], (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        try {
          const url = new URL(req.url ?? '/', 'http://localhost');
          let route;
          try { route = decodeURIComponent(url.pathname).replace(/^\/+/, ''); }
          catch { return sendApiJson(res, 400, { error: 'The calculation report path has invalid URL encoding.' }); }
          if (!isCalculationReportId(route)) return sendApiJson(res, 404, { error: 'A valid calculation report identity is required.' });
          const live = liveReportLocation(route);
          const canSave = Boolean(live) || isLiveReportId(route);
          if (req.method !== 'GET' && !(canSave && req.method === 'POST')) {
            return sendApiMethodNotAllowed(res, canSave ? 'GET, POST' : 'GET');
          }
          const currentFile = live && (live.cacheId ? calculationRecordFile(calculationsDir, live)
            : activeCalculationPath(live.symbol, live.timeframe, live.chartKey));
          if (req.method === 'GET' && url.searchParams.get('latest') === '1') {
            if (!live) return sendApiJson(res, 400, { error: 'This calculation does not have a live report.' });
            const upgraded = !live.cacheId && calculationRecordFile(calculationsDir, { ...live, cacheId: legacyCacheId(currentFile) });
            const file = upgraded && fs.existsSync(upgraded) ? upgraded : currentFile;
            if (!fs.existsSync(file)) return sendApiJson(res, 404, { code: 'NO_SAVED_CALCULATION',
              error: 'No current calculation is saved for this chart timeframe.' });
            sendCurrentCalculationReport(req, res, file);
            return;
          }
          if (canSave) {
            const { symbol, timeframe, chartKey, revision } = live || {};
            const file = live
              ? path.join(calculationsDir, symbol, 'live-reports', timeframe, chartKey, `${revision}.json`)
              : path.join(calculationsDir, `${route}.json`);
            if (fs.existsSync(file)) { res.end(fs.readFileSync(file)); return; }
            let output = liveReports.get(route)?.report;
            if (!output && live) {
              const active = readCalculationRecord(currentFile);
              if (active?.snapshot.calculation.calculationId === route) {
                output = JSON.stringify({ payload: active.payload, snapshot: active.snapshot });
              }
            }
            if (!output) return sendApiJson(res, 404, { error: 'The live report is unavailable. Update the indicator in its chart tab.' });
            if (req.method === 'POST') writeAtomicCalculationCache(file, output);
            res.end(output);
            return;
          }
          const calculationFile = resolveCalculationReport(route);
          if (!calculationFile) return sendApiJson(res, 404, { error: 'Calculation report was not found.' });
          const [symbol, timeframe, direction, filename] = route.split('/');
          const payload = JSON.parse(fs.readFileSync(calculationFile, 'utf8'));
          const metadataFile = calculationMetadataPath(calculationFile);
          const metadata = fs.existsSync(metadataFile)
            ? JSON.parse(fs.readFileSync(metadataFile, 'utf8'))
            : { calculationId: route, symbol, sourceFile: 'Legacy cache file', timeframe: Number(timeframe.slice(0, -1)), direction, from: Number(filename.split('--')[0].split('-')[0]), to: Number(filename.split('--')[0].split('-')[1]) };
          const { recovery: _recovery, execution, ...calculation } = metadata;
          res.end(JSON.stringify({ payload, snapshot: { timezone: 'Asia/Tehran', calculation, execution } }));
        } catch (error) {
          if (res.headersSent) { res.destroy(error); return; }
          errorJournal.capture(res, 'CALCULATION_REPORT_READ_FAILED', error, { route: '/api/info', method: req.method });
          return sendApiJson(res, 500, { error: 'The calculation report could not be read. See Error log for the cause.' });
        }
      }, { mount: '/api/info' });
      useApiRoute(server.middlewares, '/api/candle-files/delete', ['POST'], async (req, res) => {
        try {
          const { id } = await readJson(req);
          const valid = inventory().find((item) => item.id === id);
          if (!valid) { res.statusCode = 404; res.end(JSON.stringify({ error: 'Candle file was not found.' })); return; }
          if (rawUpdateGate.isPaused(valid.chartId)) {
            res.writeHead(409, { 'Content-Type': 'application/json' }).end(JSON.stringify(rawApplyPaused));
            return;
          }
          if (!rawStore.remove(valid.id)) { res.statusCode = 404; res.end(JSON.stringify({ error: 'Candle file was not found.' })); return; }
          const artifacts = removeChartArtifacts(valid);
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify({ ok: true, deleted: valid.id, ...artifacts }));
        } catch (error) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: error.message }));
        }
      });
      useApiRoute(server.middlewares, '/api/candle-files/cut', ['POST'], async (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        try {
          const body = await readJson(req);
          const id = typeof body.id === 'string' ? body.id : '';
          const from = Number(body.from), to = Number(body.to);
          const mode = body.mode === 'new' ? 'new' : body.mode === 'replace' ? 'replace' : '';
          if (!id || !mode || !Number.isSafeInteger(from) || !Number.isSafeInteger(to)) throw new Error('A valid file and inclusive candle range are required.');
          if (mode === 'replace' && isRawFilePaused(id)) {
            res.writeHead(409).end(JSON.stringify(rawApplyPaused));
            return;
          }
          const result = rawStore.cut(id, { from, to, mode });
          res.end(JSON.stringify({ ok: true, ...result }));
        } catch (error) {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: error.message }));
        }
      });
      useApiRoute(server.middlewares, '/api/candle-files/migrate', ['POST'], async (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        try {
          const body = await readJson(req);
          const report = migrateFlatRawFiles({ rootDir: inputDir, apply: body.apply === true,
            isFilePaused: isRawFilePaused });
          res.end(JSON.stringify({ ok: true, applied: body.apply === true, report }));
        } catch (error) {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: error.message }));
        }
      });
      useApiRoute(server.middlewares, '/api/candles', ['GET', 'HEAD'], createCandleFileHandler(rawStore, describeRawFile));
      useApiRoute(server.middlewares, '/api/app-cache/browser', ['DELETE'], (_req, res) => {
        res.writeHead(204, { 'Clear-Site-Data': '"cache"', 'Cache-Control': 'no-store' });
        res.end();
      });
      useApiRoute(server.middlewares, '/api/reactions/cache', ['DELETE'], (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        const url = new URL(req.url ?? '', 'http://localhost');
        const scope = url.searchParams.get('scope') || 'all';
        const availableLayers = new Set(['calculations', 'drawings', 'secret']);
        const suppliedLayers = url.searchParams.get('layers');
        const layers = suppliedLayers
          ? [...new Set(suppliedLayers.split(',').map((value) => value.trim()).filter((value) => availableLayers.has(value)))]
          : ['calculations'];
        if (!layers.length) {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: 'Select at least one server cache layer.' }));
          return;
        }
        let calculationTarget = calculationsDir;
        let drawingsTarget = drawingsDir;
        let symbol;
        if (scope === 'symbol') {
          symbol = url.searchParams.get('symbol') || '';
          const segment = cacheSegment(symbol, '');
          if (!symbol || !segment) {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: 'A valid chart symbol is required.' }));
            return;
          }
          calculationTarget = path.resolve(calculationsDir, segment);
          const cacheRoot = `${path.resolve(calculationsDir)}${path.sep}`;
          drawingsTarget = path.resolve(drawingsDir, segment);
          const drawingsRoot = `${path.resolve(drawingsDir)}${path.sep}`;
          if (!calculationTarget.startsWith(cacheRoot) || !drawingsTarget.startsWith(drawingsRoot)) {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: 'Invalid cache target.' }));
            return;
          }
        } else if (scope !== 'all') {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: 'Unknown cache clear scope.' }));
          return;
        }
        if (layers.includes('secret') && scope !== 'all') {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: 'The local FARAZ session can only be cleared for all charts.' }));
          return;
        }
        const filesCleared = layers.includes('calculations') ? cacheFileCount(calculationTarget) : 0;
        const drawingsCleared = layers.includes('drawings') ? storedFileCount(drawingsTarget) : 0;
        if (layers.includes('calculations')) {
          fs.rmSync(calculationTarget, { recursive: true, force: true });
          for (const file of reportTimings.keys()) {
            if (scope === 'all' || file.startsWith(calculationTarget + path.sep)) reportTimings.delete(file);
          }
          if (scope === 'all') {
            calculationClearRevision += 1;
            symbolClearRevisions.clear();
            liveReports.clear();
          } else {
            symbolClearRevisions.set(symbol, (symbolClearRevisions.get(symbol) || 0) + 1);
            for (const [id, report] of liveReports) if (report.symbol === symbol) liveReports.delete(id);
          }
        }
        if (layers.includes('drawings')) fs.rmSync(drawingsTarget, { recursive: true, force: true });
        fs.mkdirSync(calculationsDir, { recursive: true });
        fs.mkdirSync(drawingsDir, { recursive: true });
        const farazSessionPath = path.join(localState.secret, 'faraz-session.dpapi.json');
        const localSessionCleared = layers.includes('secret') && fs.existsSync(farazSessionPath);
        if (localSessionCleared) fs.unlinkSync(farazSessionPath);
        res.end(JSON.stringify({ filesCleared, drawingsCleared, localSessionCleared, layers, scope, symbol: scope === 'symbol' ? symbol : undefined }));
      });
      useApiRoute(server.middlewares, '/api/drawings', ['GET', 'PUT'], async (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        try {
          if (req.method === 'GET') {
            const query = new URL(req.url ?? '', 'http://localhost').searchParams;
            const id = query.get('id');
            const chartId = query.get('chartId');
            if (!id && !chartId) throw new Error('Drawing file identity is required');
            const item = inventory().find((candidate) => (chartId ? candidate.chartId === chartId : candidate.id === id));
            if (!item) throw new Error('Candle file not found');
            const target = resolveDrawingPath(item);
            res.end(fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '[]');
            return;
          }
          const body = await readJson(req);
          if ((!body.id && !body.chartId) || !Array.isArray(body.drawings)) throw new Error('Invalid drawings payload');
          const item = inventory().find((candidate) => body.chartId ? candidate.chartId === body.chartId : candidate.id === body.id);
          if (!item) throw new Error('Candle file not found');
          writeAtomicCalculationCache(drawingPath(item), JSON.stringify(body.drawings, null, 2));
          res.end(JSON.stringify({ saved: body.drawings.length }));
        } catch (error) {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: error.message }));
        }
      });
      useApiRoute(server.middlewares, '/api/chart-transfer/export', ['GET'], (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        try {
          const id = new URL(req.url ?? '', 'http://localhost').searchParams.get('id');
          const item = inventory().find((candidate) => candidate.id === id);
          if (!item) throw new Error('Candle file not found');
          const target = drawingPath(item);
          let drawings = [];
          if (fs.existsSync(target)) {
            const stored = JSON.parse(fs.readFileSync(target, 'utf8'));
            if (Array.isArray(stored)) drawings = stored;
          }
          res.end(JSON.stringify(createChartTransferBundle({ item, candles: rawStore.read(item.id), drawings, drawingFilename: path.basename(target) })));
        } catch (error) {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: error.message }));
        }
      });
      useApiRoute(server.middlewares, '/api/chart-transfer/import', ['POST'], async (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        try {
          const { item, drawings } = importChartTransferBundle({
            bundle: await readJson(req, 50_000_000),
            rawStore,
            saveDrawings: (importedItem, importedDrawings) => {
              const target = drawingPath(importedItem);
              fs.mkdirSync(path.dirname(target), { recursive: true });
              fs.writeFileSync(target, JSON.stringify(importedDrawings, null, 2), 'utf8');
            },
          });
          res.end(JSON.stringify({ ok: true, id: item.id, symbol: item.symbol, broker: item.broker, timeframe: item.timeframe, drawings }));
        } catch (error) {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: error.message }));
        }
      });
      useApiRoute(server.middlewares, '/api/indicator-templates', ['GET', 'PUT'], async (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        try {
          if (req.method === 'GET') { res.end(JSON.stringify(readTemplates())); return; }
          const { templates } = await readJson(req);
          if (!templates || typeof templates !== 'object' || Array.isArray(templates)) throw new Error('Templates must be an object');
          const names = Object.keys(templates);
          if (names.length > 100 || names.some((name) => !name.trim() || name.length > 80)) throw new Error('Invalid template name');
          fs.mkdirSync(templatesDir, { recursive: true });
          fs.writeFileSync(templatesPath, JSON.stringify(templates, null, 2), 'utf8');
          res.end(JSON.stringify({ saved: names.length }));
        } catch (error) {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: error.message }));
        }
      });
      useApiRoute(server.middlewares, '/api/reactions/source', ['GET'], (_req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        try {
          res.end(JSON.stringify({ sourceFingerprint: calculationSourceFingerprint() }));
        } catch {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: 'Calculation source identity is unavailable' }));
        }
      });
      useApiRoute(server.middlewares, '/api/reactions/caches', ['GET', 'PATCH', 'DELETE'], async (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        try {
          if (req.method === 'GET') {
            const chartId = new URL(req.url ?? '', 'http://localhost').searchParams.get('chartId');
            const items = inventory();
            const caches = calculationCacheInventory(items);
            const names = updateCalculationNames(calculationsDir, caches);
            const entries = caches.filter(entry => !chartId || entry.chartId === chartId)
              .map(entry => ({ ...entry, name: names[entry.cacheId] }));
            const brokers = [...new Set(items.map(item => item.broker).filter(Boolean))];
            res.end(JSON.stringify({ entries, brokers }));
            return;
          }
          const body = await readJson(req).catch(() => null);
          if (req.method === 'PATCH') {
            const cacheId = body?.cacheId;
            const name = normalizeCalculationName(body?.name);
            if (!isCacheId(cacheId) || !name) throw new LiveEngineError(400, 'Enter a cache name of up to 96 characters.');
            const caches = calculationCacheInventory(inventory());
            if (!caches.some(entry => entry.cacheId === cacheId)) throw new LiveEngineError(404, 'Calculation cache not found.');
            const names = updateCalculationNames(calculationsDir, caches, { cacheId, name });
            res.end(JSON.stringify({ cacheId, name: names[cacheId] }));
            return;
          }
          if (!Array.isArray(body?.ids) || !body.ids.length || !body.ids.every(isCacheId)) {
            throw new LiveEngineError(400, 'Select valid calculation cache IDs.');
          }
          const ids = new Set(body.ids);
          const deleted = [];
          for (const entry of listSavedCalculations()) {
            if (!ids.has(entry.metadata.cacheId)) continue;
            deleteSavedCalculation(entry);
            deleted.push(entry.metadata.cacheId);
          }
          res.end(JSON.stringify({ deleted }));
        } catch (error) {
          res.statusCode = error.status || 500;
          res.end(JSON.stringify({ error: error.message }));
        }
      });
      useApiRoute(server.middlewares, '/api/reactions/cached', ['GET'], (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        try {
          const query = new URL(req.url ?? '', 'http://localhost').searchParams;
          const chartId = query.get('chartId') || null;
          const chartTimeframe = Number(query.get('chartTimeframe'));
          const tabId = query.get('tabId');
          const cacheId = query.get('cacheId');
          if (!Number.isSafeInteger(chartTimeframe) || chartTimeframe < 1
              || (cacheId !== null && !isCacheId(cacheId))
              || !/^[a-zA-Z0-9-]{8,80}$/.test(tabId || '')) {
            throw new LiveEngineError(400, 'Invalid chart timeframe or indicator tab identity.');
          }
          // A live append can rename the RAW between chart load and cache restore.
          const item = rawStore.getListed(query.get('id')) || (chartId && inventory().find(file => file.chartId === chartId));
          if (!item || (item.chartId || null) !== chartId) throw new LiveEngineError(404, 'Chart not found.');
          const entry = findSavedCalculation(item, chartTimeframe, cacheId);
          const stored = entry && readCalculationRecord(entry.file);
          const { recovery, ...calculation } = entry?.metadata || {};
          const record = entry?.type !== 'report' ? stored : stored && { payload: stored,
            snapshot: { timezone: 'Asia/Tehran', calculation }, provenance: recovery || {
              sourceFingerprint: null,
              proof: { chartId, request: { ...calculation, blueLines: true, bridgeOutput: true }, to: calculation.to },
            } };
          if (!record) throw new LiveEngineError(404, 'No saved calculation for this chart timeframe.', 'NO_SAVED_CALCULATION');
          const { payload, snapshot, provenance } = record;
          res.end(JSON.stringify({ payload, snapshot: { ...snapshot, calculation: {
            ...snapshot.calculation, cacheId: entry.metadata.cacheId,
          } }, sourceFingerprint: provenance.sourceFingerprint,
            proof: { ...provenance.proof, cacheId: entry.metadata.cacheId, cached: true, tabId } }));
        } catch (error) {
          res.statusCode = error.status || 500;
          res.end(JSON.stringify({ error: error.message, code: error.code }));
        }
      });
      useApiRoute(server.middlewares, '/api/reactions/release', ['POST'], async (req, res) => {
        const owner = await readJson(req, 2_048).catch(() => null);
        if (!owner || typeof owner.chartId !== 'string' || !owner.chartId ||
            typeof owner.tabId !== 'string' || !/^[a-zA-Z0-9-]{8,80}$/.test(owner.tabId) ||
            typeof owner.sessionId !== 'string' || !/^[a-f0-9]{32}$/.test(owner.sessionId) ||
            !isCacheId(owner.cacheId)) {
          res.writeHead(400).end();
          return;
        }
        liveEngineSessions.release(owner);
        res.writeHead(204).end();
      });

      useApiRoute(server.middlewares, '/api/reactions/continue', ['POST'], async (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        let requestId = null;
        let releaseProgress = () => false;
        const client = new AbortController();
        const disconnect = () => {
          if (res.writableFinished) return;
          client.abort();
          if (releaseProgress()) progressChannels.cancel(requestId, { status: 'failed', label: 'Calculation cancelled' });
        };
        res.once('close', disconnect);
        const trace = calculationExecution('live');
        const report = event => { trace.record(event); publishProgress(requestId, event); };
        let historyRepair;
        try {
          const { id, chartId, tabId = null, sessionId, keepAlive, proof, rawSha256, requestId: progressId } = await readJson(req).catch(error => { throw new LiveEngineError(400, error.message); });
          client.signal.throwIfAborted();
          if (typeof progressId === 'string' && /^[a-zA-Z0-9-]{8,80}$/.test(progressId)) {
            requestId = progressId;
            releaseProgress = claimProgress(requestId, client);
          }
          if (typeof id !== 'string' || typeof chartId !== 'string' || !chartId ||
              (rawSha256 !== undefined && (typeof rawSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(rawSha256))) ||
              (tabId !== null && (typeof tabId !== 'string' || !/^[a-zA-Z0-9-]{8,80}$/.test(tabId))) ||
              (sessionId != null && (typeof sessionId !== 'string' || !/^[a-f0-9]{32}$/.test(sessionId)))) {
            throw new LiveEngineError(400, 'A valid live indicator session and RAW identity are required.');
          }
          function readLiveRevision() {
            const revision = calculationSourceRevision(true);
            if (!revision.workerFingerprint)
              throw new LiveEngineError(503, 'The live Engine is unavailable. Retrying at the next check.');
            return revision;
          }
          const revision = readLiveRevision();
          const selected = rawStore.get(id);
          if (!selected || selected.chartId !== chartId || (rawSha256 && selected.metadata.dataSha256 !== rawSha256))
            throw rawSnapshotSuperseded();
          const { dataPath, metadata } = selected;
          const validProof = validLiveProof(proof, selected, tabId);
          const cacheId = validProof && proof.cacheId ? proof.cacheId : randomUUID().replaceAll('-', '');
          const assertSaved = validProof && proof.cacheId
            ? guardSavedCalculation(selected, proof.request.chartTimeframe, cacheId) : () => {};
          const assertCacheNotCleared = calculationClearGuard(selected.symbol);
          async function verifyLiveRaw(identity, signal) {
            try { await assertRawInputUnchanged(dataPath, identity, { signal }); }
            catch (error) {
              if (!(error instanceof RawInputChangedError) || !rawStore.canServeAppendSnapshot(selected)) throw error;
            }
          }
          const sessionFor = (token, revision) => ({ chartId, tabId, cacheId, sessionId: token,
            sourceFingerprint: revision.workerFingerprint });
          function advance(token, revision, {
            reportProgress = requestId ? report : undefined, ownsCalculationSlot = false, signal = client.signal,
          } = {}) {
            let rawIdentity;
            async function validate(includeBytes, delta, taskSignal) {
              taskSignal.throwIfAborted();
              if (delta) {
                if (!rawStore.canServeAppendSnapshot(selected)) throw rawSnapshotSuperseded();
              } else if (rawIdentity) {
                await verifyLiveRaw(rawIdentity, taskSignal);
              }
              try { assertCalculationSources(revision); }
              catch (error) { liveEngineSessions.discard(token); throw error; }
              if (delta || rawIdentity) return;
              const { bytes, ...identity } = await captureRawInputIdentity(dataPath, { includeBytes, signal: taskSignal });
              if (identity.sha256 !== metadata.dataSha256) throw rawSnapshotSuperseded();
              rawIdentity = identity;
              return bytes;
            }
            return liveEngineSessions.advance({
              ...sessionFor(token, revision), rawSha256: metadata.dataSha256, rawTo: selected.to, data: dataPath,
            }, { validate, reportProgress, signal, allowSharing: !ownsCalculationSlot,
              schedule: ownsCalculationSlot ? undefined : (work, options) => calculationCoordinator.run(Symbol(), work, undefined, options),
              readAppend: base => rawStore.readAppendDelta(selected, base), publish(payload, request) {
              const to = Math.floor(selected.to / request.chartTimeframe) * request.chartTimeframe;
              assertCacheNotCleared();
              assertSaved();
              trace.record({ status: 'started', label: 'Publish calculation revision' });
              return livePublication(selected, request, to, payload, revision.sourceFingerprint, revision.workerFingerprint, tabId, cacheId, trace);
            } });
          }
          let result;
          let { sourceFingerprint } = revision;
          try {
            if (keepAlive === true) {
              liveEngineSessions.keepAlive(sessionFor(sessionId, revision));
              res.statusCode = 204;
              res.end();
              return;
            }
            report({ status: 'started', label: 'Validate RAW checkpoint' });
            result = await advance(sessionId, revision);
          } catch (error) {
            client.signal.throwIfAborted();
            const lostSession = ['LIVE_SESSION_EXPIRED', 'LIVE_SESSION_CLOSED', 'LIVE_ENGINE_TIMEOUT',
              'LIVE_ENGINE_FAILED', 'LIVE_ENGINE_PROTOCOL'].includes(error.code);
            const staleHistory = ['ENGINE_CHANGED', 'RAW_CHANGED'].includes(error.code);
            if (!lostSession && !(proof && staleHistory)) throw error;
            if (validProof && error.code === 'RAW_CHANGED' && req.headers['x-qg-realtime-sync'] === '1') {
              historyRepair = beginRealtimeHistoryRepair(chartId);
            }
            const recovered = await retryChangedCalculationSources(() => {
              client.signal.throwIfAborted();
              const revision = readLiveRevision();
              const { sourceFingerprint, workerFingerprint } = revision;
              const key = JSON.stringify(['live-recovery', chartId, tabId, sessionId, proof, metadata.dataSha256, workerFingerprint]);
              return calculationCoordinator.run(key, async (publish, signal) => {
                assertCalculationSources(revision);
                publish({ status: 'started', label: 'Recover live Engine checkpoint' });
                const { token, fresh } = await recoverLiveEngine({ selected, proof, tabId, cacheId, workerFingerprint,
                  onProgress: publish, signal, historyRepair });
                try {
                  let result;
                  if (fresh) {
                    // The seed already calculated through the current RAW tail.
                    await verifyLiveRaw(fresh.identity, signal);
                    signal.throwIfAborted();
                    assertCalculationSources(revision);
                    liveEngineSessions.keepAlive(sessionFor(token, revision));
                    assertCacheNotCleared();
                    assertSaved();
                    trace.record({ status: 'started', label: 'Publish recovered calculation revision' });
                    result = livePublication(selected, fresh.request, fresh.to, fresh.payload, sourceFingerprint, workerFingerprint, tabId, cacheId, trace);
                    liveEngineSessions.recordCheckpoint(token, result.proof);
                  } else {
                    result = await advance(token, revision, { reportProgress: publish, ownsCalculationSlot: true, signal });
                  }
                  return { result, token, sourceFingerprint };
                } catch (recoveryError) { liveEngineSessions.discard(token); throw recoveryError; }
              }, report, { signal: client.signal });
            }, report);
            client.signal.throwIfAborted();
            result = recovered.result;
            sourceFingerprint = recovered.sourceFingerprint;
            res.setHeader('X-QG-Live-Session', recovered.token);
          }
          client.signal.throwIfAborted();
          res.setHeader('X-QG-Source-Fingerprint', sourceFingerprint);
          res.setHeader('X-QG-Calculation-Id', result.calculationId);
          res.setHeader('X-QG-Cache-Id', result.cacheId);
          if (Number.isFinite(result.elapsedMs)) res.setHeader('X-QG-Live-Elapsed-Ms', result.elapsedMs.toFixed(2));
          res.setHeader('X-QG-Live-Proof', JSON.stringify(result.proof));
          report({ status: 'finished', label: 'Response ready' });
          res.end(result.output);
        } catch (error) {
          if (res.destroyed) return;
          const problem = error instanceof RawInputChangedError ? rawSnapshotSuperseded() : error;
          if (![RAW_SNAPSHOT_SUPERSEDED, 'ENGINE_CHANGED', 'CALCULATION_CACHE_CLEARED'].includes(problem.code))
            errorJournal.capture(res, 'LIVE_CALCULATION_FAILED', problem, { requestId });
          report({ status: 'failed', label: problem.message });
          sendLiveCalculationFailure(req, res, problem, 500);
        } finally {
          historyRepair?.release();
          releaseProgress();
          res.off('close', disconnect);
        }
      });
      useApiRoute(server.middlewares, '/api/reactions', ['POST'], async (req, res) => {
        const requestStarted = performance.now();
        const trace = calculationExecution(req.headers['x-qg-realtime-sync'] === '1' ? 'live' : 'apply', requestStarted);
        let requestId = null;
        let pinnedRaw = false;
        let historyRepair;
        let resumeRawUpdates;
        let releaseProgress = () => false;
        const client = new AbortController();
        const disconnect = () => {
          if (res.writableFinished) return;
          client.abort();
          if (releaseProgress()) progressChannels.cancel(requestId, { status: 'failed', label: 'Calculation cancelled' });
        };
        res.once('close', disconnect);
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        try {
          const body = JSON.parse(await readBody(req));
          client.signal.throwIfAborted();
          requestId = typeof body.requestId === 'string' && /^[a-zA-Z0-9-]{8,80}$/.test(body.requestId) ? body.requestId : null;
          releaseProgress = claimProgress(requestId, client);
          if (body.rawSha256 !== undefined) {
            if (typeof body.rawSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(body.rawSha256))
              throw new LiveEngineError(400, 'A valid RAW digest is required.');
            pinnedRaw = true;
          }
          const manualApply = body.manualApply === true;
          const valid = rawStore.getListed(body.id);
          if (pinnedRaw && (!valid || valid.metadata.dataSha256 !== body.rawSha256)) {
            if (manualApply) throw new LiveEngineError(409, 'The RAW changed before Apply started.', 'RAW_APPLY_STALE');
            throw rawSnapshotSuperseded();
          }
          if (!valid) throw new Error('Candle file not found');
          if (body.chartId && body.chartId !== valid.chartId) throw new Error('Chart identity does not match the selected RAW file');
          const assertCacheNotCleared = calculationClearGuard(valid.symbol);
          const timeframe = Number(body.timeframe), chartTimeframe = Number(body.chartTimeframe), from = Number(body.from), to = Number(body.to);
          if (!Number.isInteger(timeframe) || timeframe < 1 || !Number.isInteger(chartTimeframe) || chartTimeframe < 1
            || !Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from > to) throw new Error('Invalid indicator range or timeframe');
          const existingCacheId = body.rebuildCached === true ? body.cacheId : null;
          const assertSaved = body.rebuildCached === true
            ? guardSavedCalculation(valid, chartTimeframe, existingCacheId) : () => {};
          const cacheId = existingCacheId || randomUUID().replaceAll('-', '');
          const sourceFromBucket = Math.floor(Number(valid.from) / chartTimeframe) * chartTimeframe;
          const sourceToBucket = Math.floor(Number(valid.to) / chartTimeframe) * chartTimeframe;
          if (from % chartTimeframe !== 0 || to % chartTimeframe !== 0 || from < sourceFromBucket || to > sourceToBucket) {
            throw new Error('Indicator range must use available chart-candle boundaries');
          }
          if (!['bullish', 'bearish'].includes(body.direction)) throw new Error('Invalid reaction direction');
          if (typeof body.blueLines !== 'boolean') throw new Error('Invalid Blue Line setting');
          const sourcePath = valid.dataPath;
          const inputScope = from === sourceFromBucket && to === sourceToBucket ? 'complete-source' : 'selected-range';
          const bridgeOutput = true;
          const calculationRequest = { timeframe, chartTimeframe, from, to, direction: body.direction, blueLines: body.blueLines, bridgeOutput };
          const liveRequested = body.liveSession === true;
          const tabId = body.tabId ?? null;
          if (tabId !== null && (typeof tabId !== 'string' || !/^[a-zA-Z0-9-]{8,80}$/.test(tabId))) {
            throw new Error('Invalid indicator tab identity');
          }
          if (manualApply) {
            const pause = rawUpdateGate.pause(valid.chartId);
            resumeRawUpdates = pause.release;
            if (pause.drained) await pause.drained;
            client.signal.throwIfAborted();
          }
          if (pinnedRaw && liveRequested && req.headers['x-qg-realtime-sync'] === '1') {
            historyRepair = beginRealtimeHistoryRepair(valid.chartId);
          }
          async function calculate(publish, signal) {
            const rawCheckStarted = performance.now();
            publish({ status: 'started', label: 'Verify RAW input' });
            const { bytes: selectedBytes, ...rawIdentity } = await captureRawInputIdentity(sourcePath, { includeBytes: true, signal });
            if (rawIdentity.sha256 !== valid.metadata.dataSha256) throw new RawInputChangedError();
            if (historyRepair) historyRepair.pinned = true;
            publish({ status: 'completed', label: 'Verify RAW input', durationMs: performance.now() - rawCheckStarted });
            const revision = calculationSourceRevision(liveRequested && valid.chartId);
            const { workerFingerprint } = revision;
            let jobDetectorMs = 0;
            let jobLiveSessionId = null;
            const runCalculation = async (snapshotPath, calculationInputPath, bounds, taskSignal) => {
              taskSignal.throwIfAborted();
              const detectorStarted = performance.now();
              publish({ status: 'started', label: 'Start Python calculation' });
              const args = engineCalculationArgs(calculationInputPath, calculationRequest, bounds, valid.timeframe);
              let result;
              if (workerFingerprint) {
                try {
                  const seed = await seedLiveEngine({ chartId: valid.chartId, tabId, cacheId, workerFingerprint,
                    request: calculationRequest, sourcePath: snapshotPath, args, onProgress: publish, rawSha256: rawIdentity.sha256,
                    rawTimeframe: valid.timeframe, signal: taskSignal });
                  jobLiveSessionId = seed.sessionId;
                  taskSignal.throwIfAborted();
                  result = { payload: seed.payload };
                } catch {
                  taskSignal.throwIfAborted();
                  // The tab can still perform its manual calculation using the Engine.
                }
              }
              if (!result) result = { output: await runDetector(args, publish, taskSignal) };
              jobDetectorMs = performance.now() - detectorStarted;
              publish({ status: 'completed', label: 'Start Python calculation', durationMs: jobDetectorMs });
              return result;
            };
            try {
              // RAW commits may remove the original path before Python opens it.
              const result = await withIndicatorRawSnapshot(selectedBytes, (snapshotPath, taskSignal) => {
                const run = (input, bounds, runSignal) => runCalculation(snapshotPath, input, bounds, runSignal);
                if (inputScope === 'complete-source') return run(snapshotPath, { fromTime: from, toTime: Number(valid.to) }, taskSignal);
                const inputPreparationStarted = performance.now();
                publish({ status: 'started', label: 'Filter raw range' });
                const rows = JSON.parse(selectedBytes.toString('utf8').replace(/^\uFEFF/, ''));
                return runIndicatorRangeCalculation({
                  rows, sourcePath: snapshotPath, from, to, chartTimeframeSeconds: chartTimeframe,
                  onPrepared: () => publish({
                    status: 'completed', label: 'Filter raw range',
                    durationMs: performance.now() - inputPreparationStarted,
                  }),
                  run, signal: taskSignal,
                });
              }, { signal });
              const verifyStarted = performance.now();
              publish({ status: 'started', label: 'Verify calculation inputs' });
              let completedAfterAppend = false;
              try {
                await assertRawInputUnchanged(sourcePath, rawIdentity, { signal });
              } catch (error) {
                // A committed append renames the RAW after the Engine has read
                // it. Its byte-exact lineage must still reach the current RAW.
                if (!(error instanceof RawInputChangedError) || error.cause?.code !== 'ENOENT'
                    || !rawStore.canServeAppendSnapshot(valid)) throw error;
                completedAfterAppend = true;
              }
              signal.throwIfAborted();
              assertCalculationSources(revision);
              publish({ status: 'completed', label: 'Verify calculation inputs', durationMs: performance.now() - verifyStarted });
              return { ...result, ...revision, detectorMs: jobDetectorMs, liveSessionId: jobLiveSessionId, completedAfterAppend };
            } catch (error) {
              if (jobLiveSessionId) liveEngineSessions.discard(jobLiveSessionId);
              throw error;
            }
          }
          const calculated = await calculationCoordinator.run(Symbol(), (publish, signal) =>
            retryChangedCalculationSources(() => calculate(publish, signal), publish), event => {
            if (!client.signal.aborted) {
              trace.record(event);
              publishProgress(requestId, event);
            }
          }, { signal: client.signal });
          const { payload, detectorMs, liveSessionId, sourceFingerprint, workerFingerprint } = calculated;
          if (client.signal.aborted) {
            if (liveSessionId) liveEngineSessions.discard(liveSessionId);
            return;
          }
          let { output } = calculated;
          const cacheSaveStarted = performance.now();
          trace.record({ status: 'started', label: 'Save calculation result' });
          publishProgress(requestId, { status: 'started', label: 'Save calculation result' });
          if ((pinnedRaw || calculated.completedAfterAppend) && !rawStore.canServeAppendSnapshot(valid)) {
            if (liveSessionId) liveEngineSessions.discard(liveSessionId);
            throw new RawInputChangedError();
          }
          try {
            assertCacheNotCleared();
            assertSaved();
          } catch (error) {
            if (liveSessionId) liveEngineSessions.discard(liveSessionId);
            throw error;
          }
          if (liveRequested) {
            const live = livePublication(valid, calculationRequest, to, payload ?? JSON.parse(output), sourceFingerprint, workerFingerprint, tabId, cacheId, trace);
            if (liveSessionId) liveEngineSessions.recordCheckpoint(liveSessionId, live.proof);
            output ??= live.output;
            res.setHeader('X-QG-Live-Proof', JSON.stringify(live.proof));
            res.setHeader('X-QG-Calculation-Id', live.calculationId);
            res.setHeader('X-QG-Cache-Id', cacheId);
            if (Number.isFinite(live.elapsedMs)) res.setHeader('X-QG-Live-Elapsed-Ms', live.elapsedMs.toFixed(2));
          } else {
            const reportFile = calculationPath(valid, calculationRequest, randomUUID());
            const reportId = calculationId(reportFile);
            writeCalculationCache(reportFile, valid.metadata.dataSha256, output);
            trace.record({ status: 'completed', label: 'Save calculation payload', durationMs: performance.now() - cacheSaveStarted });
            writeAtomicCalculationCache(calculationMetadataPath(reportFile), JSON.stringify({
              ...calculationMetadata(valid, calculationRequest, reportId),
              mode: 'snapshot', execution: trace.snapshot(), recovery: { sourceFingerprint, proof: {
                chartId: valid.chartId, request: calculationRequest, to,
              } },
            }));
            res.setHeader('X-QG-Calculation-Id', reportId);
            res.setHeader('X-QG-Cache-Id', legacyCacheId(reportFile));
          }
          publishProgress(requestId, { status: 'completed', label: 'Save calculation result', durationMs: performance.now() - cacheSaveStarted });
          res.setHeader('X-QG-Cache', 'bypass');
          res.setHeader('X-QG-Input-Scope', inputScope);
          res.setHeader('X-QG-Source-Fingerprint', sourceFingerprint);
          if (liveSessionId) res.setHeader('X-QG-Live-Session', liveSessionId);
          res.setHeader('X-QG-Detector-Ms', detectorMs.toFixed(2));
          res.setHeader('X-QG-Cache-Read-Ms', '0.00');
          res.setHeader('X-QG-Server-Ms', (performance.now() - requestStarted).toFixed(2));
          res.setHeader('Server-Timing', `detector;dur=${detectorMs.toFixed(2)}, total;dur=${(performance.now() - requestStarted).toFixed(2)}`);
          publishProgress(requestId, { status: 'finished', label: 'Response ready', durationMs: performance.now() - requestStarted });
          res.end(output);
        } catch (error) {
          if (res.destroyed) return;
          const problem = pinnedRaw && error instanceof RawInputChangedError ? rawSnapshotSuperseded() : error;
          if (![RAW_SNAPSHOT_SUPERSEDED, 'RAW_APPLY_STALE', 'ENGINE_CHANGED'].includes(problem.code))
            errorJournal.capture(res, 'CALCULATION_FAILED', problem, { requestId });
          publishProgress(requestId, { status: 'failed', label: problem.message });
          sendLiveCalculationFailure(req, res, problem, 400);
        } finally {
          resumeRawUpdates?.();
          historyRepair?.release();
          releaseProgress();
          res.off('close', disconnect);
        }
      });
      return () => {
        server.middlewares.use((error, req, res, next) => {
          const route = (req.originalUrl || req.url || '').split('?')[0];
          if (!/^\/api(?:\/|$)/.test(route) || res.headersSent) return next(error);
          errorJournal.capture(res, 'API_HANDLER_FAILED', error, { route, method: req.method });
          return sendApiJson(res, 500, { code: 'API_HANDLER_FAILED', error: 'The local API operation failed. See Error log for the cause.' });
        });
      };
    },
  };
}

function infoPage() {
  // Serve the runtime review shell without requiring an .html extension.
  const pagePath = path.join(chartRoot, 'review.html');
  return {
    name: 'info-page',
    configureServer(server) {
      server.middlewares.use('/info', (req, res, next) => {
        const route = new URL(req.url ?? '/', 'http://localhost').pathname.replace(/^\//, '');
        if (req.method !== 'GET' || (route && !isCalculationReportId(route))) { next(); return; }
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(fs.readFileSync(pagePath, 'utf8'));
      });
    },
  };
}

export default defineConfig({
  plugins: [localDataApi(), createFarazCandleApi({ workspaceRoot, localStateRoot: localState.root, rawStore, rawUpdateGate, launcherSession,
    isRealtimeHistoryRepairActive, reportDiagnostic: errorJournal.report }),
    infoPage(), preserveOpenChart({ workspaceRoot, engineStyles, engineSources: liveUpdateEngineSources }), localApiIndex()],
  server: {
    port: 5173,
    strictPort: false,
    fs: {
      deny: ['**/.env', '**/.env.*', '**/*.{crt,pem}', '**/.git/**', '**/state/**', '**/tests/**', '**/engineering/archive/**', '**/engineering/verification/**'],
    },
    watch: viteWatchOptions,
    hmr: { overlay: false },
    // Browser diagnostics already have their own journal transport.
    forwardConsole: false,
  },
  build: {
    target: 'chrome89',
    rollupOptions: { input: { chart: path.join(chartRoot, 'index.html'), review: path.join(chartRoot, 'review.html') } },
  },
});
