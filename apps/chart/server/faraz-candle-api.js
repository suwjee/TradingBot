import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { execFile, execFileSync } from "node:child_process";
import { chromium } from "playwright-core";
import { fileURLToPath } from "node:url";
import { pipeline } from "node:stream/promises";
import { setTimeout as delay } from "node:timers/promises";
import { useApiRoute } from "./api-routing.js";
import { resolveLocalStatePaths } from "./local-state-paths.js";
import { createRawResourceStore, RawPublicationBusy } from "./raw-resource-store.js";
import { createRawUpdateGate, rawApplyPaused } from "./raw-update-gate.js";
import { buildRawFilename, formatTehranMetadataTime, parseRawFilename } from "../src/features/raw-file-contract.js";
import { readBoundedBody } from "./request-body.js";
import { mergeChartUpdateCandles } from "./chart-update-merge.js";
import { fetchProvider } from "./provider-fetch.js";
import { firstUnverifiedRow, recordVerifiedGapBatch, recordVerifiedRows, summarizeVerifiedRows } from "./candle-verification.js";

const HISTORY_PATH = "/api/customer/trading-view/history";
const CHART_LIST_PATH = "/api/customer/chart-layout-v2/";
const AUTH_PROFILE_PATH = "/api/public/authentication/me";
const FARAZ_ORIGIN = "https://faraz.io";
const ALLOWED_HOSTS = new Set(["faraz.io", "ir3.faraz.io", "ir4.faraz.io"]);
const UNIT_SECONDS = { S: 1, M: 60, H: 3600, D: 86400, W: 604800 };
const MAX_PACKET_SIZE = 200_000;
const MAX_PACKETS = 200_000;
const MAX_RATE_LIMIT_MS = 60_000;
const MAX_PACKET_ATTEMPTS = 4;
const RETRY_BASE_DELAY_MS = 600;
const REQUEST_TIMEOUT_MS = 15_000;
const PASSIVE_AUTH_STATUS_MS = 30_000;
const PRIMARY_CONCURRENCY = 6;
const MAX_COVERAGE_RECOVERY_ROUNDS = 3;
const CHART_UPDATE_PACKET_SIZE = 1_000;
const CHART_UPDATE_RATE_LIMIT_MS = 30;
const VERIFICATION_READ_CONCURRENCY = 4;
const AUTOMATIC_VERIFICATION_PACKETS = 8;
const RECENT_VERIFICATION_LOOKBACK = 1_000;
const SESSION_FILE_VERSION = 3;
const LEGACY_DPAPI_SESSION_VERSION = 2;
const SESSION_TRANSFER_LIMIT = 8 * 1024 * 1024;
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function isLocalSessionTransfer(req) {
  const peer = req.socket?.remoteAddress;
  if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(peer) ||
      req.headers["x-tradingbot-session-transfer"] !== "1" ||
      (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin")) return false;
  try {
    const origin = new URL(req.headers.origin);
    return LOOPBACK_HOSTS.has(origin.hostname) &&
      origin.origin === `${req.socket.encrypted ? "https" : "http"}://${req.headers.host}`;
  } catch {
    return false;
  }
}

export function parseResolutionToSeconds(value) {
  const resolution = String(value ?? "").trim().toUpperCase();
  if (/^\d+$/.test(resolution)) return Math.max(1, Number(resolution));
  const match = resolution.match(/^(\d+)(S|M|H|D|W)$/);
  if (!match || Number(match[1]) < 1) {
    throw new Error("Timeframe must look like 1S, 30S, 1M, 4H, 1D, or 1W.");
  }
  return Number(match[1]) * UNIT_SECONDS[match[2]];
}

function farazHistoryResolution(resolution) {
  if (resolution.endsWith("M")) return resolution.slice(0, -1);
  if (resolution.endsWith("H")) return String(parseResolutionToSeconds(resolution) / UNIT_SECONDS.M);
  return resolution;
}

function usesSessionAlignedHistory(timeframeSeconds) {
  return timeframeSeconds < UNIT_SECONDS.D && timeframeSeconds % UNIT_SECONDS.M === 0
    && UNIT_SECONDS.H % timeframeSeconds !== 0;
}

export function normalizeHistoryPayload(payload) {
  return normalizeHistoryPayloadDetails(payload).candles;
}

export function normalizeHistoryPayloadDetails(payload, { strict = false } = {}) {
  const result = payload?.result && typeof payload.result === "object" ? payload.result : payload;
  if (result?.s === "no_data") return { candles: [], receivedRows: 0, rejectedRows: 0 };
  const t = Array.isArray(result?.t) ? result.t : [];
  const o = Array.isArray(result?.o) ? result.o : [];
  const h = Array.isArray(result?.h) ? result.h : [];
  const l = Array.isArray(result?.l) ? result.l : [];
  const c = Array.isArray(result?.c) ? result.c : [];
  const lengths = [t.length, o.length, h.length, l.length, c.length];
  if (!lengths.some(Boolean) && !Array.isArray(result?.t)) {
    throw new Error("FARAZ history response does not contain candle arrays.");
  }
  const rows = [];
  const receivedRows = Math.max(...lengths);
  let rejectedRows = receivedRows - Math.min(...lengths);
  for (let index = 0; index < Math.min(...lengths); index++) {
    if (strict && [t[index], o[index], h[index], l[index], c[index]].some(value =>
      typeof value !== "number" && (typeof value !== "string" || !value.trim()))) {
      rejectedRows++;
      continue;
    }
    const time = Number(t[index]);
    const candle = { time: strict ? time : Math.trunc(time), open: Number(o[index]), high: Number(h[index]), low: Number(l[index]), close: Number(c[index]) };
    if (!Number.isSafeInteger(candle.time) || candle.time <= 0
      || ![candle.open, candle.high, candle.low, candle.close].every(Number.isFinite)
      || candle.high < Math.max(candle.open, candle.close, candle.low)
      || candle.low > Math.min(candle.open, candle.close, candle.high)) {
      rejectedRows++;
      continue;
    }
    rows.push(candle);
  }
  return { candles: rows, receivedRows, rejectedRows };
}

export function mergeCandles(chunks, from, to) {
  const sorted = [];
  for (const chunk of chunks) {
    for (const candle of chunk) {
      if (candle.time >= from && candle.time <= to) sorted.push(candle);
    }
  }
  sorted.sort((left, right) => left.time - right.time);
  const candles = [];
  let duplicates = 0;
  let conflicts = 0;
  for (const candle of sorted) {
    const previous = candles.at(-1);
    if (!previous || previous.time !== candle.time) {
      candles.push(candle);
      continue;
    }
    duplicates++;
    if (previous.open !== candle.open || previous.high !== candle.high || previous.low !== candle.low || previous.close !== candle.close) conflicts++;
  }
  return { candles, duplicates, conflicts };
}

/**
 * Return every expected source-timeframe slot that is missing from a selected
 * range.  Unlike an adjacent-row check, this includes the leading and
 * trailing edges, so a response that starts late can never pass as complete.
 */
export function findCandleCoverageGaps(candles, { from, to, timeframeSeconds } = {}) {
  const timeframe = Number(timeframeSeconds);
  if (!Number.isFinite(from) || !Number.isFinite(to) || !Number.isSafeInteger(timeframe) || timeframe < 1 || from > to) {
    throw new Error("Coverage range and timeframe are invalid.");
  }
  const sessionAligned = usesSessionAlignedHistory(timeframe);
  // Intraday bars that do not divide the hour can follow the market session,
  // including an anchor change at a daylight-saving transition.
  const anchor = sessionAligned ? candles[0]?.time ?? from : 0;
  const firstExpected = anchor + Math.ceil((from - anchor) / timeframe) * timeframe;
  const lastExpected = sessionAligned ? to : Math.floor(to / timeframe) * timeframe;
  if (firstExpected > lastExpected) return [];
  const gaps = [];
  let expected = firstExpected;
  for (const candle of candles) {
    if (!Number.isSafeInteger(candle?.time) || candle.time < expected) continue;
    if (candle.time > lastExpected) break;
    const gapTo = expected + (Math.floor((candle.time - expected) / timeframe) - 1) * timeframe;
    if (gapTo >= expected) {
      gaps.push({
        key: `${expected}:${gapTo}:${timeframe}`,
        previousTime: expected - timeframe,
        nextTime: candle.time,
        from: expected,
        to: gapTo,
        missingCandles: (gapTo - expected) / timeframe + 1,
      });
    }
    expected = candle.time + timeframe;
  }
  if (expected <= lastExpected) {
    const gapTo = expected + Math.floor((lastExpected - expected) / timeframe) * timeframe;
    gaps.push({
      key: `${expected}:${gapTo}:${timeframe}`,
      previousTime: expected - timeframe,
      nextTime: gapTo + timeframe,
      from: expected,
      to: gapTo,
      missingCandles: (gapTo - expected) / timeframe + 1,
    });
  }
  return gaps;
}

export function buildCoverageRecoveryChunks(gaps, { from, to, timeframeSeconds, packetSize = 1000, startIndex = 0 } = {}) {
  const timeframe = Number(timeframeSeconds);
  const maximum = Math.max(1, Math.trunc(Number(packetSize) || 1000));
  if (!Number.isFinite(from) || !Number.isFinite(to) || !Number.isSafeInteger(timeframe) || timeframe < 1 || from > to) {
    throw new Error("Coverage recovery range and timeframe are invalid.");
  }
  const replayWindows = [];
  for (const gap of gaps || []) {
    const gapFrom = Math.max(from, Number(gap?.from));
    const gapTo = Math.min(to, Number(gap?.to));
    if (!Number.isFinite(gapFrom) || !Number.isFinite(gapTo) || gapFrom > gapTo) continue;
    replayWindows.push({
      from: Math.max(from, gapFrom - timeframe),
      to: Math.min(to, gapTo + timeframe),
    });
  }

  replayWindows.sort((left, right) => left.from - right.from || left.to - right.to);
  const mergedWindows = [];
  for (const window of replayWindows) {
    const previous = mergedWindows.at(-1);
    if (previous && window.from <= previous.to + timeframe) previous.to = Math.max(previous.to, window.to);
    else mergedWindows.push({ ...window });
  }

  const boundedWindows = [];
  for (const window of mergedWindows) {
    for (let cursor = window.from; cursor <= window.to;) {
      const chunkTo = Math.min(window.to, cursor + (maximum - 1) * timeframe);
      boundedWindows.push({ from: cursor, to: chunkTo });
      if (chunkTo >= window.to) break;
      cursor = chunkTo + timeframe;
    }
  }

  const packedWindows = [];
  for (const window of boundedWindows) {
    const previous = packedWindows.at(-1);
    const combinedSlots = previous ? Math.floor((window.to - previous.from) / timeframe) + 1 : Infinity;
    if (previous && combinedSlots <= maximum) previous.to = Math.max(previous.to, window.to);
    else packedWindows.push({ ...window });
  }

  let index = startIndex;
  return packedWindows.map((window) => ({
    index: index++, from: window.from, to: window.to,
    countback: Math.floor((window.to - window.from) / timeframe) + 1,
    firstDataRequest: false, latest: false, recovery: true,
  }));
}

function tehranDisplayTime(epochSeconds) {
  const value = Number(epochSeconds);
  return Number.isSafeInteger(value) && value > 0 ? formatTehranMetadataTime(value) : "—";
}

/**
 * This runs on the parsed temporary RAW file immediately before the atomic
 * move into data/raw. Keep timestamps inside the exact requested bounds.
 * Session-aligned exports can change grid phase across market closures.
 */
export function verifySavedCandles(candles, { from, to, timeframeSeconds, sessionAligned = false } = {}) {
  const rows = Array.isArray(candles) ? candles : [];
  const validRow = (candle) => candle && Object.keys(candle).length === 5
    && ["time", "open", "high", "low", "close"].every((key) => Object.hasOwn(candle, key))
    && Number.isSafeInteger(candle.time) && candle.time > 0
    && [candle.open, candle.high, candle.low, candle.close].every(Number.isFinite)
    && candle.high >= Math.max(candle.open, candle.close, candle.low)
    && candle.low <= Math.min(candle.open, candle.close, candle.high);
  const chronological = rows.length > 0 && rows.every((candle, index) => validRow(candle)
    && (!index || candle.time > rows[index - 1].time));
  const first = rows[0]?.time;
  const last = rows.at(-1)?.time;
  const bounds = Number.isFinite(from) && Number.isFinite(to)
    && rows.length > 0 && rows.every((candle) => candle.time >= from && candle.time <= to);
  const timeframe = Number(timeframeSeconds);
  const timeframeValid = Number.isSafeInteger(timeframe) && timeframe > 0 && rows.length > 0
    && rows.every((candle, index) => {
      if (!index) return true;
      const interval = candle.time - rows[index - 1].time;
      return sessionAligned ? interval >= timeframe : interval % timeframe === 0;
    });
  const checks = [
    { key: "chronology", label: "Timestamp order", passed: chronological, detail: chronological ? "Strict ascending timestamps; no duplicates." : "Rows are not strictly chronological or contain invalid data." },
    { key: "firstLast", label: "First and last candle", passed: Number.isFinite(first) && Number.isFinite(last), detail: Number.isFinite(first) && Number.isFinite(last) ? `First ${tehranDisplayTime(first)} · Last ${tehranDisplayTime(last)}` : "The saved file does not contain a valid first and last candle." },
    { key: "range", label: "Requested range", passed: bounds, detail: `Requested ${tehranDisplayTime(from)} → ${tehranDisplayTime(to)} · stored ${tehranDisplayTime(first)} → ${tehranDisplayTime(last)}` },
    { key: "integrity", label: "Saved OHLC integrity", passed: rows.length > 0 && rows.every(validRow), detail: rows.length ? `${rows.length.toLocaleString("en-US")} rows have exact fields and valid OHLC bounds.` : "No candles were saved." },
    { key: "timeframe", label: "Requested timeframe", passed: timeframeValid, detail: timeframeValid ? `Adjacent stored candle spacing: ${sessionAligned ? "minimum" : "multiples of"} ${timeframe} seconds. Market gaps are retained.` : `Stored intervals do not match the requested ${timeframe || "unknown"}-second timeframe.` },
  ];
  return { valid: checks.every((check) => check.passed), checks };
}

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

function publicRawFile(file) {
  const { id, chartId, broker, symbol, timeframe, from, to, count, bytes, savedAt, metadata, createdAt, updatedAt } = file;
  return { id, chartId, broker, symbol, timeframe, from, to, count, bytes, savedAt, metadata, createdAt, updatedAt };
}

async function readJson(req, limit = 100_000) {
  const body = await readBoundedBody(req, limit, "Request is too large.");
  try { return JSON.parse(body || "{}"); }
  catch { throw new Error("Request body must be valid JSON."); }
}

function replaceFileWithRetry(sourcePath, targetPath) {
  let lastError;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      fs.renameSync(sourcePath, targetPath);
      return;
    } catch (error) {
      lastError = error;
      if (!["EPERM", "EACCES", "EEXIST", "ENOTEMPTY"].includes(error?.code)) throw error;
      try {
        // Windows cannot atomically rename over an existing file. copyFile
        // performs the replacement while preserving the destination path.
        fs.copyFileSync(sourcePath, targetPath);
        fs.unlinkSync(sourcePath);
        return;
      } catch (copyError) {
        lastError = copyError;
      }
      if (attempt < 4) {
        const waitUntil = Date.now() + 80 * (attempt + 1);
        while (Date.now() < waitUntil) {}
      }
    }
  }
  throw lastError;
}

