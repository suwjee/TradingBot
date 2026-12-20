import { icon } from "../ui/icons.js";
import { positionAnchoredPopover, setAnchoredPopoverOpen } from "../ui/popover.js";
import { marketSession } from "./market-sessions.js";

const INTERVALS = new Map([
  [1_000, "1s"],
  [5_000, "5s"],
  [30_000, "30s"],
  [60_000, "1m"],
  [120_000, "2m"],
  [180_000, "3m"],
  [300_000, "5m"],
  [600_000, "10m"],
  [900_000, "15m"],
]);
const DEFAULT_INTERVAL_MS = 60_000;
const FULL_VERIFICATION_INTERVAL_MS = 600_000;
const FULL_VERIFICATION_RETRY_MS = 10_000;
const FULL_VERIFICATION_RETRIES = 3;
const POLL_OFFSET_MS = 2_000;
const MARKET_POLL_MARGIN_MS = 300_000;
const MARKET_VERIFY_MARGIN_MS = 310_000;

export function connectBackgroundClock(window, onWake, wakeAt) {
  function connectDirectly() {
    const source = new window.EventSource(wakeAt === null ? "/api/candle-files/clock"
      : `/api/candle-files/clock?wakeAt=${wakeAt}`);
    source.onopen = source.onmessage = () => onWake(true);
    source.onerror = () => onWake(false);
    return () => source.close();
  }
  if (typeof window.SharedWorker !== "function") return connectDirectly();
  let worker;
  try {
    worker = new SharedWorker(new URL("./realtime-clock.shared.js", import.meta.url), { type: "module", name: "tradingbot-realtime-clock" });
  } catch {
    return connectDirectly();
  }
  let closeFallback;
  function unsubscribe() {
    worker.port.postMessage(false);
    worker.port.onmessage = null;
    worker.port.close();
    worker.onerror = null;
  }
  worker.port.onmessage = ({ data }) => onWake(data);
  worker.onerror = event => {
    event.preventDefault();
    unsubscribe();
    closeFallback = connectDirectly();
  };
  worker.port.postMessage(wakeAt);
  return () => {
    if (closeFallback) closeFallback();
    else unsubscribe();
  };
}

function formatInterval(ms) {
  if (ms % 86_400_000 === 0) return `${ms / 86_400_000}d`;
  if (ms % 3_600_000 === 0) return `${ms / 3_600_000}h`;
  if (ms % 60_000 === 0) return `${ms / 60_000}m`;
  return `${ms / 1_000}s`;
}

function pollingIntervals(minimumMs) {
  const values = [...INTERVALS.keys()];
  if (minimumMs && !INTERVALS.has(minimumMs)) values.push(minimumMs);
  return values.sort((a, b) => a - b).map(ms => ({
    ms, label: INTERVALS.get(ms) ?? formatInterval(ms), disabled: ms < minimumMs,
  }));
}

function candleCoverage(verification) {
  const { verifiedCount, totalCount } = verification ?? {};
  if (!Number.isSafeInteger(verifiedCount) || !Number.isSafeInteger(totalCount) || totalCount <= 0) return null;
  if (verifiedCount >= totalCount) return 100;
  return Math.max(0, Math.min(99, Math.round(verifiedCount / totalCount * 100)));
}

