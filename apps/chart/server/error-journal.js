import { errorDetails, isJournalError, scrubDiagnostic } from "../src/features/diagnostic-details.js";
import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { readBoundedBody } from "./request-body.js";
import { writeAtomicCalculationCache } from "./calculation-cache.js";

const MAX_ENTRY_BYTES = 512 * 1024;
export function createErrorJournal(cacheRoot) {
  const file = path.join(cacheRoot, "error-journal.jsonl");
  const recentWarnings = [];
  function version() {
    try {
      const stat = fs.statSync(file, { throwIfNoEntry: false });
      return stat ? `${stat.mtimeMs}:${stat.size}` : "empty";
    } catch { return null; }
  }
  function read() {
    try {
      return fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map(line => {
        try { return JSON.parse(line); }
        catch { return { id: `recovery:${createHash("sha256").update(line).digest("hex")}`, scope: "SERVER", level: "ERROR",
          event: "DAMAGED_JOURNAL_RECORD", error: "A journal record could not be decoded." }; }
      });
    } catch (error) {
      if (error.code === "ENOENT") return [];
      throw error;
    }
  }

  const known = new Set();
  let indexed = false;
  let clearedAt = 0;
  function makeEntry(input) {
    const { clearedAt: _ignored, ...diagnostic } = scrubDiagnostic(input);
    return { ...diagnostic, id: input.id || randomUUID(), recordedAt: input.recordedAt ?? Date.now() };
  }

  function append(input) {
    if (input.level === "WARN") {
      recentWarnings.push(makeEntry(input));
      if (recentWarnings.length > 64) recentWarnings.shift();
      return;
    }
    if (!isJournalError(input)) return;
    if (!indexed) {
      for (const row of read()) {
        if (row.clearedAt) clearedAt = row.clearedAt;
        else known.add(row.id);
      }
      indexed = true;
    }
    if (Number.isSafeInteger(input.recordedAt) && input.recordedAt <= clearedAt) return;
    const entry = makeEntry(input);
    if (known.has(entry.id)) return;
    fs.mkdirSync(cacheRoot, { recursive: true });
    // A previous process may have stopped halfway through a record. Give
    // each new entry its own line even if that write lost its final newline.
    fs.appendFileSync(file, "\n" + JSON.stringify(entry) + "\n", { encoding: "utf8", flush: true });
    known.add(entry.id);
  }

  async function api(req, res) {
    const send = (status, body) => {
      res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(JSON.stringify(body));
    };
    try {
      if (req.method === "GET") return send(200, { entries: read().filter(row => row.id && isJournalError(row)) });
      if (req.method === "DELETE") {
        const cutoff = Date.now();
        writeAtomicCalculationCache(file, JSON.stringify({ clearedAt: cutoff }) + "\n");
        clearedAt = cutoff;
        indexed = true;
        known.clear();
        return send(200, { cleared: true });
      }
      if (req.method !== "POST") return send(405, { error: "Method not allowed." });
      if (req.headers["content-type"]?.split(";")[0] !== "application/json") return send(415, { error: "JSON required." });
      let entry;
      try { entry = JSON.parse(await readBoundedBody(req, MAX_ENTRY_BYTES)); }
      catch { return send(400, { error: "Invalid diagnostic record." }); }
      if (!entry || !/^[a-zA-Z0-9-]{8,80}$/.test(entry.id || "") || typeof entry.event !== "string"
          || !Number.isSafeInteger(entry.recordedAt) || !["WARN", "ERROR"].includes(entry.level)) {
        return send(400, { error: "Invalid diagnostic fields." });
      }
      if (!isJournalError(entry)) return send(200, { saved: false });
      append(entry);
      return send(200, { saved: true });
    } catch (error) {
      console.error("Error journal I/O failed", error);
      return send(500, { error: "The local error journal could not be accessed." });
    }
  }

  function observe(req, res, next) {
    const route = (req.url || "").split("?")[0];
    if (!(route === "/api" || route.startsWith("/api/")) || /^\/api\/error-journal\/?$/.test(route)) return next();
    const requestId = randomUUID();
    res.setHeader("X-TradingBot-Request", requestId);
    const end = res.end;
    res.end = function (body, ...args) {
      if (res.statusCode >= 400 && !res.errorJournalCaptured) {
        try {
          let details;
          const text = typeof body === "string" || Buffer.isBuffer(body) ? body.toString() : "";
          try { details = JSON.parse(text); } catch { details = text; }
          if (!["RAW_SNAPSHOT_SUPERSEDED", "RAW_APPLY_PAUSED", "NO_SAVED_CALCULATION", "LOCAL_LAUNCHER_STOPPED"].includes(details?.code)) {
            append({ scope: "SERVER", level: res.statusCode >= 500 ? "ERROR" : "WARN", event: "API_REQUEST_FAILED", method: req.method,
              route, status: res.statusCode, requestId, code: details?.code,
              error: details?.error || (typeof details === "string" && details) || `HTTP ${res.statusCode}`,
              action: res.statusCode >= 500 ? "Check the reported cause on the local server and retry the operation."
                : "Check the API path, operation and required inputs." });
          }
        } catch (error) { console.error("Error journal write failed", error); }
      }
      return end.call(this, body, ...args);
    };
    next();
  }

  function report(level, event, error, context = {}) {
    try { append({ scope: "SERVER", level, event, ...context, ...errorDetails(error) }); }
    catch (failure) { console.error("Error journal write failed", failure); }
  }

  function capture(res, event, error, context = {}) {
    try {
      append({ scope: "SERVER", level: "ERROR", event, ...context,
        httpRequestId: res.getHeader("X-TradingBot-Request"), ...errorDetails(error) });
      res.errorJournalCaptured = true;
    } catch (failure) { console.error("Error journal write failed", failure); }
  }

  return { api, observe, capture, report, version, warnings: () => recentWarnings.filter(entry =>
    entry.recordedAt >= Date.now() - 60_000) };
}