function moveFileWithRetry(sourcePath, targetPath) {
  let lastError;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      fs.renameSync(sourcePath, targetPath);
      return;
    } catch (error) {
      lastError = error;
      if (!["EPERM", "EACCES", "EEXIST", "ENOTEMPTY"].includes(error?.code)) throw error;
      try {
        fs.copyFileSync(sourcePath, targetPath);
        fs.unlinkSync(sourcePath);
        return;
      } catch (copyError) {
        lastError = copyError;
      }
      if (attempt < 4) {
        const waitUntil = Date.now() + 80 * (attempt + 1);
        while (Date.now() < waitUntil) {}
      }
    }
  }
  throw lastError;
}

function registryDefaultBrowserExecutable() {
  if (process.platform !== "win32") return null;
  try {
    const association = execFileSync("reg.exe", ["query", "HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\UserChoice", "/v", "ProgId"], { encoding: "utf8", windowsHide: true });
    const progId = association.match(/^\s*ProgId\s+REG_SZ\s+(.+)$/im)?.[1]?.trim();
    if (!progId) return null;
    const command = execFileSync("reg.exe", ["query", `HKCR\\${progId}\\shell\\open\\command`, "/ve"], { encoding: "utf8", windowsHide: true });
    const commandValue = command.match(/^\s*\(Default\)\s+REG_SZ\s+(.+)$/im)?.[1]?.trim();
    const executable = commandValue?.match(/^"([^"]+\.exe)"/i)?.[1] || commandValue?.match(/^([^\s]+\.exe)/i)?.[1];
    return executable && fs.existsSync(executable) ? executable : null;
  } catch {
    return null;
  }
}

export function browserExecutable() {
  const explicit = process.env.FARAZ_BROWSER_PATH;
  if (explicit && fs.existsSync(explicit)) return explicit;
  const systemDefault = registryDefaultBrowserExecutable();
  if (systemDefault) {
    if (/\b(?:chrome|msedge|brave|vivaldi|chromium)\.exe$/i.test(systemDefault)) return systemDefault;
    throw new Error(`The Windows default browser (${path.basename(systemDefault)}) is not Chromium-based and cannot expose a FARAZ session to this local app.`);
  }
  const candidates = [
    process.platform === "win32" ? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" : null,
    process.platform === "win32" ? "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe" : null,
    process.platform === "win32" ? "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe" : null,
    process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : null,
    process.platform === "linux" ? "/usr/bin/google-chrome" : null,
    process.platform === "linux" ? "/usr/bin/chromium" : null,
  ].filter(Boolean);
  const executable = candidates.find((candidate) => fs.existsSync(candidate));
  if (!executable) throw new Error("A Chromium-based system browser was not found. Set FARAZ_BROWSER_PATH to its executable.");
  return executable;
}

function runDpapi(script, input) {
  if (process.platform !== "win32") throw new Error("Legacy FARAZ DPAPI migration requires the original Windows user.");
  return execFileSync("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", script], {
    encoding: "utf8", input, windowsHide: true, maxBuffer: 20_000_000,
  }).trim();
}

function unprotectForCurrentWindowsUser(cipherText) {
  return runDpapi("Add-Type -AssemblyName System.Security;$value=[Console]::In.ReadToEnd().Trim();$protected=[Convert]::FromBase64String($value);$bytes=[Security.Cryptography.ProtectedData]::Unprotect($protected,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser);[Text.Encoding]::UTF8.GetString($bytes)", cipherText);
}

function safeHost(value) {
  const host = String(value || "faraz.io").toLowerCase();
  if (!ALLOWED_HOSTS.has(host)) throw new Error("Unsupported FARAZ history host.");
  return host;
}

function chunkRange(from, to, timeframeSeconds, packetSize, startIndex = 0) {
  if (!Number.isFinite(from) || !Number.isFinite(to) || from > to) throw new Error("The selected range is invalid.");
  const maximum = Math.max(1, Math.trunc(Number(packetSize) || 1));
  const chunks = [];
  for (let cursor = from, index = startIndex; cursor <= to; index++) {
    if (chunks.length >= MAX_PACKETS) throw new Error("The request exceeds the packet safety limit.");
    const chunkTo = Math.min(to, cursor + (maximum - 1) * timeframeSeconds);
    chunks.push({ index, from: cursor, to: chunkTo, countback: Math.floor((chunkTo - cursor) / timeframeSeconds) + 1 });
    cursor = chunkTo + timeframeSeconds;
  }
  return chunks;
}

async function* readChartPacketsInOrder(packets, read, signal, concurrency = VERIFICATION_READ_CONCURRENCY) {
  if (packets.length <= 1 || concurrency === 1) {
    for (const packet of packets) yield await read(packet, signal);
    return;
  }

  const controller = new AbortController();
  const packetSignal = AbortSignal.any([signal, controller.signal]);
  const pending = new Map();
  let next = 0;
  let failed = false;
  function prefetch() {
    const index = next++;
    pending.set(index, read(packets[index], packetSignal).then(
      value => ({ value }),
      error => {
        failed = true;
        return { error };
      },
    ));
  }

  try {
    while (next < Math.min(packets.length, concurrency)) prefetch();
    for (let index = 0; index < packets.length; index++) {
      const result = await pending.get(index);
      pending.delete(index);
      signal.throwIfAborted();
      if ("error" in result) throw result.error;
      if (!failed && next < packets.length) prefetch();
      // Only the contiguous successful prefix can contribute RAW evidence.
      yield result.value;
    }
  } finally {
    controller.abort();
    await Promise.all(pending.values());
  }
}

export function buildCandleFilename(symbolName, resolution, firstTime, lastTime) {
  const identity = marketIdentity(symbolName);
  return buildRawFilename({ broker: identity.broker, symbol: identity.symbol, timeframe: resolution, firstTime, lastTime });
}

function marketIdentity(symbolName) {
  const value = String(symbolName || "").trim().toUpperCase();
  if (/^[A-Z0-9][A-Z0-9._-]*$/.test(value)) return { broker: "BINANCE", symbol: value };
  const parts = value.replace(/:/g, "_").split("_").filter(Boolean);
  if (parts[0] === "FARAZ" && parts.length > 2) parts.shift();
  if (parts.length < 2) throw new Error("The market symbol must include broker and symbol.");
  return { broker: parts.shift(), symbol: parts.join("_") };
}