export function createRealtimeChartScheduler({ runUpdate, render, onVerificationComplete, connectBackgroundClock,
  getMarketSession, now = Date.now }) {
  let chartId = null;
  let enabled = false;
  let minimumIntervalMs = 0;
  let intervals = pollingIntervals(minimumIntervalMs);
  let intervalMs = DEFAULT_INTERVAL_MS;
  let indicatorCalculation = false;
  let indicatorError = "";
  let liveCalculationError = "";
  let realtimeError = "";
  let status = "";
  let indicatorStatus = "";
  let indicatorUpdate = null;
  let indicatorOperation = null;
  let indicatorProgress = null;
  let scope = new AbortController();
  let pollingScope = new AbortController();
  let indicatorAbort = null;
  let failed = false;
  let verification = null;
  let verificationSession;
  let fullChecks;
  let progress = null;
  let verifyAllProgress = null;
  let verifyAllOutcome = "idle";
  let active = null;
  let activeVerification = null;
  let queued = null;
  let indicatorActivationPending = false;
  let verifyAllQueued = false;
  let catchUpPending = false;
  let verificationRetry = null;
  let nextDue = null;
  let nextFullVerification = null;
  let timer;
  let hidden = false;
  let backgroundClock = null;
  let market;
  let marketReadAt = -Infinity;
  let marketRefreshAt = Infinity;
  let marketWakeAt = Infinity;
  let marketVerifyAt = null;
  let lastMarketVerification = -Infinity;
  let standby = false;

  const polling = () => enabled && !standby;

  function closeBackgroundClock() {
    const clock = backgroundClock;
    backgroundClock = null;
    clock?.close();
  }

  function syncBackgroundClock(wakeAt) {
    if (!enabled || !hidden || wakeAt === Infinity) {
      closeBackgroundClock();
      return;
    }
    if (backgroundClock?.wakeAt === wakeAt || !connectBackgroundClock) return;
    closeBackgroundClock();
    const clock = { driving: false, wakeAt };
    backgroundClock = clock;
    clock.close = connectBackgroundClock(active => {
      if (backgroundClock !== clock) return;
      clock.driving = active;
      wake();
    }, wakeAt);
  }

  function setHidden(nextHidden) {
    hidden = nextHidden;
    wake();
  }

  function nextBoundary(time) {
    const offset = new Date(time).getTimezoneOffset() * 60_000;
    return (Math.floor((time - offset - POLL_OFFSET_MS) / intervalMs) + 1) * intervalMs + offset + POLL_OFFSET_MS;
  }

  function notify() {
    const time = now();
    const currentCheck = active?.chartSignal === scope.signal ? active : null;
    const currentVerification = activeVerification?.chartSignal === scope.signal ? activeVerification : null;
    const verificationDue = Math.min(
      verificationRetry?.due ?? nextFullVerification ?? Infinity, marketVerifyAt ?? Infinity,
    );
    const verifyAllRemainingMs = Number.isFinite(verificationDue) ? Math.max(0, verificationDue - time) : null;
    const verifyAllWaiting = verifyAllQueued || catchUpPending || (Boolean(active) && verifyAllRemainingMs === 0);
    const verifyAllState = currentVerification ? "running" : verificationRetry ? "retrying"
      : verifyAllWaiting ? "queued" : verifyAllOutcome;
    render({
      hasChart: Boolean(chartId), enabled, standby, intervalMs, intervals, minimumIntervalMs,
      indicatorCalculation, indicatorError, indicatorProgress, liveCalculationError, realtimeError,
      status: failed ? status : [status, indicatorStatus].filter(Boolean).join(" "), failed,
      verification, verificationPercent: candleCoverage(verification),
      successfulFullChecks: verificationSession && fullChecks?.session === verificationSession ? fullChecks.count : 0,
      progress,
      busy: polling() && Boolean(currentCheck && !currentCheck.verifyAll && !currentCheck.indicatorOnly),
      verifyingAll: verifyAllWaiting || Boolean(currentVerification || verificationRetry),
      nextPollAt: nextDue,
      remainingMs: nextDue === null ? null : Math.max(0, nextDue - time),
      verifyAllAt: Number.isFinite(verificationDue) ? verificationDue : null,
      verifyAllRemainingMs, verifyAllState,
      verifyAllProgress: verifyAllState === "queued" ? null : verifyAllProgress,
    });
  }

  function refreshMarket(time) {
    if (!enabled) return;
    if (!market || time < marketReadAt || time >= marketRefreshAt) {
      market = getMarketSession?.(time) ?? {};
      marketRefreshAt = Math.min(market.nextAt ?? Infinity, market.validUntil ?? Infinity);
    }
    marketReadAt = time;
    const closed = market.state === "closed";
    const stopAt = closed ? (market.closedAt ?? -Infinity) + MARKET_POLL_MARGIN_MS : Infinity;
    const resumeAt = closed ? (market.nextAt ?? Infinity) - MARKET_POLL_MARGIN_MS : Infinity;
    const nextStandby = closed && time >= stopAt && time < resumeAt;
    if (nextStandby !== standby) {
      standby = nextStandby;
      if (standby) {
        pollingScope.abort();
        pollingScope = new AbortController();
        indicatorAbort?.abort();
        indicatorAbort = null;
        indicatorUpdate = null;
        indicatorStatus = "";
        resetIndicatorProgress();
        queued = null;
        if (verificationRetry && !verificationRetry.manual && !verificationRetry.catchUp
            && verificationRetry.boundary == null) verificationRetry = null;
        nextDue = nextFullVerification = null;
      } else {
        nextDue = time;
        nextFullVerification = time + FULL_VERIFICATION_INTERVAL_MS;
      }
    }
    const missedBoundary = marketVerifyAt !== null && marketVerifyAt > lastMarketVerification && marketVerifyAt <= time
      ? marketVerifyAt : null;
    const boundaries = closed ? [
      (market.closedAt ?? -Infinity) + MARKET_VERIFY_MARGIN_MS,
      (market.nextAt ?? Infinity) - MARKET_VERIFY_MARGIN_MS,
    ].filter(at => Number.isFinite(at) && at >= stopAt && at < resumeAt && at > lastMarketVerification) : [];
    marketVerifyAt = boundaries.findLast(at => at <= time) ?? boundaries[0] ?? missedBoundary;
    marketWakeAt = Math.min(marketRefreshAt, stopAt > time ? stopAt : Infinity, resumeAt > time ? resumeAt : Infinity);
  }

  function verificationDue(time) {
    return verifyAllQueued || catchUpPending || (marketVerifyAt !== null && marketVerifyAt <= time)
      || (verificationRetry ? verificationRetry.due <= time
        : polling() && nextFullVerification !== null && nextFullVerification <= time);
  }

  function wake() {
    clearTimeout(timer);
    const time = now();
    refreshMarket(time);
    // Re-align after a backward clock jump.
    if (polling() && nextDue - time > intervalMs) nextDue = nextBoundary(time);
    if (polling() && nextFullVerification - time > FULL_VERIFICATION_INTERVAL_MS)
      nextFullVerification = time + FULL_VERIFICATION_INTERVAL_MS;
    if (!active && !activeVerification && verificationDue(time)) {
      void check("verify");
      return;
    }
    if (!active && indicatorActivationPending && enabled && indicatorCalculation) {
      void check("activate-indicator");
      return;
    }
    if (!active && polling() && (queued || (nextDue !== null && nextDue <= time))) {
      void check(queued ?? "poll");
      return;
    }
    notify();
    const nextPoll = active ? Infinity : nextDue ?? Infinity;
    const nextVerify = active || activeVerification ? Infinity
      : Math.min(marketVerifyAt ?? Infinity, verificationRetry?.due ?? nextFullVerification ?? Infinity);
    const next = Math.min(marketWakeAt, polling() ? time + 1_000 : Infinity, nextPoll, nextVerify);
    syncBackgroundClock(standby ? next : null);
    if (Number.isFinite(next) && !backgroundClock?.driving) timer = setTimeout(wake, Math.max(0, next - time));
  }

  function scheduleNext() {
    nextDue = nextBoundary(now());
    wake();
  }

  function watchIndicatorUpdate(update, signal) {
    if (!update) {
      if (!indicatorUpdate) indicatorStatus = "";
      return;
    }
    indicatorUpdate = update;
    indicatorStatus = "Updating indicator…";
    function finish(nextStatus, error = "") {
      if (signal.aborted || indicatorUpdate !== update) return;
      indicatorUpdate = null;
      indicatorStatus = nextStatus;
      liveCalculationError = error;
      notify();
    }
    void update.then(result => finish(result?.status || "", result?.indicatorError),
      error => finish("Indicator update deferred. Retrying at the next check.", error?.message || "Indicator calculation failed."));
  }

  function resetIndicatorProgress() {
    indicatorOperation = null;
    indicatorProgress = null;
  }

  async function check(kind) {
    const time = now();
    refreshMarket(time);
    const verifyAll = kind === "verify";
    const indicatorActivation = kind === "activate-indicator";
    if (!chartId || (indicatorActivation ? !enabled || !indicatorCalculation : !verifyAll && !polling())) return;
    if (verifyAll && (active || activeVerification || !verificationDue(time))) return;
    if (!verifyAll && active) {
      if (kind === "poll" || (kind === "indicator" && !queued)) queued = kind;
      status = "Waiting for the previous check to finish…";
      notify();
      return;
    }
    clearTimeout(timer);
    if (indicatorActivation) indicatorActivationPending = false;
    else if (!verifyAll) queued = null;
    const retry = verifyAll && verificationRetry?.due <= time ? verificationRetry : null;
    const manualVerification = verifyAllQueued || Boolean(retry?.manual);
    const catchUp = catchUpPending || Boolean(retry?.catchUp);
    const boundary = marketVerifyAt !== null && marketVerifyAt <= time ? marketVerifyAt : retry?.boundary;
    const verificationWindow = retry?.window ?? {};
    if (!verifyAll && kind === "poll") nextDue = null;
    if (verifyAll) {
      verifyAllQueued = catchUpPending = false;
      verificationRetry = null;
      if (boundary != null) {
        lastMarketVerification = Math.max(lastMarketVerification, boundary);
        marketVerifyAt = null;
      }
      if (polling() && !retry) nextFullVerification = time + FULL_VERIFICATION_INTERVAL_MS;
    }
    const chartSignal = scope.signal;
    // Explicit continuation only reads already committed candles. It can start
    // in Standby while market acquisition stays on its own schedule.
    const allowStandby = indicatorActivation || (verifyAll && (manualVerification || catchUp || boundary != null));
    const signal = allowStandby ? chartSignal : AbortSignal.any([chartSignal, pollingScope.signal]);
    const indicatorSignal = getIndicatorSignal(indicatorActivation);
    const indicatorOnly = indicatorActivation || kind === "indicator";
    const checkRun = { verifyAll, indicatorOnly, chartSignal };
    const stillActive = () => (verifyAll ? activeVerification : active) === checkRun;
    const setCheckProgress = value => {
      if (verifyAll) verifyAllProgress = value;
      else if (!indicatorOnly) progress = value;
    };
    const reportProgress = value => {
      const previous = verifyAll ? verifyAllProgress : progress;
      if (!stillActive() || signal.aborted || !Number.isInteger(value) || value <= previous || value > 99) return;
      setCheckProgress(value);
      notify();
    };
    const reportVerification = value => {
      if (!stillActive() || signal.aborted || !value) return;
      verification = value;
      rememberFullChecks(value);
      notify();
    };
    function reportIndicatorProgress({ operationId, percent, stage, outcome = "running" }) {
      if (!operationId || signal.aborted || !indicatorSignal || indicatorSignal.aborted) return;
      if (outcome === "started") {
        indicatorOperation = { checkRun, operationId };
        indicatorProgress = null;
      } else if (indicatorOperation?.checkRun !== checkRun || indicatorOperation.operationId !== operationId) {
        return;
      }
      if (outcome === "started" || outcome === "running") {
        const lastPercent = indicatorProgress?.percent ?? 0;
        const nextPercent = Number.isFinite(percent) ? Math.max(lastPercent, Math.min(99, Math.round(percent))) : lastPercent;
        indicatorProgress = { percent: nextPercent, stage: stage || indicatorProgress?.stage || "" };
      } else {
        resetIndicatorProgress();
        if (outcome === "applied") indicatorProgress = { percent: 100, stage: stage || "Complete" };
        if (outcome === "deferred") indicatorProgress = { percent: null, stage: stage || "Deferred" };
      }
      notify();
    }
    const request = { chartId, signal, indicatorCalculation: Boolean(indicatorSignal), indicatorSignal, pollIntervalMs: intervalMs,
      pollDeadline: kind === "poll" && !verifyAll ? nextBoundary(time) : undefined, reportIndicatorProgress,
      ...(verifyAll ? { verifyAll: true, manualVerification, verificationWindow,
        finalVerificationAttempt: retry?.count === FULL_VERIFICATION_RETRIES } : {}),
      ...(catchUp ? { catchUp: true, catchUpThrough: market?.state === "closed" ? market.closedAt : undefined } : {}),
      ...(boundary != null ? { verificationBoundary: boundary } : {}),
      ...(indicatorOnly ? { indicatorOnly: true, indicatorActivation } : { reportProgress, reportVerification }) };
    if (verifyAll) activeVerification = checkRun;
    else active = checkRun;
    setCheckProgress(0);
    if (verifyAll) verifyAllOutcome = "idle";
    if (!indicatorUpdate) indicatorStatus = "";
    status = verifyAll ? "Verifying all candles…" : indicatorOnly ? "Updating indicator…" : "Checking for new candles…";
    failed = false;
    notify();
    function queueVerificationRetry(count) {
      verificationRetry = { count, due: now() + FULL_VERIFICATION_RETRY_MS, manual: manualVerification, catchUp, boundary, window: verificationWindow };
    }
    function scheduleVerificationRetry() {
      const retries = retry?.count ?? 0;
      if (retries < FULL_VERIFICATION_RETRIES) {
        queueVerificationRetry(retries + 1);
      } else if (polling()) {
        nextFullVerification = now() + FULL_VERIFICATION_INTERVAL_MS;
      }
    }
    try {
      const update = runUpdate(request);
      wake();
      const result = await update;
      if (!signal.aborted && verifyAll && result?.pausedForApply) {
        queueVerificationRetry(retry?.count ?? 0);
      } else if (!signal.aborted && verifyAll && result?.retryVerification) {
        verifyAllOutcome = "failed";
        scheduleVerificationRetry();
      }
      if (!signal.aborted && !indicatorOnly) {
        realtimeError = result?.verification?.status === "unavailable" ? "Market data verification is unavailable." : "";
      }
      if (!signal.aborted && result?.verification) {
        verification = result.verification;
        rememberFullChecks(verification);
        if (!indicatorOnly) {
          const offline = verification.status === "unavailable";
          setCheckProgress(offline ? null : 100);
          if (offline && (verifyAll || (polling() && verifyAllOutcome === "idle" && !verificationRetry && !activeVerification))) {
            verifyAllOutcome = "offline";
            scheduleVerificationRetry();
          }
          if (manualVerification && verification.status !== "unavailable") onVerificationComplete?.(verification);
        }
      } else if (!signal.aborted) setCheckProgress(null);
      if (!signal.aborted && (!indicatorOnly || !indicatorSignal?.aborted)) {
        status = (typeof result === "string" ? result : result?.status)
          || (result?.verification || indicatorOnly ? "" : "Checked for new candles.");
        watchIndicatorUpdate(result?.indicatorUpdate, signal);
        if (indicatorSignal && !indicatorSignal.aborted) {
          indicatorError = result?.indicatorError || "";
          indicatorCalculation = !indicatorError;
          if (indicatorError) {
            indicatorAbort.abort();
            indicatorAbort = null;
            resetIndicatorProgress();
          }
        }
      }
    } catch (error) {
      if (!signal.aborted) {
        setCheckProgress(null);
        if (verifyAll) {
          verifyAllOutcome = "failed";
          scheduleVerificationRetry();
        }
      }
      if (!signal.aborted && (!indicatorOnly || !indicatorSignal?.aborted)) {
        status = error?.message || "Could not check for new candles.";
        if (indicatorOnly) liveCalculationError = status;
        else realtimeError = status;
        failed = true;
      }
    } finally {
      if (verifyAll) activeVerification = null;
      else active = null;
      if (polling()) {
        if (verifyAll && now() >= nextFullVerification) nextFullVerification = now() + FULL_VERIFICATION_INTERVAL_MS;
        if (!verifyAll && (nextDue === null || nextDue < now())) nextDue = nextBoundary(now());
      }
      wake();
    }
  }

  function enable() {
    if (enabled || !chartId) return;
    enabled = true;
    catchUpPending = true;
    nextDue = nextBoundary(now());
    nextFullVerification = now() + FULL_VERIFICATION_INTERVAL_MS;
    wake();
  }

  function stop() {
    enabled = false;
    closeBackgroundClock();
    queued = null;
    indicatorActivationPending = false;
    verifyAllQueued = catchUpPending = false;
    verificationRetry = null;
    nextDue = null;
    nextFullVerification = null;
    standby = false;
    market = null;
    marketWakeAt = marketRefreshAt = Infinity;
    marketVerifyAt = null;
    clearTimeout(timer);
    scope.abort();
    scope = new AbortController();
    pollingScope.abort();
    pollingScope = new AbortController();
    indicatorAbort?.abort();
    indicatorAbort = null;
    indicatorUpdate = null;
    indicatorStatus = "";
    resetIndicatorProgress();
    status = "";
    failed = false;
    indicatorError = "";
    liveCalculationError = "";
    realtimeError = "";
    progress = null;
    verifyAllProgress = null;
    verifyAllOutcome = "idle";
    notify();
  }

  function contextChanged(nextChartId, sourceTimeframeSeconds, savedVerification = null, preferences = null, resumeIndicator = false) {
    if (nextChartId !== chartId) lastMarketVerification = -Infinity;
    chartId = nextChartId;
    const sourceIntervalMs = sourceTimeframeSeconds * 1_000;
    minimumIntervalMs = chartId && Number.isSafeInteger(sourceIntervalMs) && sourceIntervalMs > 0 ? sourceIntervalMs : 0;
    intervals = pollingIntervals(minimumIntervalMs);
    const savedInterval = preferences?.intervalMs;
    intervalMs = intervals.some(({ ms, disabled }) => ms === savedInterval && !disabled)
      ? savedInterval : Math.max(DEFAULT_INTERVAL_MS, minimumIntervalMs);
    indicatorCalculation = Boolean(preferences?.indicatorCalculation);
    verification = savedVerification;
    fullChecks = undefined;
    rememberFullChecks(savedVerification);
    stop();
    indicatorActivationPending = resumeIndicator && indicatorCalculation;
    if (preferences?.enabled !== false) enable();
  }

  function verifyAll() {
    if (!chartId || activeVerification || verifyAllQueued || verificationRetry) return;
    verifyAllQueued = true;
    void check("verify");
  }

  function setInterval(nextInterval) {
    if (intervalMs === nextInterval) return;
    if (!intervals.some(({ ms, disabled }) => ms === nextInterval && !disabled)) {
      notify();
      return;
    }
    intervalMs = nextInterval;
    if (polling() && !active) scheduleNext();
    else notify();
  }

  function setIndicatorCalculation(nextValue) {
    if (!enabled) return;
    const wasEnabled = indicatorCalculation;
    indicatorError = "";
    liveCalculationError = "";
    indicatorCalculation = nextValue;
    if (!indicatorCalculation) {
      indicatorActivationPending = false;
      resetIndicatorProgress();
    }
    if (!indicatorCalculation && indicatorAbort) {
      indicatorAbort.abort();
      indicatorAbort = null;
      if (indicatorUpdate || (active && wasEnabled)) indicatorStatus = "Indicator check canceled.";
      if (active?.indicatorOnly) status = "";
      indicatorUpdate = null;
    }
    if (indicatorCalculation && !wasEnabled) {
      indicatorActivationPending = true;
      wake();
      return;
    }
    notify();
  }

  function getIndicatorSignal(allowStandby = false) {
    return enabled && (allowStandby || !standby) && indicatorCalculation
      ? (indicatorAbort ||= new AbortController()).signal : undefined;
  }

  function requestIndicatorUpdate({ repair = false } = {}) {
    if (polling() && (indicatorCalculation || repair)) void check("indicator");
  }

  function requestCandleUpdate() {
    if (polling()) void check("poll");
  }

  function useStoredVerification(nextChartId, value) {
    if (nextChartId !== chartId || !value) return;
    verification = value;
    rememberFullChecks(value);
    notify();
  }

  function rememberFullChecks(value) {
    const session = value?.launcherSession;
    const count = value?.successfulFullChecks;
    if (!session || !Number.isSafeInteger(count) || count < 0 ||
      (verificationSession && session !== verificationSession)) return;
    if (fullChecks?.session !== session || count > fullChecks.count) fullChecks = { session, count };
  }

  function setVerificationSession(session) {
    if (!session || session === verificationSession) return;
    verificationSession = session;
    if (fullChecks?.session !== session) fullChecks = undefined;
    rememberFullChecks(verification);
    notify();
  }

  return { enable, stop, contextChanged, setInterval, setIndicatorCalculation, verifyAll, wake, setHidden, getIndicatorSignal,
    requestCandleUpdate, requestIndicatorUpdate, useStoredVerification, setVerificationSession };
}

