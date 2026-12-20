import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { createRealtimeChartScheduler, requestRealtimeUpdate } from "../src/features/realtime-chart.js";
import { marketSession } from "../src/features/market-sessions.js";
import { alertObservedEventLabel, createAlertMonitor, normalizeAlertRule } from "../src/features/alerts/rules.js";
import { formatSymbolWithBroker } from "../src/ui/symbol-format.js";

export function createAdvancedAlertBackground({ cacheRoot, readPreferences, getChart, getCache, isAppend, rawSeconds, sourceRevision, fetcher, warn = () => {} }) {
  const charts = new Map(), tasks = new Map();
  const file = path.join(cacheRoot, "advanced-alert-events.ndjson");
  const entries = [], eventIds = new Set(), pending = new Map();
  let timer, closed = false;
  try {
    for (const line of fs.readFileSync(file, "utf8").split("\n").filter(Boolean)) {
      try {
        const entry = JSON.parse(line);
        if (typeof entry.id === "string" && !eventIds.has(entry.id)) {
          entries.push(entry);
          eventIds.add(entry.id);
        }
      } catch (error) { warn("ADVANCED_ALERT_HISTORY_READ_FAILED", error); }
    }
  } catch (error) { if (error.code !== "ENOENT") warn("ADVANCED_ALERT_HISTORY_READ_FAILED", error); }

  function record(task, { rule, events, stepIndexes }, raw) {
    const id = createHash("sha256").update(JSON.stringify([rule.id, task.scope.cacheId, events.map(event => event.key)])).digest("hex");
    if (eventIds.has(id) || pending.has(id)) return;
    const entry = { id, ruleId: rule.id, ruleName: rule.name, symbol: formatSymbolWithBroker(raw), scope: rule.scope,
      message: rule.message ?? "", time: events.at(-1).time, observedAt: Date.now(),
      ...(Number.isSafeInteger(rule.activatedAt) && { activatedAt: rule.activatedAt }),
      events: events.map((event, index) => ({
        key: event.key, time: event.time, sourceTime: event.sourceTime,
        behavior: event.behavior, direction: event.direction, action: event.action,
        number: event.number ?? null, verdict: event.verdict ?? null, na: event.na ?? null, changeTo: event.changeTo ?? null,
        step: (stepIndexes?.[index] ?? index) + 1, label: alertObservedEventLabel(event),
      })),
      desktop: rule.desktop !== false, sound: rule.sound, seconds: rule.seconds,
      tone: rule.tone ?? "chime", playback: rule.playback ?? "timed" };
    pending.set(id, entry);
  }

  function flushHistory() {
    if (!pending.size) return;
    try {
      fs.mkdirSync(cacheRoot, { recursive: true });
      for (const [id, entry] of pending) {
        fs.appendFileSync(file, JSON.stringify(entry) + "\n");
        entries.push(entry);
        eventIds.add(id);
        pending.delete(id);
      }
    } catch (error) { warn("ADVANCED_ALERT_HISTORY_SAVE_FAILED", error); }
  }

  function release(task) {
    if (!task.sessionId) return;
    const body = JSON.stringify({ chartId: task.scope.chartId, cacheId: task.scope.cacheId, tabId: task.tabId, sessionId: task.sessionId });
    task.sessionId = null;
    void fetcher("/api/reactions/release", { method: "POST", headers: { "Content-Type": "application/json" }, body,
      signal: AbortSignal.timeout(3000) }).catch(() => {});
  }

  function sameTarget(scope, metadata) {
    return metadata && metadata.cacheId === scope.cacheId && metadata.timeframe === scope.timeframe &&
      metadata.chartTimeframe === scope.chartTimeframe && metadata.direction === scope.direction;
  }

  function activeRules(preferences = readPreferences()) {
    return (preferences["alert-rules"] || []).map(normalizeAlertRule).filter(rule => rule?.enabled && rule.scope);
  }

  function activationBoundary(rule, raw) {
    // Older saved definitions have no activation timestamp. Begin monitoring them now.
    return Number.isSafeInteger(rule.activatedAt) ? Math.floor(rule.activatedAt / 1000)
      : Math.max(raw?.to ?? 0, Math.floor(Date.now() / 1000));
  }

  function syncTaskRules(task, rules, raw) {
    const { chartId, cacheId, timeframe, chartTimeframe, direction } = task.scope;
    const next = rules.filter(rule => rule.scope.cacheId === cacheId && rule.scope.chartId === chartId &&
      rule.scope.timeframe === timeframe && rule.scope.chartTimeframe === chartTimeframe && rule.scope.direction === direction);
    const previous = new Map(task.rules.map(rule => [rule.id, rule]));
    let changed = false;
    for (const rule of next) {
      if (JSON.stringify(rule) !== JSON.stringify(previous.get(rule.id))) {
        task.monitor.resetRule(rule.id, activationBoundary(rule, raw));
        changed = true;
      }
      previous.delete(rule.id);
    }
    for (const id of previous.keys()) task.monitor.resetRule(id);
    task.rules = next;
    task.needsObservation ||= changed;
  }

  function publishObservation(task, raw, payload, proof, fingerprint, calculationId) {
    const current = getChart(task.scope.chartId);
    const rawSha = raw.metadata.dataSha256;
    // Preferences may change while a background calculation is in flight.
    syncTaskRules(task, activeRules(), current);
    if (!current || (current.metadata.dataSha256 !== rawSha && !isAppend(current, rawSha))) {
      task.monitor.baseline(current?.to);
      task.hasBaseline = Boolean(current);
      task.proof = null;
      release(task);
      return;
    }
    if (task.fingerprint && task.fingerprint !== fingerprint) task.monitor.baseline(raw.to);
    task.fingerprint = fingerprint;
    task.proof = proof;
    task.calculationId = calculationId;
    task.rawSha = rawSha;
    task.lastContact = Date.now();
    for (const match of task.monitor.advance(task.rules, payload, raw.to)) record(task, match, raw);
    task.needsObservation = false;
    flushHistory();
    task.status = "Monitoring";
  }

  async function calculate(task, raw, signal) {
    if (task.busy || task.abort.signal.aborted) return;
    task.busy = true;
    const activeSignal = AbortSignal.any([signal, task.abort.signal]);
    const { chartId, cacheId, timeframe, chartTimeframe, direction } = task.scope;
    try {
      const metadata = getCache(task.scope, raw);
      if (!sameTarget(task.scope, metadata)) {
        task.status = "Cache unavailable";
        release(task);
        task.proof = null;
        task.monitor.baseline(raw.to);
        return;
      }
      const rawSha = raw.metadata.dataSha256;
      if (!task.hasBaseline) {
        task.monitor.baseline(raw.to);
        for (const rule of task.rules) task.monitor.resetRule(rule.id, activationBoundary(rule, raw));
        task.hasBaseline = true;
      }
      if (task.rawSha && rawSha !== task.rawSha && !isAppend(raw, task.rawSha)) {
        task.monitor.baseline(raw.to);
        task.rawSha = null;
      }
      const query = new URLSearchParams({ chartId, cacheId, chartTimeframe, id: raw.id, tabId: task.tabId });
      if (!task.proof || task.calculationId !== metadata.calculationId || task.needsObservation) {
        release(task);
        const response = await fetcher(`/api/reactions/cached?${query}`, { signal: activeSignal });
        if (!response.ok) throw new Error("Could not restore project cache.");
        const stored = await response.json();
        if (!sameTarget(task.scope, stored.snapshot?.calculation) || stored.proof?.chartId !== chartId || stored.proof?.cacheId !== cacheId)
          throw new Error("The project cache identity changed.");
        activeSignal.throwIfAborted();
        const revision = sourceRevision();
        if (stored.proof.rawSha256 === rawSha && stored.proof.to === Math.floor(raw.to / chartTimeframe) * chartTimeframe &&
            stored.sourceFingerprint === revision.sourceFingerprint && stored.proof.workerFingerprint === revision.workerFingerprint &&
            stored.payload?.timeframe === timeframe && stored.payload.directions) {
          // A Chart tab may have already published the same closed RAW revision.
          // Observe it directly and keep the selected cache's single publication.
          publishObservation(task, raw, stored.payload, stored.proof, stored.sourceFingerprint, stored.snapshot.calculation.calculationId);
          return;
        }
        task.proof = stored.proof;
        task.fingerprint ??= stored.sourceFingerprint;
        task.calculationId = stored.snapshot.calculation.calculationId;
        task.lastContact = 0;
      }
      const currentProof = task.rawSha === rawSha && task.proof.rawSha256 === rawSha && task.proof.to === Math.floor(raw.to / chartTimeframe) * chartTimeframe;
      const keepAlive = task.sessionId && currentProof;
      if (currentProof && Date.now() - task.lastContact < 600_000) {
        task.status = "Monitoring";
        return;
      }
      task.status = "Calculating";
      const response = await fetcher("/api/reactions/continue", {
        method: "POST", headers: { "Content-Type": "application/json", "X-QG-Realtime-Sync": "1" },
        body: JSON.stringify({ id: raw.id, chartId, tabId: task.tabId, sessionId: task.sessionId,
          proof: task.proof, rawSha256: rawSha, ...(keepAlive && { keepAlive: true }) }),
        signal: activeSignal,
      });
      if (response.status === 204) {
        task.lastContact = Date.now();
        task.status = "Monitoring";
        return;
      }
      const payload = await response.json();
      activeSignal.throwIfAborted();
      if (!response.ok || response.headers.get("X-QG-Realtime-Sync") === "1") {
        throw new Error(payload.error || "Live calculation deferred.");
      }
      const proof = JSON.parse(response.headers.get("X-QG-Live-Proof") || "null");
      const fingerprint = response.headers.get("X-QG-Source-Fingerprint");
      if (!proof || !fingerprint || proof.chartId !== chartId || proof.cacheId !== cacheId || proof.tabId !== task.tabId ||
          proof.request?.timeframe !== timeframe || proof.request?.chartTimeframe !== chartTimeframe || proof.request?.direction !== direction ||
          payload.timeframe !== timeframe || !payload.directions) throw new Error("Invalid live calculation response.");
      task.sessionId = response.headers.get("X-QG-Live-Session") || task.sessionId;
      publishObservation(task, raw, payload, proof, fingerprint, response.headers.get("X-QG-Calculation-Id"));
    } catch (error) {
      if (!activeSignal.aborted) {
        task.status = "Retrying";
        if (task.proof) release(task);
        task.proof = null;
        warn("ADVANCED_ALERT_CALCULATION_DEFERRED", error, { chartId, cacheId });
      }
    } finally { task.busy = false; }
  }

  async function updateChart(chart, request) {
    const { chartId, signal, indicatorSignal, indicatorOnly, verifyAll, catchUp, catchUpThrough, verificationBoundary, verificationWindow } = request;
    let raw = getChart(chartId);
    if (!raw) return { status: "Chart unavailable" };
    let result, retryVerification = false, pausedForApply = false;
    if (!indicatorOnly) {
      const previousTail = raw.to;
      if (verifyAll && !catchUp) verificationWindow.through ??= raw.to;
      try {
        const response = await requestRealtimeUpdate({ id: raw.id, chartId, lastCandleTime: raw.to, baseSha256: raw.metadata.dataSha256,
          ...(verifyAll ? { verifyAll: true, catchUp, catchUpThrough, verificationBoundary,
            ...(!catchUp && { verificationThrough: verificationWindow.through }) } : { phase: "latest" }) }, { signal, fetcher });
        result = response.result;
        if (response.status !== 200) {
          retryVerification = Boolean(verifyAll);
          pausedForApply = result.code === "RAW_APPLY_PAUSED";
        } else if (!verifyAll && result.supportsRecentVerification && result.file?.to > previousTail) {
          chart.previousTail ??= previousTail;
        }
        raw = getChart(chartId) || raw;
        if (!verifyAll && chart.previousTail != null && !pausedForApply && !signal.aborted) {
          const recent = await requestRealtimeUpdate({ id: raw.id, chartId, lastCandleTime: raw.to, baseSha256: raw.metadata.dataSha256,
            phase: "recent", previousTail: chart.previousTail }, { signal, fetcher });
          if (recent.status === 200 && recent.result.verification?.status !== "unavailable") chart.previousTail = null;
          raw = getChart(chartId) || raw;
        }
      } catch (error) {
        if (signal.aborted) return;
        retryVerification = Boolean(verifyAll);
        warn("ADVANCED_ALERT_RAW_CHECK_DEFERRED", error, { chartId });
        raw = getChart(chartId) || raw;
      }
    }
    const indicatorUpdate = indicatorSignal && !pausedForApply ? Promise.all(
      [...tasks.values()].filter(task => task.scope.chartId === chartId).map(task => calculate(task, raw, indicatorSignal))
    ) : undefined;
    return { status: result?.error || "Background monitoring", verification: result?.verification, retryVerification, pausedForApply, indicatorUpdate };
  }

  function reconcile() {
    if (closed) return;
    flushHistory();
    let preferences;
    try { preferences = readPreferences(); } catch (error) { warn("ADVANCED_ALERT_SETTINGS_READ_FAILED", error); return; }
    const active = activeRules(preferences);
    const grouped = new Map();
    for (const rule of active) {
      const list = grouped.get(rule.scope.cacheId) || [];
      list.push(rule);
      grouped.set(rule.scope.cacheId, list);
    }
    for (const [cacheId, task] of tasks) {
      if (!grouped.has(cacheId) || JSON.stringify(task.scope) !== JSON.stringify(grouped.get(cacheId)[0].scope)) {
        task.abort.abort();
        release(task);
        tasks.delete(cacheId);
      }
    }
    for (const [cacheId, rules] of grouped) {
      const scope = rules[0].scope;
      const raw = getChart(scope.chartId);
      let task = tasks.get(cacheId);
      const newTask = !task;
      if (newTask) {
        task = { scope, tabId: "alert-" + randomUUID(), rules: [], abort: new AbortController(), monitor: createAlertMonitor(), hasBaseline: Boolean(raw),
          rawSha: raw?.metadata.dataSha256, status: raw ? "Starting…" : "Chart unavailable" };
        task.monitor.baseline(raw?.to);
        tasks.set(cacheId, task);
      }
      syncTaskRules(task, rules, raw);
      if (!raw) task.status = "Chart unavailable";
      else if (task.needsObservation && charts.has(scope.chartId)) void calculate(task, raw, task.abort.signal);
    }
    const activeCharts = new Set([...tasks.values()].map(task => task.scope.chartId));
    for (const [id, chart] of charts) if (!activeCharts.has(id) || !getChart(id)) {
      chart.scheduler.stop();
      charts.delete(id);
    }
    for (const chartId of activeCharts) {
      const raw = getChart(chartId);
      if (!raw) continue;
      const { intervalMs } = preferences[`realtime:${chartId}`] || preferences["realtime-default"] || {};
      if (!charts.has(chartId)) {
        const chart = {};
        chart.scheduler = createRealtimeChartScheduler({
          runUpdate: request => updateChart(chart, request),
          getMarketSession: time => marketSession(raw, time),
          render: view => {
            if (view.standby) for (const task of tasks.values()) if (task.scope.chartId === chartId && task.status === "Monitoring") task.status = "Market closed";
          },
        });
        charts.set(chartId, chart);
        chart.scheduler.contextChanged(chartId, rawSeconds(raw), raw.metadata.candleVerification,
          { enabled: true, indicatorCalculation: true, intervalMs }, true);
      } else if (intervalMs) charts.get(chartId).scheduler.setInterval(intervalMs);
    }
  }

  return {
    start() {
      if (timer || closed) return;
      const refresh = () => {
        try { reconcile(); } catch (error) { warn("ADVANCED_ALERT_BACKGROUND_REFRESH_FAILED", error); }
      };
      refresh();
      timer = setInterval(refresh, 2000);
      timer.unref();
    },
    stop() {
      closed = true;
      clearInterval(timer);
      for (const chart of charts.values()) chart.scheduler.stop();
      for (const task of tasks.values()) { task.abort.abort(); release(task); }
      flushHistory();
      charts.clear();
      tasks.clear();
    },
    state(after) {
      const cursor = Number.isSafeInteger(after) && after >= 0 && after <= entries.length ? after : 0;
      return { cursor: entries.length, statuses: Object.fromEntries([...tasks].map(([id, task]) => [id, task.status])), events: entries.slice(cursor) };
    },
  };
}