function readCookieValue(cookieHeader, name) {
  const match = String(cookieHeader || "").match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`, "i"));
  return match ? match[1] : "";
}

function clearTextCredentials(value = {}) {
  return {
    xAccessToken: String(value["x-access-token"] || value.xAccessToken || "").trim(),
    farazSession: String(value.farazSession || "").trim(),
  };
}

// This is the editable on-disk session format. Legacy DPAPI envelopes are
// decoded only once during migration; all later reads and writes stay clear text.
export function normalizeClearTextSession(value) {
  if (!value || typeof value !== "object") return null;
  const credentials = clearTextCredentials(value);
  const storageState = value.storageState && typeof value.storageState === "object"
    ? structuredClone(value.storageState)
    : { cookies: [], origins: [] };
  storageState.cookies = Array.isArray(storageState.cookies) ? storageState.cookies : [];
  storageState.origins = Array.isArray(storageState.origins) ? storageState.origins : [];
  if (credentials.farazSession) {
    const sessionCookie = storageState.cookies.find((cookie) => cookie?.name === "farazSession" && /(^|\.)faraz\.io$/i.test(cookie.domain || ""));
    if (sessionCookie) sessionCookie.value = credentials.farazSession;
    else storageState.cookies.push({ name: "farazSession", value: credentials.farazSession, domain: ".faraz.io", path: "/", expires: -1, httpOnly: false, secure: true, sameSite: "Lax" });
  }
  const historyAuth = value.historyAuth && ALLOWED_HOSTS.has(value.historyAuth.host) ? value.historyAuth : null;
  if (!credentials.xAccessToken && !credentials.farazSession && !storageState.cookies.some((cookie) => /(^|\.)faraz\.io$/i.test(cookie?.domain || ""))) return null;
  return { storageState, credentials, historyAuth };
}

export function createFarazCandleApi({ workspaceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", ".."), localStateRoot, launchBrowser, fetchImpl = fetchProvider, rawStore: sharedRawStore, now = Date.now,
  isRealtimeHistoryRepairActive = () => false, rawUpdateGate = createRawUpdateGate(), reportDiagnostic, launcherSession = randomUUID() } = {}) {
  const localState = resolveLocalStatePaths(workspaceRoot, localStateRoot);
  const secretDir = localState.secret;
  const secretPath = path.join(secretDir, "faraz-session.dpapi.json");
  const inputDir = localState.raw;
  const outputDir = localState.raw;
  const rawStore = sharedRawStore || createRawResourceStore({ rootDir: inputDir });
  const temporaryOutputDir = path.join(localState.tmp, "faraz-candle-exports");
  const jobs = new Map();
  const realtimeFileIds = new Map();
  const completedMarketVerifications = new Map();
  let browser = null;
  let context = null;
  let authPage = null;
  let contextHeadless = null;
  let browserServer = null;
  let browserPid = null;
  let historyAuth = null;
  let credentials = { xAccessToken: "", farazSession: "" };
  let loginCapture = null;
  let sessionClearRevision = 0;
  let passiveAuthProbe = null;
  const explicitAuthChecks = new Map();
  let nextChartHistoryRequestAt = 0;
  let shutdownPromise = null;
  let shuttingDown = false;
  const pendingLaunches = new Set();
  const observedHistoryPages = new WeakSet();

  async function startChartHistoryRequest(start, signal) {
    let waitMs;
    while ((waitMs = nextChartHistoryRequestAt - performance.now()) > 0) {
      await delay(Math.ceil(waitMs), undefined, { signal });
    }
    signal?.throwIfAborted();
    try {
      return start();
    } finally {
      // directRequest reads the session and calls fetch before yielding. Start
      // the gap after that synchronous work so slow headers cannot spend it.
      nextChartHistoryRequestAt = performance.now() + CHART_UPDATE_RATE_LIMIT_MS;
    }
  }

  function loadStoredSession() {
    if (!fs.existsSync(secretPath)) return null;
    const envelope = JSON.parse(fs.readFileSync(secretPath, "utf8"));
    let decoded;
    let migrateLegacyDpapi = false;
    if (envelope.version === LEGACY_DPAPI_SESSION_VERSION && envelope.protection === "windows-dpapi-current-user" && typeof envelope.payload === "string") {
      decoded = JSON.parse(unprotectForCurrentWindowsUser(envelope.payload));
      migrateLegacyDpapi = true;
    } else if (envelope.format === "clear-text") {
      decoded = envelope;
    } else {
      throw new Error("The stored FARAZ session file has an unsupported format.");
    }
    const restored = normalizeClearTextSession(decoded);
    if (!restored) throw new Error("The stored FARAZ session file is empty or has an unsupported format.");
    credentials = restored.credentials;
    historyAuth = restored.historyAuth;
    if (migrateLegacyDpapi) persistStorageState(restored.storageState, credentials, historyAuth);
    return restored.storageState;
  }

  function persistStorageState(storageState, sessionCredentials, sessionHistoryAuth) {
    fs.mkdirSync(secretDir, { recursive: true, mode: 0o700 });
    const session = {
      format: "clear-text",
      version: SESSION_FILE_VERSION,
      updatedAt: new Date().toISOString(),
      "x-access-token": sessionCredentials.xAccessToken,
      farazSession: sessionCredentials.farazSession,
      storageState,
      historyAuth: sessionHistoryAuth,
    };
    const temporaryPath = path.join(secretDir, `.faraz-session-${randomUUID()}.json.tmp`);
    fs.writeFileSync(temporaryPath, `${JSON.stringify(session, null, 2)}\n`, { encoding: "utf8", mode: 0o600, flag: "wx" });
    try {
      replaceFileWithRetry(temporaryPath, secretPath);
    } finally {
      if (fs.existsSync(temporaryPath)) fs.unlinkSync(temporaryPath);
    }
  }

  async function persistCapturedSession(capture, captureContext, capturePage) {
    const storageState = await captureContext.storageState({ indexedDB: true });
    let pageToken = "";
    if (loginCapture === capture && !capture.credentials.xAccessToken && !capturePage.isClosed()) {
      pageToken = await capturePage.evaluate(() => {
        const values = Object.values(localStorage);
        return values.map((value) => String(value).match(/eyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/)?.[0]).find(Boolean) || "";
      }).catch(() => "");
    }
    if (loginCapture !== capture || sessionFileIdentity() !== capture.identity) return false;
    const sessionCookie = storageState.cookies.find((cookie) => cookie?.name === "farazSession" && /(^|\.)faraz\.io$/i.test(cookie.domain || ""));
    const freshCredentials = {
      xAccessToken: capture.credentials.xAccessToken || pageToken,
      farazSession: sessionCookie?.value || capture.credentials.farazSession,
    };
    persistStorageState(storageState, freshCredentials, capture.historyAuth);
    await closeBrowserContext();
  }

  function killBrowserProcessTree(pid) {
    if (process.platform !== "win32" || !Number.isSafeInteger(pid) || pid <= 0) return;
    try { execFileSync("taskkill.exe", ["/PID", String(pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" }); }
    catch {}
  }

  async function closeBrowserContext({ forceKill = false } = {}) {
    const closingBrowser = browser;
    const closingServer = browserServer;
    const closingPid = browserPid;
    loginCapture = null;
    browser = null;
    browserServer = null;
    browserPid = null;
    context = null;
    authPage = null;
    contextHeadless = null;
    if (closingBrowser?.isConnected()) await closingBrowser.close().catch(() => {});
    await closingServer?.close().catch(() => {});
    if (forceKill) {
      await closingServer?.kill().catch(() => {});
      killBrowserProcessTree(closingPid);
    }
  }

  async function clearStoredSession() {
    sessionClearRevision += 1;
    cancelAuthStatusChecks();
    historyAuth = null;
    credentials = { xAccessToken: "", farazSession: "" };
    if (fs.existsSync(secretPath)) fs.unlinkSync(secretPath);
    await closeBrowserContext();
  }

  function openSavedFile(outputPath) {
    if (!outputPath || !fs.existsSync(outputPath)) throw new Error("Saved RAW file was not found.");
    if (process.platform !== "win32") throw new Error("Opening saved RAW files is currently supported on Windows only.");
    return new Promise((resolve, reject) => {
      // Encoded PowerShell keeps the exact known path as one literal argument.
      const literalPath = outputPath.replaceAll("'", "''");
      const command = `Start-Process -FilePath '${literalPath}'`;
      const encoded = Buffer.from(command, "utf16le").toString("base64");
      execFile("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", encoded], { windowsHide: true }, (error) => error ? reject(error) : resolve());
    });
  }

  function sessionHeaders(candidate) {
    const storageState = candidate ? candidate.storageState : loadStoredSession();
    if (!storageState) throw new Error("The FARAZ session file is missing. Sign in again.");
    const now = Date.now() / 1000;
    const cookie = (storageState?.cookies || [])
      .filter((item) => item?.name && item?.value && /(^|\.)faraz\.io$/i.test(item.domain || "") && (!Number.isFinite(item.expires) || item.expires < 0 || item.expires > now))
      .map((item) => `${item.name}=${item.value}`)
      .join("; ");
    const accessToken = (candidate?.credentials || credentials).xAccessToken;
    return {
      Accept: "application/json, text/plain, */*",
      ...(cookie ? { Cookie: cookie } : {}),
      ...(accessToken ? { "x-access-token": accessToken } : {}),
    };
  }

  async function directRequest(url, { timeoutMs = REQUEST_TIMEOUT_MS, controller = new AbortController(), signal, fresh = false, candidate,
    readResponse = response => response } = {}) {
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const requestSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
      const response = await fetchImpl(url, { method: "GET", signal: requestSignal, headers: sessionHeaders(candidate),
        ...(candidate ? { redirect: "error" } : {}), ...(fresh ? { cache: "no-store" } : {}) });
      return await readResponse(response);
    } finally {
      clearTimeout(timeout);
    }
  }

  async function readResponseText(response) {
    return { response, text: await response.text() };
  }

  async function chartHistory({ symbolName, resolution, timeframeSeconds, from, to, signal, realtime = false, fresh = false, onPacket }) {
    if (!fs.existsSync(secretPath) || !loadStoredSession()) {
      throw Object.assign(new Error("Sign in to FARAZ first."), { status: 401 });
    }
    // Chart updates stay on the source host independently of the export mirror.
    const host = "faraz.io";
    const endpoint = historyAuth?.endpoint && new URL(historyAuth.endpoint).host === host
      ? historyAuth.endpoint
      : `https://${host}${HISTORY_PATH}`;

    async function requestPacket(packet, packetSignal = signal) {
      const url = new URL(endpoint);
      for (const [key, value] of Object.entries({
        // FARAZ's upper bound is exclusive. Keep the inclusive RAW bound in
        // mergeCandles so the next, potentially open candle is never accepted.
        symbolName: endpointSymbolName(symbolName), resolution: farazHistoryResolution(resolution),
        from: packet.from, to: packet.to + (realtime ? timeframeSeconds : 0),
        countback: packet.countback, firstDataRequest: false, latest: packet.to >= to,
        adjustType: historyAuth?.adjustType || "2", json: true,
      })) url.searchParams.set(key, String(value));
      let lastError;
      const attempts = realtime ? 1 : MAX_PACKET_ATTEMPTS;
      for (let attempt = 1; attempt <= attempts; attempt++) {
        try {
          const { response, text } = await startChartHistoryRequest(() => {
            const requestSignal = realtime ? AbortSignal.any([packetSignal, AbortSignal.timeout(5_000)]) : packetSignal;
            return directRequest(url, { timeoutMs: 30_000, signal: requestSignal, fresh, readResponse: readResponseText });
          }, packetSignal);
          packetSignal?.throwIfAborted();
          if (response.status !== 200) {
            throw Object.assign(new Error(`FARAZ returned HTTP ${response.status}: ${text}`), { status: response.status });
          }
          let payload;
          try { payload = JSON.parse(text); }
          catch { throw Object.assign(new Error("FARAZ returned invalid JSON with HTTP 200."), { status: 200 }); }
          const normalized = normalizeHistoryPayloadDetails(payload, { strict: realtime });
          if (normalized.rejectedRows) {
            throw Object.assign(new Error(`FARAZ returned ${normalized.rejectedRows} malformed candle row(s).`), { status: 200 });
          }
          return normalized.candles;
        } catch (error) {
          packetSignal?.throwIfAborted();
          lastError = error;
          if (attempt < attempts) await delay(RETRY_BASE_DELAY_MS * attempt, undefined, { signal: packetSignal });
        }
      }
      throw Object.assign(new Error(`FARAZ packet ${tehranDisplayTime(packet.from)}→${tehranDisplayTime(packet.to)} failed after ${attempts} attempt${attempts === 1 ? "" : "s"}: ${lastError?.message || "Unknown error"}`), { status: lastError?.status });
    }

    const collected = [];
    const packets = chunkRange(from, to, timeframeSeconds, CHART_UPDATE_PACKET_SIZE);
    const concurrency = realtime ? VERIFICATION_READ_CONCURRENCY : 1;
    for await (const rows of readChartPacketsInOrder(packets, requestPacket, signal, concurrency)) {
      collected.push(rows);
      onPacket?.(collected.length, packets.length);
    }
    return mergeCandles(collected, from, to);
  }

  async function checkRealtimeCandles(file, timeframeSeconds, closedTo, {
    verifyAll, phase, historyPacketLimit = AUTOMATIC_VERIFICATION_PACKETS, previousTail, version, signal, reportProgress,
    catchUp, catchUpThrough, verificationThrough,
  }) {
    const previous = file.metadata.candleVerification;
    const ranges = verifyAll ? [] : (previous?.ranges || []).map(range => [...range]);
    const readHistory = async (from, to, { fresh = true, onPacket, packetSignal = signal } = {}) => {
      const history = await chartHistory({ symbolName: `${file.broker}:${file.symbol}`, resolution: file.timeframe,
        timeframeSeconds, from, to, signal: packetSignal, realtime: true, fresh, onPacket });
      if (history.conflicts || history.candles.some(row => (row.time - file.from) % timeframeSeconds !== 0)) {
        throw new Error("FARAZ returned conflicting candles or candles outside the RAW timeframe grid.");
      }
      return history.candles;
    };
    let candles = [];
    const corrections = [];
    const gapCandles = [];
    let checkedCount = 0;
    let correctedNewCount = 0;
    let tailCandidates = [];
    let awaitingConfirmation = false;
    let verificationSnapshot;
    let unavailable = false;
    let checkedHistory = false;
    let boundedCount;
    let cursor = verifyAll ? 0 : (previous?.nextIndex || 0);
    const from = file.to + timeframeSeconds;
    const latestTo = catchUpThrough === undefined ? closedTo
      : Math.min(closedTo, file.to + (Math.floor((catchUpThrough / 1000 - file.to) / timeframeSeconds) - 1) * timeframeSeconds);
    const readTail = (!verifyAll || catchUp) && phase !== "history" && phase !== "recent" && from <= latestTo;
    try {
      if (readTail) {
        const candidates = await readHistory(from, latestTo, { fresh: false,
          onPacket: (done, total) => reportProgress(40 * done / total) });
        if (candidates.length) {
          // Validate the local RAW snapshot while the independent confirmation reads FARAZ.
          const [confirmed, prepared] = await Promise.all([
            readHistory(from, candidates.at(-1).time, {
              onPacket: (done, total) => reportProgress(40 + 25 * done / total),
            }),
            rawStore.prepareVerificationSnapshot(file, version, signal),
          ]);
          if (!prepared) return null;
          verificationSnapshot = prepared;
          // Keep the RAW tail before any disagreement so the next poll can retry the range.
          let matched = 0;
          while (matched < candidates.length && candidates[matched].time === confirmed[matched]?.time) matched++;
          awaitingConfirmation = matched < candidates.length;
          candles = confirmed.slice(0, matched);
          tailCandidates = candidates.slice(0, matched);
          if (!verifyAll) {
            const comparison = recordVerifiedRows(ranges, file.count, tailCandidates, candles);
            checkedCount += comparison.checkedCount;
            correctedNewCount = comparison.corrections.length;
          }
        }
      }
      const alreadyVerified = phase !== "latest" && phase !== "recent" && !verifyAll
        ? summarizeVerifiedRows(ranges, file.count + candles.length).ranges : [];
      if (phase !== "latest" && (phase === "recent" || firstUnverifiedRow(alreadyVerified, 0) < file.count)) {
        const tailCount = phase === "recent"
          ? RECENT_VERIFICATION_LOOKBACK + 1 + Math.ceil((file.to - previousTail) / timeframeSeconds) : file.count;
        const history = await rawStore.readForVerification(file, version, signal, { tailCount });
        if (!history) return null;
        const { rows, firstIndex } = history;
        verificationSnapshot = history.snapshot;
        const batches = [];
        if (phase !== "recent" && (cursor >= rows.length || rows[cursor].time > closedTo)) cursor = 0;
        let index = cursor;
        const rangeEnd = Math.min(file.to, closedTo, verificationThrough ?? Infinity);
        if (verificationThrough !== undefined) boundedCount = rows.findLastIndex(row => row.time <= rangeEnd) + 1;
        if (verifyAll && file.from <= rangeEnd) {
          // Cover the entire native grid, including gaps wider than a packet.
          for (const packet of chunkRange(file.from, rangeEnd, timeframeSeconds, CHART_UPDATE_PACKET_SIZE)) {
            let end = index;
            while (end < rows.length && rows[end].time <= packet.to) end++;
            batches.push({ start: index, end, from: packet.from, to: packet.to });
            index = end;
          }
        } else if (phase === "recent") {
          const previousIndex = rows.findLastIndex(row => row.time === previousTail);
          if (previousIndex < 0) return null;
          // The previous tail is the first append's penultimate candle. For
          // a batch, cover the union of its windows without rechecking overlaps.
          index = Math.max(0, previousIndex - RECENT_VERIFICATION_LOOKBACK);
          while (index < rows.length - 1 && rows[index].time <= closedTo) {
            const first = rows[index].time;
            const limit = Math.min(closedTo, first + (CHART_UPDATE_PACKET_SIZE - 1) * timeframeSeconds);
            let end = index + 1;
            while (end < rows.length - 1 && rows[end].time <= limit) end++;
            batches.push({ start: index, end, from: first, to: rows[end - 1].time });
            index = end;
          }
        } else if (!verifyAll) {
          while (batches.length < historyPacketLimit) {
            index = firstUnverifiedRow(alreadyVerified, index);
            const first = rows[index];
            if (!first || first.time > closedTo) break;
            const limit = Math.min(closedTo, first.time + (CHART_UPDATE_PACKET_SIZE - 1) * timeframeSeconds);
            let end = index + 1;
            while (end < rows.length && rows[end].time <= limit) end++;
            batches.push({ start: index, end, from: first.time, to: rows[end - 1].time });
            index = end;
          }
        }
        const historyStart = readTail ? 65 : 0;
        const references = readChartPacketsInOrder(batches,
          ({ from, to }, packetSignal) => readHistory(from, to, { packetSignal }), signal);
        let batchIndex = 0;
        for await (const reference of references) {
          const { start, end } = batches[batchIndex++];
          const batch = rows.slice(start, end);
          checkedHistory = true;
          const comparison = verifyAll ? recordVerifiedGapBatch(ranges, start + gapCandles.length, batch, reference)
            : recordVerifiedRows(ranges, firstIndex + start, batch, reference);
          if (comparison.recovered) for (const row of comparison.recovered) gapCandles.push(row);
          checkedCount += comparison.checkedCount;
          for (const row of comparison.corrections) corrections.push(row);
          if (phase !== "recent") cursor = end;
          reportProgress(historyStart + (95 - historyStart) * batchIndex / batches.length);
        }
        if (phase !== "recent" && (verifyAll || batches.length < historyPacketLimit)) cursor = 0;
      }
    } catch (error) {
      signal.throwIfAborted();
      unavailable = true;
    }
    if (verifyAll && unavailable && !checkedHistory && previous) {
      if (!candles.length)
        return { candles, corrections, gapCandles, verification: previous, status: "unavailable", checkedCount, correctedCount: 0 };
      ranges.push(...previous.ranges.map(range => [...range]));
    }
    if (verifyAll && candles.length) {
      const comparison = recordVerifiedRows(ranges, file.count + gapCandles.length, tailCandidates, candles);
      checkedCount += comparison.checkedCount;
      correctedNewCount = comparison.corrections.length;
    }
    corrections.sort((left, right) => left.time - right.time);
    const summary = summarizeVerifiedRows(ranges, (boundedCount ?? file.count) + candles.length + gapCandles.length);
    const verification = { schemaVersion: 1, ...summary, nextIndex: verifyAll && unavailable ? 0 : cursor };
    if (verification.verifiedCount || verifyAll || previous) {
      verification.verifiedAt = verifyAll || corrections.length || summary.verifiedCount !== previous?.verifiedCount
        ? formatTehranMetadataTime(Math.floor(now() / 1000)) : previous?.verifiedAt;
    }
    const status = awaitingConfirmation ? "pending" : verification.status;
    return { candles, corrections, gapCandles, verification, verificationSnapshot, boundedCount, status: unavailable ? "unavailable" : status,
      checkedCount, correctedCount: corrections.length + correctedNewCount };
  }

  async function probeStoredSession(symbolName = "FXCM:USOIL", signal, candidate) {
    const auth = candidate ? candidate.historyAuth : historyAuth;
    const host = safeHost(auth?.host);
    const url = new URL(auth?.endpoint && new URL(auth.endpoint).host === host
      ? auth.endpoint
      : `https://${host}${HISTORY_PATH}`);
    const to = Math.floor(Date.now() / 1000);
    for (const [key, value] of Object.entries({
      symbolName: endpointSymbolName(symbolName), resolution: auth?.resolution || "30S",
      from: to - 86_400, to, countback: 1, firstDataRequest: true, latest: true,
      adjustType: auth?.adjustType || "2", json: true,
    })) url.searchParams.set(key, String(value));
    const startedAt = Date.now();
    const response = await directRequest(url, { signal, candidate });
    const contentType = response.headers?.get?.("content-type") || "";
    void response.body?.cancel().catch(() => {});
    return {
      connected: response.status !== 401 && response.status !== 403 && response.ok && /(?:application|text)\/json/i.test(contentType),
      status: response.status,
      pingMs: Date.now() - startedAt,
    };
  }

  async function readAuthenticatedProfile(signal) {
    const payload = await directRequest(new URL(`${FARAZ_ORIGIN}${AUTH_PROFILE_PATH}`), { signal, async readResponse(response) {
      if (!response.ok) {
        void response.body?.cancel().catch(() => {});
        const error = new Error(`FARAZ profile request failed with HTTP ${response.status}.`);
        error.status = response.status;
        throw error;
      }
      try { return JSON.parse(await response.text()); }
      catch { throw new Error("FARAZ profile response was not valid JSON."); }
    } });
    return {
      userId: typeof payload?._id === "string" ? payload._id : null,
      userName: typeof payload?.name === "string" ? payload.name : null,
      phone: typeof payload?.phone === "string" ? payload.phone : null,
    };
  }

  function captureHistoryRequest(capture, request) {
    if (loginCapture !== capture) return;
    try {
      const url = new URL(request.url());
      if (!ALLOWED_HOSTS.has(url.host) || url.pathname !== HISTORY_PATH) return;
      capture.historyAuth = {
        host: url.host,
        protocol: url.protocol,
        symbolName: url.searchParams.get("symbolName") || "",
        resolution: url.searchParams.get("resolution") || "",
        endpoint: `${url.origin}${url.pathname}`,
        adjustType: url.searchParams.get("adjustType") || "2",
        countback: Math.max(1, Number.parseInt(url.searchParams.get("countback"), 10) || 0),
        capturedAt: Date.now(),
      };
      const headers = request.headers();
      capture.credentials = {
        xAccessToken: String(headers["x-access-token"] || headers.authorization || capture.credentials.xAccessToken || "").replace(/^Bearer\s+/i, ""),
        farazSession: readCookieValue(headers.cookie, "farazSession") || capture.credentials.farazSession,
      };
    } catch {}
  }

  function observeHistoryRequests(capture, page) {
    if (!capture || observedHistoryPages.has(page)) return;
    observedHistoryPages.add(page);
    page.on("request", request => captureHistoryRequest(capture, request));
    page.on("response", response => {
      const url = new URL(response.url());
      if (loginCapture === capture && response.ok() && ALLOWED_HOSTS.has(url.host) && url.pathname === HISTORY_PATH) {
        void capturePendingBrowserLogin().catch(() => {});
      }
    });
  }

  function endpointSymbolName(symbolName) {
    const requested = String(symbolName || "").trim();
    const normalized = requested.replace(/^BINANCE:/i, "").replace(/:/g, "_").toUpperCase();
    if (historyAuth?.symbolName?.replace(/:/g, "_").toUpperCase() === normalized) return historyAuth.symbolName;
    return normalized;
  }

  async function ensureContext({ showLogin = false, showBrowser = false } = {}) {
    if (shuttingDown) throw new Error("FARAZ service is shutting down.");
    if (context && !loginCapture && (showLogin || (showBrowser && !fs.existsSync(secretPath)))) {
      await closeBrowserContext();
    }
    if (context && (showLogin || showBrowser) && contextHeadless) await closeBrowserContext();
    if (!context) {
      if (pendingLaunches.size) {
        await pendingLaunches.values().next().value;
      } else {
        const executablePath = launchBrowser ? (process.env.FARAZ_BROWSER_PATH || null) : browserExecutable();
        const savedStorageState = loadStoredSession();
        const storageState = showLogin ? null : savedStorageState;
        const capture = (showLogin || (showBrowser && !savedStorageState))
          ? { identity: sessionFileIdentity(), credentials: { xAccessToken: "", farazSession: "" }, historyAuth: null, pending: null }
          : null;
        loginCapture = capture;
        const headless = !showLogin && !showBrowser;
        const launch = launchBrowser || (async ({ executablePath }) => {
          const launchedServer = await chromium.launchServer({
            executablePath, headless,
            args: headless ? ["--no-first-run", "--no-default-browser-check"] : ["--start-maximized", "--no-first-run", "--no-default-browser-check"],
          });
          let launchedBrowser;
          try {
            launchedBrowser = await chromium.connect(launchedServer.wsEndpoint());
            const launchedContext = await launchedBrowser.newContext({ storageState: storageState || undefined, viewport: null });
            return { browser: launchedBrowser, context: launchedContext, browserServer: launchedServer, browserPid: launchedServer.process()?.pid || null };
          } catch (error) {
            await launchedBrowser?.close().catch(() => {});
            await launchedServer.kill().catch(() => {});
            throw error;
          }
        });
        const launching = (async () => {
          const launched = await launch({ executablePath, headless, storageState });
          browser = launched.browser;
          context = launched.context;
          browserServer = launched.browserServer || null;
          browserPid = Number(launched.browserPid) || null;
          contextHeadless = headless;
          try {
            if (shuttingDown) throw new Error("FARAZ service is shutting down.");
            if (capture && loginCapture !== capture) throw new Error("FARAZ sign-in was cancelled.");
            if (storageState && credentials.xAccessToken) await context.setExtraHTTPHeaders({ "x-access-token": credentials.xAccessToken });
            const observe = page => observeHistoryRequests(capture, page);
            context.on?.("page", observe);
            context.pages().forEach(observe);
            browser.on?.("disconnected", () => {
              if (browser === launched.browser) {
                loginCapture = null;
                browser = null;
                context = null;
                authPage = null;
                contextHeadless = null;
              }
            });
          } catch (error) {
            await closeBrowserContext({ forceKill: true });
            throw error;
          }
        })();
        pendingLaunches.add(launching);
        try { await launching; }
        catch (error) {
          if (loginCapture === capture) loginCapture = null;
          throw error;
        }
        finally { pendingLaunches.delete(launching); }
      }
    }
    if (shuttingDown) throw new Error("FARAZ service is shutting down.");
    const pages = context.pages();
    authPage = pages.find((page) => /^https:\/\/([^.]+\.)?faraz\.io\//i.test(page.url())) || pages[0] || await context.newPage();
    observeHistoryRequests(loginCapture, authPage);
    if (showLogin) {
      await authPage.goto(`${FARAZ_ORIGIN}/account/login`, { waitUntil: "domcontentloaded" });
    } else if (!/^https:\/\/([^.]+\.)?faraz\.io\//i.test(authPage.url())) {
      await authPage.goto(FARAZ_ORIGIN, { waitUntil: "domcontentloaded" });
    }
    if (showLogin || showBrowser) {
      await authPage.bringToFront();
    }
    return authPage;
  }

  async function capturePendingBrowserLogin() {
    const capture = loginCapture;
    const captureContext = context;
    const capturePage = authPage;
    if (!capture || !captureContext || !capturePage || capturePage.isClosed() || sessionFileIdentity() !== capture.identity) return;
    if (capture.pending) return capture.pending;
    capture.pending = (async () => {
      const cookies = await captureContext.cookies([FARAZ_ORIGIN]);
      if (!cookies.some((cookie) => /(^|\.)faraz\.io$/i.test(cookie?.domain || ""))) return;
      if (!/^https:\/\/([^.]+\.)?faraz\.io\//i.test(capturePage.url())) return;
      const probe = await capturePage.evaluate(async ({ endpoint }) => {
        const response = await fetch(endpoint, { credentials: "include", cache: "no-store", headers: { Accept: "application/json, text/plain, */*" } });
        return {
          ok: response.ok,
          contentType: response.headers.get("content-type") || "",
          redirectedToLogin: response.redirected && /\/account\/login/i.test(response.url),
        };
      }, { endpoint: `${FARAZ_ORIGIN}${AUTH_PROFILE_PATH}` });
      if (!probe.ok || !/(?:application|text)\/json/i.test(probe.contentType) || probe.redirectedToLogin || loginCapture !== capture) return;
      await persistCapturedSession(capture, captureContext, capturePage);
    })().finally(() => { capture.pending = null; });
    return capture.pending;
  }

  function sessionFileIdentity() {
    const stat = fs.statSync(secretPath, { bigint: true, throwIfNoEntry: false });
    return stat ? [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(":") : null;
  }

  async function authStatus(symbolName = "FXCM:USOIL", signal) {
    try {
      const capture = loginCapture;
      if (capture) {
        await capturePendingBrowserLogin();
        if (loginCapture === capture) {
          if (sessionFileIdentity() === capture.identity) {
            return { connected: false, state: "waiting_for_login", hasSavedSession: capture.identity !== null };
          }
          await closeBrowserContext();
        }
      }
      if (!fs.existsSync(secretPath)) {
        if (context && !loginCapture) await closeBrowserContext();
        credentials = { xAccessToken: "", farazSession: "" };
        historyAuth = null;
        return { connected: false, state: loginCapture ? "waiting_for_login" : "not_connected", hasSavedSession: false };
      }
      const storageState = loadStoredSession();
      const verifiedIdentity = sessionFileIdentity();
      const probe = await probeStoredSession(symbolName || historyAuth?.symbolName || undefined, signal);
      signal?.throwIfAborted();
      if (probe.status === 401) {
        return { connected: false, state: "expired_session", httpStatus: probe.status };
      }
      const profile = probe.connected ? await readAuthenticatedProfile(signal).catch(() => ({})) : {};
      const currentIdentity = sessionFileIdentity();
      if (currentIdentity !== verifiedIdentity) {
        return { connected: false, state: currentIdentity ? "expired_session" : "not_connected" };
      }
      return {
        connected: probe.connected,
        state: probe.connected ? "saved_session" : "expired_session",
        checkedAt: Date.now(),
        host: historyAuth?.host || "faraz.io",
        historyHost: historyAuth?.host || null,
        endpoint: historyAuth?.endpoint || null,
        httpStatus: probe.status,
        pingMs: probe.pingMs,
        ...profile,
        credentialStorage: "Editable clear-text secret cache",
        savedCookies: storageState.cookies.filter((cookie) => /(^|\.)faraz\.io$/i.test(cookie?.domain || "")).length,
      };
    } catch (error) {
      if (!fs.existsSync(secretPath) && !loginCapture) return { connected: false, state: "not_connected" };
      return { connected: false, state: loginCapture ? "waiting_for_login" : "expired_session",
        hasSavedSession: fs.existsSync(secretPath), error: error.message };
    }
  }

  function cancelPassiveAuthProbe() {
    const previous = passiveAuthProbe;
    passiveAuthProbe = null;
    if (previous?.pending) previous.controller.abort();
  }

  function cancelAuthStatusChecks() {
    cancelPassiveAuthProbe();
    for (const { controller } of explicitAuthChecks.values()) controller.abort();
  }

  async function checkAuthStatus(symbol) {
    if (shuttingDown) return { connected: false, state: "not_connected" };
    const identity = sessionFileIdentity();
    cancelPassiveAuthProbe();
    const controller = new AbortController();
    const pending = authStatus(symbol, controller.signal);
    explicitAuthChecks.set(pending, { identity, controller });
    try {
      const status = await pending;
      return controller.signal.aborted ? { connected: false, state: "not_connected" } : status;
    } finally {
      explicitAuthChecks.delete(pending);
    }
  }

  async function pollAuthStatus() {
    if (shuttingDown) return { connected: false, state: "not_connected" };
    const identity = sessionFileIdentity();
    const pendingExplicit = [];
    for (const [pending, check] of explicitAuthChecks) {
      if (check.identity === identity && !check.controller.signal.aborted) pendingExplicit.push(pending);
    }
    if (pendingExplicit.length) {
      // Let a newer manual check finish before refreshing the canonical badge.
      // Its chosen symbol can differ from the shared passive probe symbol.
      await Promise.all(pendingExplicit);
      return pollAuthStatus();
    }
    if (passiveAuthProbe?.identity === identity) {
      if (passiveAuthProbe.pending) return passiveAuthProbe.pending;
      if (identity && !loginCapture && passiveAuthProbe.status.state !== "waiting_for_login"
          && now() - passiveAuthProbe.completedAt < PASSIVE_AUTH_STATUS_MS) return passiveAuthProbe.status;
    }
    cancelPassiveAuthProbe();
    const attempt = { identity, controller: new AbortController() };
    passiveAuthProbe = attempt;
    // The footer shows account status. Its shared history probe is independent
    // of each tab's selected chart symbol. Explicit checks use their own symbol.
    attempt.pending = authStatus(null, attempt.controller.signal).then((status) => {
      if (shuttingDown) return { connected: false, state: "not_connected" };
      if (attempt !== passiveAuthProbe || identity !== sessionFileIdentity()) return pollAuthStatus();
      attempt.pending = null;
      attempt.status = status;
      attempt.completedAt = now();
      return status;
    });
    return attempt.pending;
  }

  async function logoutFromLoginBrowser() {
    await clearStoredSession();
  }

  function canImportSession() {
    return !shuttingDown && !sessionFileIdentity();
  }

  async function importSession(req, res) {
    if (!canImportSession()) return json(res, 409, { error: "Import requires an empty local FARAZ session slot." });
    const revision = sessionClearRevision;
    let candidate;
    try {
      const payload = await readJson(req, SESSION_TRANSFER_LIMIT);
      if (payload?.format !== "clear-text" ||
          (payload.version !== undefined && payload.version !== SESSION_FILE_VERSION)) {
        return json(res, 400, { error: "Choose a FARAZ session JSON exported by TradingBot." });
      }
      candidate = normalizeClearTextSession(payload);
      if (!candidate) return json(res, 400, { error: "The file does not contain a FARAZ session." });
      const isFarazDomain = domain => typeof domain === "string" && /^\.?(?:[a-z0-9-]+\.)*faraz\.io$/i.test(domain);
      candidate.storageState.cookies = candidate.storageState.cookies.filter(cookie => isFarazDomain(cookie?.domain));
      candidate.storageState.origins = candidate.storageState.origins.filter(entry => {
        try {
          const url = new URL(entry?.origin);
          return url.protocol === "https:" && entry.origin === url.origin && isFarazDomain(url.hostname);
        } catch { return false; }
      });
      if (candidate.historyAuth) {
        const { host } = candidate.historyAuth;
        candidate.historyAuth = { ...candidate.historyAuth, protocol: "https:", endpoint: `https://${host}${HISTORY_PATH}` };
      }
    } catch {
      return json(res, 400, { error: "The FARAZ session file is invalid or too large." });
    }

    try {
      const probe = await probeStoredSession(undefined, undefined, candidate);
      if (!probe.connected) {
        const rejected = probe.status === 401 || probe.status === 403;
        return json(res, rejected ? 422 : 502, { error: rejected
          ? "FARAZ rejected this session. Choose a valid export."
          : "FARAZ could not verify this session. Try again when the service is available." });
      }
      if (!canImportSession() || revision !== sessionClearRevision) {
        return json(res, 409, { error: "The local FARAZ session changed during import. Try again." });
      }
      persistStorageState(candidate.storageState, candidate.credentials, candidate.historyAuth);
      cancelAuthStatusChecks();
      if (loginCapture) await closeBrowserContext();
      json(res, 200, { ok: true });
    } catch {
      json(res, 502, { error: "The FARAZ session could not be verified and saved." });
    }
  }

  async function exportSession(res) {
    try {
      const identity = sessionFileIdentity();
      if (!identity) return json(res, 404, { error: "There is no saved FARAZ session." });
      const bytes = fs.readFileSync(secretPath);
      if (JSON.parse(bytes.toString("utf8")).format !== "clear-text")
        return json(res, 409, { error: "Refresh the FARAZ session before exporting." });
      const status = await checkAuthStatus();
      if (!status.connected || identity !== sessionFileIdentity())
        return json(res, 409, { error: "Verify the current FARAZ session before exporting." });
      res.writeHead(200, {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": 'attachment; filename="faraz-session.json"',
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(bytes);
    } catch {
      json(res, 500, { error: "The saved FARAZ session could not be exported." });
    }
  }

  function publicJob(job) {
    if (!job) return null;
    const { outputPath, abort, chunks, page, requestController, requestControllers, nextRequestAt, retryCooldownUntil, pendingCandles, ...safe } = job;
    return { ...safe, totalPackets: safe.totalPackets || chunks?.length || 0, openUrl: job.done && outputPath ? `/api/faraz/candles/open?id=${encodeURIComponent(job.id)}` : null };
  }

  function log(job, level, message) {
    job.logs.push({ time: Date.now(), level, message });
    job.updatedAt = Date.now();
    if (level === "warn" || level === "retry" || level === "error") {
      reportDiagnostic?.(level === "error" ? "ERROR" : "WARN", `FARAZ_EXPORT_${level.toUpperCase()}`,
        new Error(message), { jobId: job.id, stage: job.stage, symbol: job.symbol, route: "/api/faraz/candles/status" });
    }
  }

  function captureHistoryResponse(job, request, response, text) {
    if (!job.responseAuditPath) return;
    try {
      const record = {
        capturedAt: new Date().toISOString(),
        stage: job.stage,
        request,
        response: { status: response.status, ok: response.ok, body: text },
      };
      fs.appendFileSync(job.responseAuditPath, `${JSON.stringify(record)}\n`, "utf8");
      job.capturedResponseCount = (job.capturedResponseCount || 0) + 1;
    } catch (error) {
      // Diagnostics must never turn an otherwise valid export into a failure.
      if (!job.responseAuditWriteFailed) {
        job.responseAuditWriteFailed = true;
        log(job, "warn", `Response audit could not be written: ${describeError(error)}.`);
      }
    }
  }

  function logPacketProgress(job, packetNumber, rows) {
    // Keep the browser responsive for long exports.  Packet-level successes
    // are sampled to at most 26 lines; failures and HTTP retries are never
    // sampled and retain their full diagnostic context.
    const total = job.chunks.length;
    const step = Math.max(1, Math.ceil(total / 24));
    if (packetNumber !== 1 && packetNumber !== total && packetNumber % step) return;
    const percent = total ? Math.round(packetNumber / total * 100) : 0;
    log(job, "success", `Primary progress ${Math.min(packetNumber, total)}/${total} (${percent}%): latest packet returned ${rows.length} in-range valid candle(s); total rows received ${job.receivedRows.toLocaleString("en-US")}.`);
  }

  function describeJobRequest(job, chunk) {
    return `stage=${job.stage}; endpoint=${job.endpoint}; symbol=${job.endpointSymbolName}; resolution=${job.resolution}; adjustType=${job.adjustType}; range=${tehranDisplayTime(chunk.from)}→${tehranDisplayTime(chunk.to)}`;
  }

  function describeError(error) {
    const cause = error?.cause?.message ? `; cause=${error.cause.message}` : "";
    const status = Number.isFinite(error?.status) ? `; httpStatus=${error.status}` : "";
    return `${error?.name || "Error"}: ${error?.message || "Unknown failure"}${status}${cause}`;
  }

  async function cancellableDelay(job, delayMs) {
    const deadline = Date.now() + delayMs;
    while (Date.now() < deadline) {
      if (job.abort.cancelled) throw new Error("Extraction cancelled.");
      await new Promise((resolve) => setTimeout(resolve, Math.min(100, deadline - Date.now())));
    }
  }

  async function paceRequest(job) {
    const now = Date.now();
    // The scheduler is shared by all workers: requests stay concurrent in
    // flight, while starts are smooth and a server-protection cooldown applies
    // globally instead of causing a retry burst.
    const scheduledAt = Math.max(now, Number(job.nextRequestAt) || now, Number(job.retryCooldownUntil) || now);
    job.nextRequestAt = scheduledAt + job.rateLimitMs;
    if (scheduledAt > now) await cancellableDelay(job, scheduledAt - now);
  }

  function stopExportRequests(job) {
    job.abort.cancelled = true;
    job.requestController?.abort();
    for (const controller of job.requestControllers || []) controller.abort();
  }

  async function runConcurrent(job, entries, concurrency, worker) {
    const results = new Array(entries.length);
    let cursor = 0;
    let failure;
    const workers = Array.from({ length: Math.min(Math.max(1, concurrency), entries.length) }, async () => {
      try {
        while (!job.abort.cancelled) {
          const index = cursor++;
          if (index >= entries.length) return;
          results[index] = await worker(entries[index], index);
        }
        throw new Error("Extraction cancelled.");
      } catch (error) {
        if (!failure) {
          failure = { error };
          stopExportRequests(job);
        }
      }
    });
    await Promise.all(workers);
    if (failure) throw failure.error;
    return results;
  }

  async function fetchChunkOnce(job, chunk) {
    const url = new URL(job.endpoint);
    // FARAZ excludes `to`. Cover the full window up to the next packet, while
    // accepting only candle timestamps within the user's inclusive range.
    const request = {
      symbolName: job.endpointSymbolName, resolution: farazHistoryResolution(job.resolution),
      from: chunk.from, to: Math.min(chunk.to + job.timeframeSeconds, job.requestedTo + 1),
      countback: chunk.countback, firstDataRequest: false, latest: false,
      adjustType: job.adjustType, json: true,
    };
    for (const [key, value] of Object.entries(request)) url.searchParams.set(key, String(value));
    let response, text;
    const requestController = new AbortController();
    job.requestController = requestController;
    job.requestControllers?.add(requestController);
    try {
      await paceRequest(job);
      ({ response, text } = await directRequest(url, { controller: requestController, readResponse: readResponseText }));
    } catch (cause) {
      if (job.abort.cancelled) throw new Error("Extraction cancelled.");
      const error = new Error(cause?.name === "AbortError" ? "FARAZ history request timed out." : `FARAZ network error: ${cause?.message || "Network error"}`);
      error.cause = cause;
      throw error;
    } finally {
      if (job.requestController === requestController) job.requestController = null;
      job.requestControllers?.delete(requestController);
    }
    captureHistoryResponse(job, request, response, text);
    if (!response.ok) {
      const error = new Error(`FARAZ history request failed with HTTP ${response.status}: ${text}`);
      error.status = response.status;
      throw error;
    }
    let payload;
    try { payload = JSON.parse(text); }
    catch {
      const error = new Error("FARAZ returned invalid JSON with HTTP 200.");
      error.status = 200;
      throw error;
    }
    const normalized = normalizeHistoryPayloadDetails(payload);
    if (normalized.rejectedRows) {
      throw new Error(`FARAZ packet ${chunk.index + 1} contained ${normalized.rejectedRows} malformed or invalid candle row(s).`);
    }
    const inRange = normalized.candles.filter((candle) => candle.time >= request.from && candle.time < request.to);
    const outsideRange = normalized.candles.length - inRange.length;
    if (outsideRange) {
      job.outsideRangePackets = (job.outsideRangePackets || 0) + 1;
      job.outsideRangeRows = (job.outsideRangeRows || 0) + outsideRange;
      const sampleStep = Math.max(1, Math.ceil(job.chunks.length / 12));
      if (job.outsideRangePackets <= 2 || job.outsideRangePackets % sampleStep === 0) {
        log(job, "warn", `${chunk.label || `Packet ${chunk.index + 1}/${job.chunks.length}`} returned ${outsideRange} countback candle(s) outside its requested range; they were excluded from validation and storage. Total excluded so far: ${job.outsideRangeRows}.`);
      }
    }
    return inRange;
  }

  async function fetchChunk(job, chunk) {
    for (let attempt = 1; attempt <= MAX_PACKET_ATTEMPTS; attempt++) {
      try {
        const rows = await fetchChunkOnce(job, chunk);
        if (!rows.length) log(job, "info", `${chunk.label || `Packet ${chunk.index + 1}/${job.chunks.length}`} received HTTP 200 with a valid empty response; FARAZ has no candle for this interval.`);
        return rows;
      } catch (error) {
        if (job.abort.cancelled || error?.name === "AbortError") throw new Error("Extraction cancelled.");
        if (attempt === MAX_PACKET_ATTEMPTS) {
          throw new Error(`${chunk.label || `Packet ${chunk.index + 1}/${job.chunks.length}`} failed after ${MAX_PACKET_ATTEMPTS} attempts: ${describeError(error)}; ${describeJobRequest(job, chunk)}.`);
        }
        const delay = RETRY_BASE_DELAY_MS * 2 ** (attempt - 1) + Math.floor(Math.random() * RETRY_BASE_DELAY_MS);
        const label = chunk.label || `Packet ${chunk.index + 1}/${job.chunks.length}`;
        job.retryCooldownUntil = Math.max(Number(job.retryCooldownUntil) || 0, Date.now() + delay);
        log(job, "retry", `${label} failed attempt ${attempt}/${MAX_PACKET_ATTEMPTS}: ${describeError(error)}; ${describeJobRequest(job, chunk)}. Retry is queued after a shared ${delay} ms cooldown.`);
      }
    }
    throw new Error("FARAZ history request failed.");
  }

  function shutdown() {
    if (shutdownPromise) return shutdownPromise;
    shuttingDown = true;
    cancelAuthStatusChecks();
    rawUpdateGate.abortUpdates();
    shutdownPromise = (async () => {
      for (const job of jobs.values()) {
        if (!job.running && !job.awaitingCoverageDecision) continue;
        stopExportRequests(job);
      }
      await Promise.allSettled([...pendingLaunches]);
      await closeBrowserContext({ forceKill: true });
    })();
    return shutdownPromise;
  }

  async function recoverCoverageGaps(job, initialCandles) {
    const originalGaps = findCandleCoverageGaps(initialCandles, {
      from: job.requestedFrom, to: job.requestedTo, timeframeSeconds: job.timeframeSeconds,
    });
    if (!originalGaps.length) return { candles: initialCandles, records: [], coverageComplete: true };
    const originalMissingSlots = originalGaps.reduce((total, gap) => total + gap.missingCandles, 0);

    log(job, "warn", `${originalGaps.length} source-timeframe coverage gap interval(s) were detected, including request boundaries. Replaying the missing intervals before saving.`);
    const supplemental = [];
    let candles = initialCandles;
    let remainingGaps = originalGaps;
    let attempts = 0;
    while (remainingGaps.length && attempts < MAX_COVERAGE_RECOVERY_ROUNDS) {
      attempts++;
      const missingBeforeReplay = remainingGaps.reduce((total, gap) => total + gap.missingCandles, 0);
      const chunks = buildCoverageRecoveryChunks(remainingGaps, {
        from: job.requestedFrom, to: job.requestedTo, timeframeSeconds: job.timeframeSeconds,
        packetSize: job.packetSize, startIndex: job.totalPackets,
      }).map((chunk, index) => ({ ...chunk, label: `Coverage replay ${attempts}.${index + 1}` }));
      if (!chunks.length) break;
      job.totalPackets += chunks.length;
      log(job, "info", `Coverage replay ${attempts}/${MAX_COVERAGE_RECOVERY_ROUNDS} started for ${remainingGaps.length} interval(s) using ${chunks.length} precise packet(s).`);
      const rowsByChunk = await runConcurrent(job, chunks, PRIMARY_CONCURRENCY, async (chunk) => {
        job.sentPackets++;
        const rows = await fetchChunk(job, chunk);
        job.receivedPackets++;
        job.receivedRows += rows.length;
        return rows;
      });
      supplemental.push(...rowsByChunk);
      const merged = mergeCandles([initialCandles, ...supplemental], job.requestedFrom, job.requestedTo);
      if (merged.conflicts) throw new Error(`Coverage replay found ${merged.conflicts} conflicting duplicate candle(s); nothing was saved.`);
      candles = merged.candles;
      remainingGaps = findCandleCoverageGaps(candles, {
        from: job.requestedFrom, to: job.requestedTo, timeframeSeconds: job.timeframeSeconds,
      });
      const missingAfterReplay = remainingGaps.reduce((total, gap) => total + gap.missingCandles, 0);
      const recovered = originalMissingSlots - missingAfterReplay;
      log(job, remainingGaps.length ? "warn" : "success", `Coverage replay ${attempts} recovered ${recovered.toLocaleString("en-US")} candle(s); ${remainingGaps.length} gap interval(s) remain.`);
      if (missingAfterReplay >= missingBeforeReplay) {
        log(job, "warn", `Coverage replay ${attempts} made no progress; the remaining intervals are treated as unavailable source data instead of being requested again.`);
        break;
      }
    }
    // Both coverage scans return gaps in chronological order. Once a
    // remaining gap ends before this original gap it cannot overlap a later one.
    let remainingIndex = 0;
    const records = originalGaps.map((gap) => {
      while (remainingIndex < remainingGaps.length && remainingGaps[remainingIndex].to < gap.from) remainingIndex++;
      let remainingCandles = 0;
      for (let index = remainingIndex; index < remainingGaps.length && remainingGaps[index].from <= gap.to; index++) {
        const remaining = remainingGaps[index];
        const from = Math.max(gap.from, remaining.from);
        const to = Math.min(gap.to, remaining.to);
        if (from <= to) remainingCandles += Math.floor((to - from) / job.timeframeSeconds) + 1;
      }
      return {
        ...gap,
        attempts,
        recoveredCandles: gap.missingCandles - remainingCandles,
        remainingCandles,
        status: remainingCandles ? "source_gap" : "recovered",
      };
    });
    return { candles, records, coverageComplete: !remainingGaps.length };
  }

  function verifyCollectedCandles(job, candles, coverageComplete) {
    const verification = verifySavedCandles(candles, {
      from: job.mode === "count" ? candles[0]?.time : job.requestedFrom,
      to: job.requestedTo,
      timeframeSeconds: job.timeframeSeconds,
      sessionAligned: usesSessionAlignedHistory(job.timeframeSeconds),
    });
    if (!verification.valid) {
      const failed = verification.checks.filter((check) => !check.passed).map((check) => `${check.label}: ${check.detail}`).join("; ");
      throw new Error(`Primary packet integrity verification failed: ${failed}`);
    }
    log(job, coverageComplete ? "success" : "warn", coverageComplete
      ? `Packet integrity and source-timeframe coverage verification passed for ${candles.length.toLocaleString("en-US")} candle(s).`
      : `Packet integrity passed for ${candles.length.toLocaleString("en-US")} candle(s), but source-timeframe coverage remains incomplete after precise replays.`);
    return candles;
  }

  function saveExtractedCandles(job, candles, { coverageComplete, effectiveRequestedFrom, continuedFromAvailable = false }) {
    const saveFrom = Number(effectiveRequestedFrom);
    if (!Number.isSafeInteger(saveFrom) || !candles.length || candles[0].time < saveFrom) {
      throw new Error("The selected FARAZ continuation range is invalid.");
    }
    let gaps = 0;
    for (let index = 1; index < candles.length; index++) if (candles[index].time - candles[index - 1].time > job.timeframeSeconds) gaps++;
    fs.mkdirSync(outputDir, { recursive: true });
    fs.mkdirSync(temporaryOutputDir, { recursive: true });
    const filename = buildCandleFilename(job.symbolName, job.resolution, candles[0].time, candles.at(-1).time);
    const { broker, symbol } = marketIdentity(job.symbolName);
    job.outputPath = path.join(outputDir, broker.toUpperCase(), symbol.toUpperCase(), filename);
    const serialized = JSON.stringify(candles);
    const validationRange = { from: saveFrom, to: job.requestedTo, timeframeSeconds: job.timeframeSeconds,
      sessionAligned: usesSessionAlignedHistory(job.timeframeSeconds) };
    if (fs.existsSync(job.outputPath)) {
      const existing = fs.readFileSync(job.outputPath, "utf8");
      if (existing !== serialized) throw new Error(`A different candle file already exists at data/raw/${filename}.`);
      const validation = verifySavedCandles(JSON.parse(existing), validationRange);
      job.validation = validation.checks;
      if (!validation.valid) throw new Error("Existing RAW file validation failed; it was not reused.");
    } else {
      const temporaryPath = path.join(temporaryOutputDir, `${job.id}.json.tmp`);
      let published = false;
      try {
        fs.writeFileSync(temporaryPath, serialized, { encoding: "utf8", flag: "wx" });
        const written = fs.readFileSync(temporaryPath);
        const validation = verifySavedCandles(JSON.parse(written), validationRange);
        job.validation = validation.checks;
        if (!validation.valid) {
          for (const check of validation.checks.filter((item) => !item.passed)) log(job, "error", `Saved-file check failed: ${check.label}. ${check.detail}`);
          throw new Error("Saved RAW file validation failed; it was not moved into data/raw.");
        }
        const expectedHash = createHash("sha256").update(serialized).digest("hex");
        const writtenHash = createHash("sha256").update(written).digest("hex");
        if (expectedHash !== writtenHash) throw new Error("Saved RAW file hash verification failed; the temporary file was not published.");
        fs.mkdirSync(path.dirname(job.outputPath), { recursive: true });
        fs.renameSync(temporaryPath, job.outputPath);
        published = true;
      } finally {
        if (!published && fs.existsSync(temporaryPath)) fs.unlinkSync(temporaryPath);
      }
    }
    const resource = rawStore.write({ broker, symbol, timeframe: job.resolution, candles,
      requestedRange: { from: job.requestedFrom, to: job.requestedTo },
      effectiveRange: { from: candles[0].time, to: candles.at(-1).time }, source: "faraz" });
    job.outputPath = resource.dataPath;
    Object.assign(job, {
      running: false,
      done: true,
      completedAt: Date.now(),
      stage: continuedFromAvailable ? "Saved from first available source candle" : "Saved to data/raw",
      status: coverageComplete ? "Done" : "Saved from available source data",
      coverageComplete,
      continuedFromAvailable,
      awaitingCoverageDecision: false,
      candleCountResult: candles.length,
      gaps,
      fileName: filename,
      savedPath: `data/raw/${resource.id}`,
      finalFrom: candles[0].time,
      finalTo: candles.at(-1).time,
      effectiveRequestedFrom: saveFrom,
    });
    log(job, coverageComplete ? "success" : "warn", `${candles.length} candles were saved to data/raw/${resource.id}.`);
  }

  async function runJob(job) {
    loadStoredSession();
    const status = await authStatus(job.symbolName);
    if (!status.connected) throw new Error("FARAZ authentication is required.");
    const collected = [];
    let primaryCandles = [];
    let cursor = 0;
    while (cursor < job.chunks.length) {
      if (job.abort.cancelled) throw new Error("Extraction cancelled.");
      job.stage = "Fetching candles";
      const batchStart = cursor;
      const batch = job.chunks.slice(cursor);
      log(job, "info", `Primary collection started for ${batch.length} packet(s) using ${PRIMARY_CONCURRENCY} concurrent worker(s); request starts are paced every ${job.rateLimitMs} ms.`);
      const rowsByChunk = await runConcurrent(job, batch, PRIMARY_CONCURRENCY, async (chunk, index) => {
        const packetNumber = batchStart + index + 1;
        job.sentPackets++;
        const rows = await fetchChunk(job, chunk);
        job.receivedPackets++;
        job.receivedRows += rows.length;
        logPacketProgress(job, packetNumber, rows);
        return rows;
      });
      collected.push(...rowsByChunk);
      cursor += batch.length;
      const primarySoFar = mergeCandles(collected, job.requestedFrom, job.requestedTo);
      if (primarySoFar.conflicts) throw new Error(`Extraction found ${primarySoFar.conflicts} conflicting duplicate candle(s); nothing was saved.`);
      primaryCandles = primarySoFar.candles;
      if (cursor === job.chunks.length && job.mode === "count") {
        const merged = primarySoFar;
        if (merged.candles.length < job.candleCount) {
          const missing = job.candleCount - merged.candles.length;
          const currentSlots = Math.max(1, (job.requestedTo - job.requestedFrom) / job.timeframeSeconds);
          const density = merged.candles.length / currentSlots;
          const extensionSlots = Math.max(job.packetSize, Math.ceil((missing / Math.max(0.05, density)) * 1.15));
          const expandedFrom = job.requestedFrom - extensionSlots * job.timeframeSeconds;
          const extra = chunkRange(expandedFrom, job.requestedFrom - job.timeframeSeconds, job.timeframeSeconds, job.packetSize, job.chunks.length);
          if (job.chunks.length + extra.length > MAX_PACKETS) throw new Error("The request exceeds the packet safety limit.");
          job.requestedFrom = expandedFrom;
          for (const extraChunk of extra) job.chunks.push(extraChunk);
          job.totalPackets += extra.length;
          log(job, "warn", `${merged.candles.length}/${job.candleCount} candles collected; appended ${extra.length} older packet(s).`);
        }
      }
    }
    collected.length = 0;
    const coverageRecovery = await recoverCoverageGaps(job, primaryCandles);
    const candles = job.mode === "count" ? coverageRecovery.candles.slice(-job.candleCount) : coverageRecovery.candles;
    if (!candles.length) throw new Error("No valid candles were returned for the requested range.");
    if (job.mode === "count" && candles.length !== job.candleCount) throw new Error(`Only ${candles.length}/${job.candleCount} candles were available.`);
    job.stage = "Verifying completeness";
    verifyCollectedCandles(job, candles, coverageRecovery.coverageComplete);
    // Both collection and recovery already rejected conflicts and removed duplicates.
    Object.assign(job, { duplicates: 0, conflicts: 0, suspiciousGaps: coverageRecovery.records });
    if (!coverageRecovery.coverageComplete && job.mode === "range" && !job.saveAvailable) {
      Object.assign(job, {
        running: false,
        done: false,
        awaitingCoverageDecision: true,
        stage: "Source data unavailable",
        status: "Decision required",
        coverageComplete: false,
        continueFrom: candles[0].time,
        pendingCandles: candles,
      });
      log(job, "warn", `FARAZ has no data for part of the requested range. No file was saved; choose whether to cancel or continue from ${tehranDisplayTime(candles[0].time)}.`);
      return;
    }
    saveExtractedCandles(job, candles, {
      coverageComplete: coverageRecovery.coverageComplete,
      effectiveRequestedFrom: job.mode === "count" ? candles[0].time : job.requestedFrom,
    });
  }

  function resolveCoverageDecision(job, decision) {
    if (!job?.awaitingCoverageDecision) throw new Error("This extraction is not waiting for a source-data decision.");
    if (decision === "cancel") {
      delete job.pendingCandles;
      Object.assign(job, {
        awaitingCoverageDecision: false,
        cancelledByUser: true,
        cancelledAt: Date.now(),
        stage: "Cancelled before saving",
        status: "Cancelled",
      });
      log(job, "warn", "Extraction cancelled by the user because FARAZ has no data for part of the requested range. No file was saved.");
      return publicJob(job);
    }
    if (decision !== "continue_from_available") throw new Error("Choose cancel or continue_from_available.");
    const candles = job.pendingCandles?.filter((candle) => candle.time >= job.continueFrom) || [];
    if (!candles.length) throw new Error("No FARAZ candles are available after the selected continuation point.");
    saveExtractedCandles(job, candles, {
      coverageComplete: false, effectiveRequestedFrom: job.continueFrom, continuedFromAvailable: true,
    });
    delete job.pendingCandles;
    log(job, "warn", `The user continued the export from the first available FARAZ candle at ${tehranDisplayTime(job.continueFrom)}.`);
    return publicJob(job);
  }

  async function startJob(params) {
    if (shuttingDown) throw new Error("FARAZ service is shutting down.");
    const symbolName = String(params.symbolName || "").trim();
    const resolution = String(params.resolution || "").trim().toUpperCase();
    if (!symbolName) throw new Error("Symbol is required.");
    const timeframeSeconds = parseResolutionToSeconds(resolution);
    const packetSize = Math.min(1000, Math.max(1, Math.trunc(Number(params.packetSize) || 1000)));
    const rateLimitValue = Number(params.rateLimitMs);
    const rateLimitMs = Math.min(MAX_RATE_LIMIT_MS, Math.max(30, Number.isFinite(rateLimitValue) ? Math.trunc(rateLimitValue) : 30));
    const mode = params.mode === "range" ? "range" : "count";
    const saveAvailable = mode === "range" && params.saveAvailable === true;
    const originalRequestedTo = Math.trunc(Number(params.to));
    if (!Number.isFinite(originalRequestedTo) || originalRequestedTo <= 0) throw new Error("End timestamp must be a valid Unix epoch.");
    // A candle open at the upper boundary is eligible only after its full
    // timeframe has elapsed. An older explicit end stays inclusive.
    const closedTo = Math.min(originalRequestedTo, Math.floor(now() / 1000) - timeframeSeconds);
    const candleCount = mode === "count" ? Math.max(1, Math.trunc(Number(params.candleCount) || 1000)) : null;
    const originalRequestedFrom = mode === "count"
      ? closedTo - Math.ceil(candleCount * timeframeSeconds * 1.35)
      : Math.trunc(Number(params.from));
    if (mode === "range" && (!Number.isFinite(originalRequestedFrom) || originalRequestedFrom >= originalRequestedTo)) throw new Error("From timestamp must be earlier than To.");
    const sessionAligned = usesSessionAlignedHistory(timeframeSeconds);
    const requestedFrom = sessionAligned ? originalRequestedFrom : Math.ceil(originalRequestedFrom / timeframeSeconds) * timeframeSeconds;
    const requestedTo = sessionAligned ? closedTo : Math.floor(closedTo / timeframeSeconds) * timeframeSeconds;
    if (requestedFrom > requestedTo) throw new Error("The selected range contains no complete timeframe slot.");
    const chunks = chunkRange(requestedFrom, requestedTo, timeframeSeconds, packetSize);
    const id = randomUUID();
    const host = safeHost(params.host || historyAuth?.host);
    const capturedEndpoint = historyAuth?.endpoint && new URL(historyAuth.endpoint).host === host ? historyAuth.endpoint : null;
    const captureResponses = Boolean(params.captureResponses);
    const responseAuditPath = captureResponses ? path.join(temporaryOutputDir, `${id}.faraz-responses.ndjson`) : null;
    if (responseAuditPath) fs.mkdirSync(temporaryOutputDir, { recursive: true });
    const job = { id, running: true, done: false, error: null, stage: "Preparing", status: "Starting", mode, saveAvailable, symbolName, endpointSymbolName: endpointSymbolName(symbolName), resolution, timeframeSeconds, packetSize, rateLimitMs, candleCount, requestedFrom, originalRequestedFrom, requestedTo, originalRequestedTo, rangeAdjusted: requestedFrom !== originalRequestedFrom || requestedTo !== originalRequestedTo, host, endpoint: capturedEndpoint || `https://${host}${HISTORY_PATH}`, adjustType: historyAuth?.adjustType || "2", primaryConcurrency: PRIMARY_CONCURRENCY, retryConcurrency: PRIMARY_CONCURRENCY, sentPackets: 0, receivedPackets: 0, receivedRows: 0, outsideRangePackets: 0, outsideRangeRows: 0, totalPackets: chunks.length, coverageComplete: null, captureResponses, responseAuditPath, capturedResponseCount: 0, createdAt: Date.now(), updatedAt: Date.now(), chunks, logs: [], validation: [], abort: { cancelled: false }, cancelRequested: false, requestControllers: new Set(), nextRequestAt: Date.now(), retryCooldownUntil: 0 };
    jobs.set(id, job);
    log(job, "info", `Extraction prepared with ${chunks.length} packet(s).`);
    runJob(job).catch((error) => {
      Object.assign(job, { running: false, done: false, failedAt: Date.now(), stage: error.message === "Extraction cancelled." ? "Cancelled" : "Error", status: "Failed", error: error.message });
      log(job, error.message === "Extraction cancelled." ? "warn" : "error", `${describeError(error)}; jobId=${job.id}; symbol=${job.endpointSymbolName}; resolution=${job.resolution}; endpoint=${job.endpoint}; requestedRange=${tehranDisplayTime(job.requestedFrom)}→${tehranDisplayTime(job.requestedTo)}; sentPackets=${job.sentPackets}; receivedPackets=${job.receivedPackets}; receivedRows=${job.receivedRows}.`);
    }).finally(() => {
      job.requestController = null;
      job.requestControllers?.clear();
      job.chunks.length = 0;
    });
    return publicJob(job);
  }

  return {
    name: "faraz-candle-export-api",
    shutdown,
    configureServer(server) {
      server.watcher?.once("close", () => { void shutdown(); });
      server.httpServer?.once("close", () => { void shutdown(); });
      // Authentication is intentionally user-driven. Status checks inspect a
      // saved file without a browser and migrate legacy DPAPI files once.
      useApiRoute(server.middlewares, "/api/faraz/auth/open", ["POST"], async (_req, res) => {
        try { await ensureContext({ showLogin: true }); json(res, 200, { ok: true, state: "waiting_for_login" }); }
        catch (error) { json(res, 500, { error: error.message }); }
      });
      useApiRoute(server.middlewares, "/api/faraz/auth/browser", ["POST"], async (_req, res) => {
        try { await ensureContext({ showBrowser: true }); json(res, 200, { ok: true }); }
        catch (error) { json(res, 500, { error: error.message }); }
      });
      useApiRoute(server.middlewares, "/api/faraz/auth/status", ["GET"], async (req, res) => {
        const params = new URL(req.url || "", "http://localhost").searchParams;
        try {
          const status = await (params.get("passive") === "1"
            ? pollAuthStatus()
            : checkAuthStatus(params.get("symbolName") || undefined));
          json(res, 200, status);
        } catch (error) {
          json(res, 200, { connected: false, state: "expired_session", error: error.message });
        }
      });
      useApiRoute(server.middlewares, "/api/faraz/auth/logout", ["POST"], async (_req, res) => {
        try { await logoutFromLoginBrowser(); json(res, 200, { ok: true, state: "not_connected" }); }
        catch (error) { json(res, 500, { error: error.message }); }
      });
      useApiRoute(server.middlewares, "/api/faraz/auth/session", ["POST"], async (req, res) => {
        if (!isLocalSessionTransfer(req)) return json(res, 403, { error: "Transfer FARAZ sessions from the local TradingBot workstation." });
        const action = new URL(req.url || "", "http://localhost").searchParams.get("action");
        if (action === "import") return importSession(req, res);
        if (action === "export") return exportSession(res);
        json(res, 400, { error: "Select a FARAZ session transfer action." });
      });
      useApiRoute(server.middlewares, "/api/faraz/candles/temporary", ["DELETE"], (req, res) => {
        const kind = new URL(req.url || "", "http://localhost").searchParams.get("kind");
        const pattern = kind === "scratch" ? /^(?:update-)?[a-f0-9-]{36}\.json\.tmp$/i
          : kind === "captures" ? /^[a-f0-9-]{36}\.faraz-responses\.ndjson$/i : null;
        if (!pattern) return json(res, 400, { error: "Select a temporary FARAZ file category." });
        if (rawUpdateGate.hasUpdates() || [...jobs.values()].some(job => job.running || job.awaitingCoverageDecision)) {
          return json(res, 409, { error: "A FARAZ job is using temporary files. Try again after it finishes." });
        }
        try {
          if (!fs.existsSync(temporaryOutputDir)) return json(res, 200, { deleted: 0 });
          const directory = fs.realpathSync(temporaryOutputDir);
          if (directory !== path.join(fs.realpathSync(localState.root), "tmp", "faraz-candle-exports")) {
            return json(res, 409, { error: "The temporary FARAZ folder is outside its expected location." });
          }
          let deleted = 0;
          for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
            if (!entry.isFile() || !pattern.test(entry.name)) continue;
            fs.unlinkSync(path.join(directory, entry.name));
            deleted += 1;
          }
          return json(res, 200, { deleted });
        } catch {
          return json(res, 500, { error: "Could not clear the selected FARAZ files." });
        }
      });
      useApiRoute(server.middlewares, "/api/faraz/candles/start", ["POST"], async (req, res) => {
        try {
          const status = await authStatus();
          if (!status.connected) return json(res, 401, { error: "Sign in to FARAZ before starting extraction." });
          json(res, 202, await startJob(await readJson(req)));
        } catch (error) { json(res, 400, { error: error.message }); }
      });
      useApiRoute(server.middlewares, "/api/faraz/candles/status", ["GET"], (req, res) => {
        const id = new URL(req.url || "", "http://localhost").searchParams.get("id");
        const job = jobs.get(id);
        job ? json(res, 200, publicJob(job)) : json(res, 404, { error: "Extraction was not found." });
      });
      useApiRoute(server.middlewares, "/api/faraz/candles/cancel", ["POST"], async (req, res) => {
        try {
          const { id } = await readJson(req);
          const job = jobs.get(id);
          if (!job) return json(res, 404, { error: "Extraction was not found." });
          job.cancelRequested = true;
          stopExportRequests(job);
          if (job.awaitingCoverageDecision) resolveCoverageDecision(job, "cancel");
          json(res, 200, { ok: true });
        } catch (error) { json(res, 400, { error: error.message }); }
      });
      useApiRoute(server.middlewares, "/api/faraz/candles/coverage-decision", ["POST"], async (req, res) => {
        try {
          const { id, decision } = await readJson(req);
          const job = jobs.get(id);
          if (!job) return json(res, 404, { error: "Extraction was not found." });
          json(res, 200, resolveCoverageDecision(job, decision));
        } catch (error) { json(res, 400, { error: error.message }); }
      });
      useApiRoute(server.middlewares, "/api/faraz/candles/open", ["POST"], async (req, res) => {
        const id = new URL(req.url || "", "http://localhost").searchParams.get("id");
        const job = jobs.get(id);
        try {
          if (!job?.done || !job.outputPath) throw new Error("Export file is not ready.");
          await openSavedFile(job.outputPath);
          json(res, 200, { ok: true });
        } catch (error) { json(res, 404, { error: error.message }); }
      });
      useApiRoute(server.middlewares, "/api/faraz/candles/download", ["GET", "HEAD"], async (req, res) => {
        const id = new URL(req.url || "", "http://localhost").searchParams.get("id");
        const job = jobs.get(id);
        if (!job?.done || !job.outputPath || !fs.existsSync(job.outputPath)) return json(res, 404, { error: "Export file is not ready." });
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(job.fileName)}`);
        res.setHeader("Cache-Control", "no-store");
        if (req.method === "HEAD") return res.end();
        try {
          await pipeline(fs.createReadStream(job.outputPath), res);
        } catch (error) {
          if (!res.destroyed) res.destroy(error);
        }
      });

      // ---- Update Chart Data Endpoint ----
      // Appends new candles to an existing file and renames it with updated TO timestamp.
      useApiRoute(server.middlewares, "/api/candle-files/update", ["POST"], async (req, res) => {
        try {
          // A multi-hour 1S update can legitimately contain thousands of
          // candles. Keep the normal API body limit small, but allow this
          // validated endpoint enough room for a bounded candle batch.
          const params = await readJson(req, 25_000_000);
          const fileId = String(params.id || "").trim();
          const newCandles = Array.isArray(params.newCandles) ? params.newCandles.map((row) => ({
            time: Math.trunc(Number(row?.time)),
            open: Number(row?.open),
            high: Number(row?.high),
            low: Number(row?.low),
            close: Number(row?.close),
          })) : [];
          const lastCandleTime = Math.trunc(Number(params.lastCandleTime));

          if (!fileId) return json(res, 400, { error: "File ID is required." });
          if (!Array.isArray(newCandles) || !newCandles.length) return json(res, 400, { error: "No new candles provided." });
          if (!Number.isFinite(lastCandleTime) || lastCandleTime <= 0) return json(res, 400, { error: "Invalid lastCandleTime." });

          const resource = rawStore.resolve(fileId);
          if (!resource) return json(res, 404, { error: "Candle file was not found or its logical ID is invalid." });
          if (rawUpdateGate.hasPauses() && rawUpdateGate.isPaused(rawStore.get(fileId)?.chartId))
            return json(res, 409, rawApplyPaused);
          const filePath = resource.dataPath;
          const existingCandles = JSON.parse(fs.readFileSync(filePath, "utf8"));
          if (!Array.isArray(existingCandles) || !existingCandles.length) return json(res, 400, { error: "Invalid candle file format." });
          const timeframeMatch = fileId.match(/(?:^|[\s_])(\d+[SMHD])(?:[\s_]|FROM|$)/i);
          if (!timeframeMatch) return json(res, 400, { error: "The candle file timeframe could not be determined." });
          const timeframeSeconds = parseResolutionToSeconds(timeframeMatch[1]);
          const validCandle = (row) => Number.isSafeInteger(row.time) && row.time > 0
            && [row.open, row.high, row.low, row.close].every(Number.isFinite)
            && row.high >= Math.max(row.open, row.close, row.low)
            && row.low <= Math.min(row.open, row.close, row.high);
          if (!newCandles.every(validCandle)) return json(res, 400, { error: "One or more new candles are invalid." });
          if (newCandles.some((row, index) => index && row.time <= newCandles[index - 1].time
            || index && (row.time - newCandles[index - 1].time) % timeframeSeconds !== 0)) {
            return json(res, 400, { error: "New candles are not chronological at the source timeframe." });
          }
          const firstExistingTime = Number(existingCandles[0]?.time);
          const existingLastTime = Number(existingCandles.at(-1)?.time);
          const existingValidation = verifySavedCandles(existingCandles, {
            from: firstExistingTime, to: existingLastTime, timeframeSeconds,
          });
          if (!existingValidation.valid) return json(res, 409, { error: "The existing RAW candle file is invalid." });
          if (newCandles.some((row) => (row.time - firstExistingTime) % timeframeSeconds !== 0)) {
            return json(res, 400, { error: "One or more candles do not align with the RAW file timeframe." });
          }

          const { candles: merged, added, ignoredExisting } = mergeChartUpdateCandles(existingCandles, newCandles);
          const mergedLastTime = Number(merged.at(-1)?.time);
          if (lastCandleTime !== mergedLastTime) return json(res, 409, { error: "lastCandleTime must match the final merged candle." });

          const identity = parseRawFilename(path.basename(fileId));
          if (!identity) return json(res, 409, { error: "The existing RAW filename does not follow the required readable contract." });
          const newName = buildCandleFilename(`${identity.broker}:${identity.symbol}`, identity.timeframe, firstExistingTime, mergedLastTime).replace(/\.json$/, "");
          const directoryId = path.posix.dirname(fileId);
          const newFileId = directoryId === "." ? `${newName}.json` : `${directoryId}/${newName}.json`;
          const newFilePath = path.join(inputDir, ...newFileId.split("/"));
          if (newFileId !== fileId && fs.existsSync(newFilePath)) return json(res, 409, { error: "A candle file with the updated name already exists." });

          const serialized = JSON.stringify(merged);
          const temporaryPath = path.join(temporaryOutputDir, `update-${randomUUID()}.json.tmp`);
          fs.mkdirSync(temporaryOutputDir, { recursive: true });
          fs.writeFileSync(temporaryPath, serialized, { encoding: "utf8", flag: "wx" });
          try {
            const validation = verifySavedCandles(merged, {
              from: firstExistingTime, to: mergedLastTime, timeframeSeconds,
            });
            if (!validation.valid) throw new Error("Merged candle validation failed.");
            replaceFileWithRetry(temporaryPath, filePath);
          } finally {
            if (fs.existsSync(temporaryPath)) fs.unlinkSync(temporaryPath);
          }

          if (newFileId !== fileId) {
            moveFileWithRetry(filePath, newFilePath);
            if (fs.existsSync(resource.metaPath)) moveFileWithRetry(resource.metaPath, `${newFilePath}.meta.json`);
          }

          // Rebuild the sidecar through the resource store so every persisted
          // date stays human-readable and the content hash/count stay current.
          rawStore.list();

          json(res, 200, {
            ok: true,
            message: `Chart updated with ${added} recovered or new candles.`,
            received: newCandles.length,
            added,
            ignoredExisting,
            total: merged.length,
            newId: newFileId !== fileId ? newFileId : undefined,
          });
        } catch (error) {
          json(res, 500, { error: error.message });
        }
      });
      // Records the exact source-timeframe slots that the authenticated FARAZ
      // proxy has checked. This is deliberately separate from candle writes:
      // an empty but retried response is still durable evidence and must not
      // trigger the same expensive request on the next chart update.
      useApiRoute(server.middlewares, "/api/candle-files/verification", ["POST"], async (req, res) => {
        try {
          const params = await readJson(req, 25_000_000);
          const fileId = String(params.id || "").trim();
          const timeframeSeconds = Math.trunc(Number(params.timeframeSeconds));
          const ranges = Array.isArray(params.ranges) ? params.ranges : [];
          if (!fileId) return json(res, 400, { error: "File ID is required." });
          if (!Number.isSafeInteger(timeframeSeconds) || timeframeSeconds < 1) return json(res, 400, { error: "A valid source timeframe is required." });
          if (rawUpdateGate.hasPauses() && rawUpdateGate.isPaused(rawStore.get(fileId)?.chartId))
            return json(res, 409, rawApplyPaused);
          const metadata = rawStore.recordFarazCoverage(fileId, {
            timeframeSeconds,
            retryCount: params.retryCount,
            ranges,
            checkedThrough: params.checkedThrough,
            mode: params.mode,
          });
          if (!metadata) return json(res, 404, { error: "Candle file was not found or its logical ID is invalid." });
          json(res, 200, { ok: true, farazCoverage: metadata.farazCoverage });
        } catch (error) {
          json(res, 400, { error: error.message });
        }
      });
      useApiRoute(server.middlewares, "/api/candle-files/realtime", ["POST"], async (req, res) => {
        const streamProgress = req.headers.accept === "application/x-ndjson";
        const sendResult = (status, result) => {
          if (status === 200) result = { ...result, supportsRecentVerification: true };
          if (!res.headersSent) {
            if (!streamProgress || status !== 409) return json(res, status, result);
            res.writeHead(200, { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" });
          }
          res.end(`${JSON.stringify({ status, result })}\n`);
        };
        let lastProgress = -1;
        const reportProgress = value => {
          const progress = Math.floor(value);
          if (!streamProgress || res.destroyed || progress <= lastProgress) return;
          if (!res.headersSent) res.writeHead(200, { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" });
          lastProgress = progress;
          res.write(`${JSON.stringify({ progress })}\n`);
        };
        const controller = new AbortController();
        const { signal } = controller;
        const onClose = () => controller.abort();
        res.once("close", onClose);
        let finishUpdate, finishVerification;
        try {
          let params;
          try { params = await readJson(req); }
          catch (error) { return json(res, 400, { error: error.message }); }
          signal.throwIfAborted();
          if (!params || typeof params !== "object") return json(res, 400, { error: "A RAW catch-up request is required." });
          const id = typeof params.id === "string" ? params.id.trim() : "";
          const chartId = typeof params.chartId === "string" ? params.chartId.trim() : "";
          const { lastCandleTime, baseSha256, historyPacketLimit, previousTail, catchUpThrough, verificationBoundary, verificationThrough } = params;
          const phase = params.phase;
          const verifyAll = params.verifyAll === true;
          const catchUp = verifyAll && params.catchUp === true;
          const parallelVerification = verificationThrough !== undefined;
          if (phase !== undefined && phase !== "latest" && phase !== "history" && phase !== "recent" && phase !== "replay") {
            return json(res, 400, { error: "The live update phase is invalid." });
          }
          if (historyPacketLimit !== undefined && (phase !== "history" || !Number.isSafeInteger(historyPacketLimit)
            || historyPacketLimit < 1 || historyPacketLimit > AUTOMATIC_VERIFICATION_PACKETS)) {
            return json(res, 400, { error: "The history packet limit is invalid." });
          }
          if (!id || !chartId || !Number.isSafeInteger(lastCandleTime) || lastCandleTime <= 0
            || typeof baseSha256 !== "string" || !/^[a-f0-9]{64}$/.test(baseSha256)) {
            return json(res, 400, { error: "A RAW file ID, chart ID, last candle time and base SHA-256 are required." });
          }
          if (phase === "recent" && (params.verifyAll === true || !Number.isSafeInteger(previousTail)
            || previousTail <= 0 || previousTail >= lastCandleTime)) {
            return json(res, 400, { error: "Recent verification requires the RAW tail before the append." });
          }
          if ((params.catchUp === true && (!verifyAll || phase !== undefined))
            || (catchUpThrough !== undefined && (!catchUp || !Number.isSafeInteger(catchUpThrough) || catchUpThrough <= 0))
            || (parallelVerification && (!verifyAll || catchUp || phase !== undefined || !Number.isSafeInteger(verificationThrough)
              || verificationThrough <= 0 || verificationThrough > lastCandleTime))
            || (verificationBoundary !== undefined && (!verifyAll || phase !== undefined || !Number.isSafeInteger(verificationBoundary)
              || verificationBoundary <= 0 || verificationBoundary > now()))) {
            return json(res, 400, { error: "The live verification market boundary is invalid." });
          }
          if (shuttingDown) return json(res, 503, { error: "FARAZ service is shutting down." });
          if (phase !== "replay" && rawUpdateGate.isPaused(chartId)) return sendResult(409, rawApplyPaused);
          const verifying = rawUpdateGate.isVerifying(chartId);
          const busy = parallelVerification ? verifying : phase !== "replay"
            && (rawUpdateGate.isUpdating(chartId) || (verifying && phase !== "latest"));
          const catchingUp = () => sendResult(409, { code: "RAW_BUSY", error: "This RAW file is already catching up." });
          const changed = (file) => sendResult(409, {
            code: "RAW_CHANGED", error: "The selected RAW file changed. Reload its current version before retrying.",
            ...(file?.chartId === chartId ? { file: publicRawFile(file) } : {}),
          });
          let version = rawStore.version(id);
          const file = rawStore.get(id);
          if (!file || file.chartId !== chartId) {
            const latest = rawStore.get(realtimeFileIds.get(chartId));
            if ((phase === "latest" || phase === "replay") && params.verifyAll !== true && latest?.chartId === chartId) {
              const candles = rawStore.readCommittedCandleAppend(latest, { id, lastCandleTime, baseSha256 });
              const verification = latest.metadata.candleVerification;
              if (candles && verification) {
                return sendResult(200, { file: publicRawFile(latest), candles, corrections: [], gapCandles: [],
                  verification: { status: verification.status, verifiedCount: verification.verifiedCount,
                    totalCount: verification.totalCount, checkedCount: 0, correctedCount: 0, recoveredCount: 0 } });
              }
            }
            return busy ? catchingUp() : changed(latest);
          }
          if (phase === "replay") return changed(file);
          if (busy) return catchingUp();
          if (file.to !== lastCandleTime || file.metadata.dataSha256 !== baseSha256) return changed(file);
          if (!catchUp && verificationBoundary !== undefined && completedMarketVerifications.get(chartId) >= verificationBoundary
            && file.metadata.candleVerification) {
            const { status, verifiedCount, totalCount } = file.metadata.candleVerification;
            return sendResult(200, { file: publicRawFile(file), candles: [], corrections: [], gapCandles: [],
              verification: { status, verifiedCount, totalCount, checkedCount: 0, correctedCount: 0, recoveredCount: 0 } });
          }
          if (params.verifyAll !== true && (phase === "latest" || phase === "recent") && isRealtimeHistoryRepairActive(chartId, phase)) {
            return sendResult(409, { code: "RAW_HISTORY_REPAIR", error: "An indicator is rebuilding from this RAW revision." });
          }
          const timeframeSeconds = parseResolutionToSeconds(file.timeframe);
          const closedSteps = Math.floor((now() / 1000 - file.to) / timeframeSeconds) - 1;
          const to = file.to + closedSteps * timeframeSeconds;

          if (!version || (parallelVerification && verificationThrough < file.from)) return changed(file);
          if (parallelVerification) finishVerification = rawUpdateGate.startUpdate(chartId, controller, true);
          else finishUpdate = rawUpdateGate.startUpdate(chartId, controller);
          reportProgress(0);
          const checked = await checkRealtimeCandles(file, timeframeSeconds, to,
            { verifyAll, phase, historyPacketLimit, previousTail, version, signal, reportProgress, catchUp, catchUpThrough, verificationThrough });
          signal.throwIfAborted();
          if (!checked) return changed();
          let current = rawStore.get(id);
          const { candles, corrections, gapCandles, status, checkedCount, correctedCount, boundedCount } = checked;
          let { verification, verificationSnapshot } = checked;
          if (parallelVerification) {
            let publication;
            while ((publication = rawUpdateGate.currentUpdate(chartId))) await publication;
            signal.throwIfAborted();
            finishUpdate = rawUpdateGate.startUpdate(chartId, controller);
            current = rawStore.get(realtimeFileIds.get(chartId)) ?? rawStore.get(id);
            if (current?.chartId !== chartId || current.from !== file.from || current.to < verificationThrough) return changed(current);
            version = rawStore.version(current.id);
            if (boundedCount === undefined) {
              const prior = current.metadata.candleVerification;
              return sendResult(200, { file: publicRawFile(current), candles: [], corrections: [], gapCandles: [],
                baseSha256: current.metadata.dataSha256,
                verification: { status: "unavailable", verifiedCount: prior?.verifiedCount ?? 0, totalCount: current.count,
                  checkedCount: 0, correctedCount: 0, recoveredCount: 0 } });
            }
            const rebased = await rawStore.rebaseVerification(verificationSnapshot, file, current, version, boundedCount, signal);
            if (!rebased) return changed(current);
            verificationSnapshot = rebased.snapshot;
            const suffix = (current.metadata.candleVerification?.ranges || [])
              .filter(([, last]) => last >= boundedCount)
              .map(([first, last]) => [Math.max(first, boundedCount) + gapCandles.length, last + gapCandles.length]);
            verification = { ...verification, ...summarizeVerifiedRows([...verification.ranges, ...suffix], current.count + gapCandles.length) };
          } else if (rawStore.version(id) !== version || current?.chartId !== chartId || current.metadata.dataSha256 !== baseSha256) {
            return changed(current);
          }
          if (status !== "unavailable") reportProgress(95);
          const oldVerification = current.metadata.candleVerification;
          const previousSuccesses = oldVerification?.launcherSession === launcherSession
            ? oldVerification.successfulFullChecks ?? 0 : 0;
          const completedFullCheck = verifyAll && status === "verified" && verification.status === "verified"
            && verification.totalCount > 0 && checkedCount > 0;
          if (completedFullCheck) {
            verification = { ...verification, successfulFullChecks: previousSuccesses + 1, launcherSession };
          } else if (oldVerification?.successfulFullChecks) {
            verification = { ...verification, successfulFullChecks: oldVerification.successfulFullChecks,
              ...(oldVerification.launcherSession && { launcherSession: oldVerification.launcherSession }) };
          }
          const verificationChanged = (verification.verifiedCount || verification.nextIndex || oldVerification)
            && JSON.stringify(verification) !== JSON.stringify(oldVerification);
          const updated = candles.length || corrections.length || gapCandles.length || verificationChanged
            ? await rawStore.appendLatest(current, candles, timeframeSeconds, version, signal,
              { corrections, gapCandles, verification: verificationChanged ? verification : undefined, verificationSnapshot }) : current;
          if (!updated) return changed();
          if (updated.id !== id) realtimeFileIds.set(chartId, updated.id);
          if (verificationBoundary !== undefined && status !== "unavailable") {
            completedMarketVerifications.set(chartId,
              Math.max(completedMarketVerifications.get(chartId) ?? 0, verificationBoundary));
          }
          sendResult(200, { file: publicRawFile(updated), candles, corrections, gapCandles,
            ...(parallelVerification ? { baseSha256: current.metadata.dataSha256, verificationThrough } : {}),
            verification: { status: parallelVerification && status !== "unavailable" ? verification.status : status,
              verifiedCount: verification.verifiedCount, totalCount: verification.totalCount,
              ...(verification.launcherSession === launcherSession && { launcherSession,
                successfulFullChecks: verification.successfulFullChecks }),
              checkedCount, correctedCount, recoveredCount: gapCandles.length } });
        } catch (error) {
          if (signal.reason === rawApplyPaused && !res.destroyed) return sendResult(409, rawApplyPaused);
          if (signal.aborted || res.destroyed) return;
          if (error instanceof RawPublicationBusy) return sendResult(503, { code: "RAW_PUBLICATION_BUSY", error: error.message });
          sendResult(500, { error: error.message });
        } finally {
          res.off("close", onClose);
          finishUpdate?.();
          finishVerification?.();
        }
      });

      // ---- Faraz History Proxy ----
      useApiRoute(server.middlewares, "/api/faraz/history", ["POST"], async (req, res) => {
        try {
          const params = await readJson(req);
          const symbolName = String(params.symbolName || "").trim();
          const resolution = String(params.resolution || "1S").trim().toUpperCase();
          const timeframeSeconds = parseResolutionToSeconds(resolution);
          const from = Math.trunc(Number(params.from));
          const to = Math.trunc(Number(params.to));
          if (!symbolName) return json(res, 400, { error: "symbolName is required." });
          if (!Number.isFinite(from) || from <= 0) return json(res, 400, { error: "Invalid from." });
          if (!Number.isFinite(to) || to < from) return json(res, 400, { error: "Invalid to." });

          const { candles } = await chartHistory({ symbolName, resolution, timeframeSeconds, from, to });
          json(res, 200, candles);
        } catch (error) {
          json(res, error.status === 401 || error.status === 403 ? 401 : 502, { error: error.message, needAuth: error.status === 401 || error.status === 403 });
        }
      });

    },
  };
}

export default createFarazCandleApi();