function updateText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

function formatCountdown(ms) {
  const seconds = Math.ceil(ms / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

export function formatVerificationCountdown(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const days = Math.floor(total / 86_400);
  const hours = Math.floor(total / 3600) % 24;
  const minutes = Math.floor(total / 60) % 60;
  const seconds = total % 60;
  return [
    days && `${days}d`,
    (days || hours) && `${hours}h`,
    (days || hours || minutes) && `${minutes}m`,
    `${seconds}s`,
  ].filter(Boolean).join(" ");
}

export async function readRealtimeUpdate(response, reportProgress) {
  if (!response.headers?.get("Content-Type")?.startsWith("application/x-ndjson")) {
    return { status: response.status, result: await response.json() };
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      pending += decoder.decode(value, { stream: !done });
      let end;
      while ((end = pending.indexOf("\n")) >= 0) {
        const event = JSON.parse(pending.slice(0, end));
        pending = pending.slice(end + 1);
        if (Number.isInteger(event.status)) return event;
        reportProgress?.(event.progress);
      }
      if (done) throw new TypeError("The candle check ended without a result.");
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export function waitForRealtimeRetry(delay, signal) {
  return new Promise(resolve => {
    const resume = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", resume);
      resolve();
    };
    const timer = setTimeout(resume, delay);
    signal.addEventListener("abort", resume, { once: true });
    if (signal.aborted) resume();
  });
}

export async function requestRealtimeUpdate(payload, { signal, reportProgress, fetcher = globalThis.fetch }) {
  const options = {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" },
    body: JSON.stringify(payload),
    signal,
  };
  for (let attempt = 1; ; attempt++) {
    signal.throwIfAborted();
    let transport = "request";
    try {
      const response = await fetcher("/api/candle-files/realtime", options);
      transport = "response";
      return await readRealtimeUpdate(response, reportProgress);
    } catch (error) {
      if (!(error instanceof TypeError) || signal.aborted) throw error;
      if (attempt === 2 || payload.verifyAll) throw Object.assign(error, { transport, attempts: attempt });
      // Repeat the same RAW identity so the server can reconcile a check that
      // committed before its response disconnected.
      await waitForRealtimeRetry(400, signal);
    }
  }
}

export function mountRealtimeChart({ trigger, footerTrigger, runUpdate, getChartId, getInstrument, getSourceTimeframeSeconds, getStoredVerification,
  getPreferences, savePreferences, onVerificationComplete, onIndicatorActivation, onStateChange }) {
  const document = trigger.ownerDocument;
  const window = document.defaultView;
  const menu = document.createElement("section");
  menu.id = "realtimeChartPopup";
  menu.className = "popover realtime-chart-popover hidden";
  menu.tabIndex = -1;
  menu.setAttribute("role", "dialog");
  menu.setAttribute("aria-labelledby", "realtimeChartTitle");
  menu.innerHTML = `
    <header class="realtime-chart-header">
      <span class="realtime-chart-emblem" aria-hidden="true">${icon("activity", 19)}</span>
      <div class="realtime-chart-heading">
        <strong id="realtimeChartTitle">Real-time Chart</strong>
        <span class="realtime-chart-mode" data-live-mode></span>
      </div>
      <button class="btn" type="button" data-enable>Enable</button>
    </header>
    <section class="realtime-chart-section" aria-labelledby="realtimeChartPollingTitle">
      <div class="realtime-chart-row">
        <h2 id="realtimeChartPollingTitle">Candle polling</h2>
        <select id="realtimeChartInterval" aria-label="Polling interval" aria-describedby="realtimeChartMinimumInterval" disabled></select>
      </div>
      <div class="realtime-chart-poll-meta">
        <span>Next poll <b data-countdown role="timer"></b></span>
        <span id="realtimeChartMinimumInterval" hidden></span>
        <span data-poll-progress role="progressbar" aria-label="Candle check progress" aria-valuemin="0" aria-valuemax="100" hidden></span>
      </div>
    </section>
    <section class="realtime-chart-section realtime-chart-verification" aria-labelledby="realtimeChartVerificationTitle" data-verify-panel>
      <div class="realtime-chart-row">
        <h2 id="realtimeChartVerificationTitle">Full verification</h2>
        <button class="btn" type="button" data-verify-all>Verify All</button>
      </div>
      <div class="realtime-chart-metrics">
        <div>
          <span class="realtime-chart-metric-label">Next Verify All</span>
          <b data-verify-countdown role="timer"></b>
        </div>
        <div>
          <span class="realtime-chart-metric-label">Progress</span>
          <div class="realtime-chart-meter">
            <b data-verify-progress aria-hidden="true"></b>
            <progress data-verify-meter max="100" value="0" aria-label="Verify All progress" hidden></progress>
            <span data-verify-result></span>
          </div>
        </div>
      </div>
      <div class="realtime-chart-coverage" data-verification role="status">
        <i aria-hidden="true"></i>
        <span>Candles verified</span>
        <span class="verification-count" data-verification-count title="Full verification runs completed at 100%">0</span>
        <b data-verification-value></b>
      </div>
    </section>
    <section class="realtime-chart-section realtime-chart-indicator" aria-labelledby="realtimeChartIndicatorTitle">
      <div class="realtime-chart-row">
        <h2 id="realtimeChartIndicatorTitle">Live calculation</h2>
        <span data-indicator-progress role="progressbar" aria-label="Live calculation progress" aria-describedby="realtimeChartIndicatorStage" aria-valuemin="0" aria-valuemax="100" hidden></span>
        <label class="master-switch">
          <input type="checkbox" role="switch" id="realtimeChartIndicator" aria-labelledby="realtimeChartIndicatorTitle" aria-describedby="realtimeChartIndicatorError" disabled>
          <span aria-hidden="true"></span>
        </label>
      </div>
      <p id="realtimeChartIndicatorStage" class="realtime-chart-detail" role="status" hidden></p>
      <p class="realtime-chart-error" id="realtimeChartIndicatorError" role="status"></p>
    </section>
    <p data-status class="realtime-chart-feedback" role="status"></p>`;
  const preview = document.createElement("div");
  preview.id = "realtimeChartPreview";
  preview.className = "popover realtime-chart-preview";
  preview.hidden = true;
  preview.setAttribute("role", "tooltip");
  preview.innerHTML = `<span>Next poll</span><b data-next-poll></b>
    <span>Full verification</span><b data-next-verification></b>`;
  document.body.append(menu, preview);

  trigger.classList.add("realtime-chart-button");
  trigger.innerHTML = `<span class="realtime-chart-icon" aria-hidden="true">${icon("activity", 13)}</span>`;
  trigger.setAttribute("aria-label", "Real-time Chart");
  const triggers = [trigger, footerTrigger];
  for (const button of triggers) {
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-controls", menu.id);
    button.setAttribute("aria-expanded", "false");
  }
  footerTrigger.setAttribute("aria-describedby", preview.id);

  const toggle = menu.querySelector("[data-enable]");
  const liveMode = menu.querySelector("[data-live-mode]");
  const interval = menu.querySelector("#realtimeChartInterval");
  const minimumInterval = menu.querySelector("#realtimeChartMinimumInterval");
  const progress = menu.querySelector("[data-poll-progress]");
  const indicator = menu.querySelector("#realtimeChartIndicator");
  const indicatorProgress = menu.querySelector("[data-indicator-progress]");
  const indicatorStage = menu.querySelector("#realtimeChartIndicatorStage");
  const indicatorError = menu.querySelector("#realtimeChartIndicatorError");
  const status = menu.querySelector("[data-status]");
  const countdown = menu.querySelector("[data-countdown]");
  const verifyAll = menu.querySelector("[data-verify-all]");
  const verifyPanel = menu.querySelector("[data-verify-panel]");
  const verifyCountdown = menu.querySelector("[data-verify-countdown]");
  const verifyMeter = menu.querySelector("[data-verify-meter]");
  const verifyProgress = menu.querySelector("[data-verify-progress]");
  const verifyResult = menu.querySelector("[data-verify-result]");
  const verification = menu.querySelector("[data-verification]");
  const verificationValue = menu.querySelector("[data-verification-value]");
  const verificationCount = menu.querySelector("[data-verification-count]");
  const previewPoll = preview.querySelector("[data-next-poll]");
  const previewVerification = preview.querySelector("[data-next-verification]");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let countdownFrame = null;
  let countdownDeadline = null;
  let countdownIntervalMs;
  let displayedIntervals;
  let open = false;
  let enabled = false;
  let anchor = trigger;
  let previewTimer;
  let verificationTimer;
  let verificationClock = { deadline: null, state: "idle", hasChart: false };
  let currentPreferences;
  let preferredIndicatorCalculation = false;

  function renderVerificationCountdown() {
    window.clearTimeout(verificationTimer);
    const { deadline, state, hasChart } = verificationClock;
    const remaining = deadline === null ? null : Math.max(0, deadline - Date.now());
    const time = state === "queued" ? "Queued" : remaining === null
      ? (hasChart ? "Paused" : "—") : remaining === 0 && state === "running"
        ? "After this run" : formatVerificationCountdown(remaining);
    updateText(verifyCountdown, time);
    updateText(previewVerification, state === "running" ? "Verifying…" : time);
    if (state !== "queued" && remaining > 0 && (open || !preview.hidden) && !document.hidden)
      verificationTimer = window.setTimeout(renderVerificationCountdown, remaining % 1000 || 1000);
  }

  function setOpen(next, restoreFocus = false, nextAnchor = anchor) {
    if (restoreFocus) anchor.focus();
    if (nextAnchor !== anchor) anchor.setAttribute("aria-expanded", "false");
    anchor = nextAnchor;
    open = setAnchoredPopoverOpen({ menu, trigger: anchor, open: next });
    if (open) hidePreview();
    else renderVerificationCountdown();
  }

  function showPreview() {
    window.clearTimeout(previewTimer);
    if (open) return;
    preview.hidden = false;
    renderVerificationCountdown();
    positionAnchoredPopover({ menu: preview, trigger: footerTrigger, gap: 5 });
  }

  function hidePreview() {
    window.clearTimeout(previewTimer);
    preview.hidden = true;
    renderVerificationCountdown();
  }

  function queuePreviewHide() {
    window.clearTimeout(previewTimer);
    if (document.activeElement !== footerTrigger) previewTimer = window.setTimeout(hidePreview, 150);
  }

  function renderProgress(element, value) {
    element.hidden = value == null;
    if (element.hidden) element.removeAttribute("aria-valuenow");
    else element.setAttribute("aria-valuenow", String(value));
    updateText(element, element.hidden ? "" : `${value}%`);
  }

  function paintCountdownRing(remainingMs) {
    const fill = Math.max(0, Math.min(1, 1 - remainingMs / countdownIntervalMs));
    trigger.style.setProperty("--realtime-chart-fill", `${360 * fill}deg`);
  }

  function animateCountdownRing() {
    countdownFrame = null;
    if (countdownDeadline === null || document.hidden || reduceMotion.matches) return;
    const remainingMs = countdownDeadline - Date.now();
    paintCountdownRing(remainingMs);
    if (remainingMs > 0) countdownFrame = window.requestAnimationFrame(animateCountdownRing);
  }

  function renderCountdownRing(view) {
    countdownIntervalMs = view.intervalMs;
    countdownDeadline = view.enabled && !view.busy ? view.nextPollAt : null;
    paintCountdownRing(view.busy ? 0 : view.remainingMs ?? countdownIntervalMs);
    if (countdownDeadline !== null && !document.hidden && !reduceMotion.matches) {
      countdownFrame ??= window.requestAnimationFrame(animateCountdownRing);
    } else if (countdownFrame !== null) {
      window.cancelAnimationFrame(countdownFrame);
      countdownFrame = null;
    }
  }

  const scheduler = createRealtimeChartScheduler({
    runUpdate,
    onVerificationComplete,
    getMarketSession: time => marketSession(getInstrument?.(), time),
    connectBackgroundClock: typeof window.EventSource === "function" ? (onWake, wakeAt) => connectBackgroundClock(window, onWake, wakeAt) : undefined,
    render(view) {
      currentPreferences = { enabled: view.enabled, intervalMs: view.intervalMs };
      enabled = view.enabled;
      toggle.disabled = !view.hasChart;
      updateText(toggle, enabled ? "Disable" : "Enable");
      toggle.classList.toggle("primary", view.hasChart && !enabled);
      liveMode.dataset.active = String(enabled && !view.standby);
      updateText(liveMode, view.standby ? "Standby · Market closed"
        : enabled ? "Live updates on" : view.hasChart ? "Paused" : "No RAW chart");
      interval.disabled = !enabled;
      indicator.disabled = !enabled;
      if (view.intervals !== displayedIntervals) {
        displayedIntervals = view.intervals;
        interval.replaceChildren(...displayedIntervals.map(({ ms, label, disabled }) => {
          const option = document.createElement("option");
          option.value = String(ms);
          option.textContent = label;
          option.disabled = disabled;
          return option;
        }));
        minimumInterval.hidden = view.minimumIntervalMs <= 1_000;
        updateText(minimumInterval, minimumInterval.hidden ? "" : `RAW minimum ${formatInterval(view.minimumIntervalMs)}`);
      }
      if (Number(interval.value) !== view.intervalMs) interval.value = String(view.intervalMs);
      renderProgress(progress, view.busy ? view.progress : null);
      indicator.checked = view.indicatorCalculation;
      indicator.setAttribute("aria-invalid", String(Boolean(view.indicatorError || view.liveCalculationError)));
      renderProgress(indicatorProgress, view.indicatorProgress?.percent);
      const stage = view.indicatorProgress?.stage || "";
      indicatorStage.hidden = !stage;
      updateText(indicatorStage, stage);
      updateText(indicatorError, view.indicatorError || view.liveCalculationError);
      const transient = ["Checking for new candles…", "Verifying all candles…", "Waiting for the previous check to finish…"];
      updateText(status, !view.hasChart ? "Open a RAW chart to enable live updates."
        : transient.includes(view.status) ? "" : view.status);
      status.classList.toggle("realtime-chart-error", view.failed);
      trigger.classList.toggle("is-live", enabled && !view.standby);
      trigger.classList.toggle("is-standby", view.standby);
      const verificationStatus = view.verification?.status;
      const offline = verificationStatus === "unavailable";
      trigger.classList.toggle("verification-unavailable", offline && !view.standby);
      trigger.title = view.standby ? "Real-time Chart · Standby (market closed)"
        : offline ? "Real-time Chart · Candle verification unavailable"
        : enabled ? "Real-time Chart (enabled)" : "Real-time Chart";
      trigger.setAttribute("aria-label", view.standby ? "Real-time Chart · Standby (market closed)" : "Real-time Chart");
      verification.dataset.state = verificationStatus || "idle";
      verifyAll.disabled = !view.hasChart || view.verifyingAll;
      const { verifyAllState, verifyAllProgress, verifyAllAt } = view;
      verifyPanel.dataset.state = verifyAllState;
      updateText(verifyAll, verifyAllState === "queued" ? "Queued" : verifyAllState === "running" ? "Verifying…"
        : verifyAllState === "retrying" ? "Retry scheduled" : "Verify All");
      verificationClock = { deadline: verifyAllAt, state: verifyAllState, hasChart: view.hasChart };
      renderVerificationCountdown();
      verifyMeter.hidden = verifyAllProgress === null;
      verifyProgress.hidden = verifyMeter.hidden;
      verifyResult.hidden = !verifyMeter.hidden;
      if (!verifyMeter.hidden && verifyMeter.value !== verifyAllProgress) verifyMeter.value = verifyAllProgress;
      updateText(verifyProgress, verifyMeter.hidden ? "" : `${verifyAllProgress}%`);
      updateText(verifyResult, verifyAllState === "offline" ? "Offline" : verifyAllState === "failed" ? "Failed" : "—");
      const coverage = view.verificationPercent === null ? "—" : `${view.verificationPercent}%`;
      const completedChecks = view.successfulFullChecks;
      updateText(verificationCount, completedChecks.toLocaleString("en-US"));
      const countLabel = `${completedChecks} full verification runs completed at 100%`;
      if (verificationCount.getAttribute("aria-label") !== countLabel) verificationCount.setAttribute("aria-label", countLabel);
      updateText(verificationValue, offline && view.verificationPercent !== null ? `${coverage} · Offline`
        : offline ? "Offline" : coverage);

      const pollTime = view.standby ? "Standby" : view.busy ? "Checking…"
        : view.remainingMs === null ? "—" : formatCountdown(view.remainingMs);
      updateText(countdown, pollTime);
      updateText(previewPoll, view.hasChart && !view.enabled ? "Paused" : pollTime);
      renderCountdownRing(view);
      onStateChange?.(view);
    },
  });

  for (const button of triggers) {
    button.addEventListener("click", () => {
      scheduler.wake();
      setOpen(!open || anchor !== button, false, button);
      if (open) (toggle.disabled ? menu : toggle).focus();
    });
  }
  footerTrigger.addEventListener("pointerenter", event => {
    if (event.pointerType !== "touch") showPreview();
  });
  footerTrigger.addEventListener("pointerleave", queuePreviewHide);
  footerTrigger.addEventListener("focus", showPreview);
  footerTrigger.addEventListener("blur", hidePreview);
  preview.addEventListener("pointerenter", showPreview);
  preview.addEventListener("pointerleave", queuePreviewHide);
  function persistPreferences(updateDefault = true) {
    const chartId = getChartId();
    if (chartId) savePreferences?.(chartId, { ...currentPreferences, indicatorCalculation: preferredIndicatorCalculation }, updateDefault);
  }
  toggle.addEventListener("click", () => {
    if (enabled) scheduler.stop();
    else scheduler.enable();
    persistPreferences();
  });
  interval.addEventListener("change", () => {
    scheduler.setInterval(Number(interval.value));
    persistPreferences();
  });
  indicator.addEventListener("change", () => {
    preferredIndicatorCalculation = indicator.checked;
    if (preferredIndicatorCalculation) onIndicatorActivation?.();
    scheduler.setIndicatorCalculation(preferredIndicatorCalculation);
    persistPreferences();
    rememberIndicatorPreference(getChartId());
  });
  function rememberIndicatorPreference(chartId) {
    if (!chartId) return;
    try {
      sessionStorage.setItem(`market-canvas:${chartId}:realtime-indicator`, String(preferredIndicatorCalculation));
    } catch { /* The scheduler already applied the tab's current preference. */ }
  }
  verifyAll.addEventListener("click", scheduler.verifyAll);

  function closeOutside(event) {
    if (menu.contains(event.target) || triggers.some(button => button.contains(event.target))) return;
    if (open) setOpen(false);
    if (!preview.hidden && !preview.contains(event.target)) hidePreview();
  }
  function reposition(event) {
    if (open && !(event.target instanceof window.Node && menu.contains(event.target))) setOpen(true);
    if (!preview.hidden) showPreview();
  }
  document.addEventListener("pointerdown", closeOutside, true);
  document.addEventListener("focusin", closeOutside);
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || (!open && preview.hidden)) return;
    event.preventDefault();
    event.stopPropagation();
    if (open) setOpen(false, true);
    hidePreview();
  }, true);
  document.addEventListener("scroll", reposition, { capture: true, passive: true });
  window.addEventListener("resize", reposition, { passive: true });
  window.visualViewport?.addEventListener("resize", reposition, { passive: true });
  window.visualViewport?.addEventListener("scroll", reposition, { passive: true });
  new window.ResizeObserver(() => {
    if (open) setOpen(true);
  }).observe(menu);
  document.addEventListener("fullscreenchange", () => {
    setOpen(false);
    hidePreview();
  });
  const updateVisibility = () => scheduler.setHidden(document.hidden);
  document.addEventListener("visibilitychange", updateVisibility);
  window.addEventListener("pagehide", () => scheduler.setHidden(false));
  window.addEventListener("pageshow", updateVisibility);
  updateVisibility();

  function contextChanged(resumeLive) {
    const chartId = getChartId();
    let preferences = chartId && getPreferences?.(chartId);
    if (chartId) {
      try {
        const value = sessionStorage.getItem(`market-canvas:${chartId}:realtime-indicator`);
        if (value === "true" || value === "false") {
          preferences = { ...preferences, indicatorCalculation: value === "true" };
        }
      } catch { /* The default preference is available without storage. */ }
      if (typeof resumeLive === "boolean") {
        preferences = { ...preferences, indicatorCalculation: resumeLive };
        if (resumeLive) preferences.enabled = true;
      }
    }
    preferredIndicatorCalculation = Boolean(preferences?.indicatorCalculation);
    if (chartId && resumeLive === true) onIndicatorActivation?.();
    scheduler.contextChanged(chartId, chartId ? getSourceTimeframeSeconds?.() : undefined,
      chartId ? getStoredVerification?.() : null, preferences, resumeLive === true);
    if (typeof resumeLive === "boolean") {
      rememberIndicatorPreference(chartId);
      if (resumeLive) persistPreferences(false);
    }
  }
  contextChanged();
  return { contextChanged, stop: scheduler.stop, getIndicatorSignal: scheduler.getIndicatorSignal,
    requestCandleUpdate: scheduler.requestCandleUpdate, requestIndicatorUpdate: scheduler.requestIndicatorUpdate,
    useStoredVerification: scheduler.useStoredVerification, setVerificationSession: scheduler.setVerificationSession };
}
