const liveReportId = /^live\/([a-zA-Z0-9._-]{1,72})\/(\d+s)\/([a-f0-9]{16})\/(?:(?<cacheId>[a-f0-9]{32})\/)?([a-f0-9]{32})$/;
const legacyLiveReportId = /^live\/[a-f0-9]{32}$/;
const archivedReportId = /^(?!\.{1,2}\/)[a-zA-Z0-9._-]{1,72}\/\d+s\/(?:bullish|bearish)\/\d+-\d+--[a-f0-9]{16}\.json$/;

export const calculationReportChannel = "tradingbot-calculation-report";
export const calculationReportSubscribe = "tradingbot:calculation-report-subscribe";
export const calculationReportPublication = "tradingbot:calculation-report-publication";
export const calculationChartTraceKey = "qg:calculation-chart-traces";

export function readCalculationChartTraces(storage = globalThis.localStorage) {
  try { return JSON.parse(storage.getItem(calculationChartTraceKey) || "{}") ?? {}; }
  catch { return {}; }
}

export function saveCalculationChartTrace(calculationId, trace, storage = globalThis.localStorage) {
  if (!isCalculationReportId(calculationId)) return;
  try {
    const saved = readCalculationChartTraces(storage);
    const recent = Object.entries({ ...saved, [calculationId]: trace }).slice(-25);
    storage.setItem(calculationChartTraceKey, JSON.stringify(Object.fromEntries(recent)));
  } catch { /* The saved result still includes its server trace. */ }
}

export function reportFollowsRevision(identity, revision) {
  const left = liveReportLocation(identity), right = liveReportLocation(revision);
  return Boolean(left && right && left.symbol === right.symbol && left.timeframe === right.timeframe
    && left.chartKey === right.chartKey && left.cacheId === right.cacheId);
}

export function liveReportLocation(id) {
  const fields = liveReportId.exec(id);
  if (!fields || fields[1] === "." || fields[1] === "..") return null;
  const [, symbol, timeframe, chartKey, cacheId, revision] = fields;
  return { symbol, timeframe, chartKey, revision, ...(cacheId && { cacheId }) };
}

export function isLiveReportId(id) {
  return Boolean(liveReportLocation(id)) || legacyLiveReportId.test(id);
}

export function isCalculationReportId(id) {
  return isLiveReportId(id) || archivedReportId.test(id);
}

export function calculationInfoPath(context = {}) {
  const id = String(context.calculationId || "");
  if (!isCalculationReportId(id)) {
    throw new Error("This calculation has no persisted report identity. Calculate again first.");
  }
  return `/info/${id}${liveReportLocation(id) ? "?follow=1" : ""}`;
}

export function openManualReviewTab(context, host = window) {
  const path = calculationInfoPath(context);
  return host.open(path.includes("?") ? path : path + "?follow=1", "_blank");
}
