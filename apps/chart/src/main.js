import { createErrorJournalClient } from "./features/error-journal.js";
import { errorDetails, scrubDiagnostic } from "./features/diagnostic-details.js";
import { liquidityEndpoints, liquidityLineVisibleFrom, liquidityVisualObjects } from "./chart/indicator-liquidity.js";
import {
  createChart,
  CandlestickSeries,
  CrosshairMode,
} from "lightweight-charts";
import "./platform/browser-compat.js";
import { icon } from "./ui/icons.js";
import { drawingArray, normalizeHistorySnapshot, CHART_TIMEFRAME_KEY, restoredTimeframe, indicatorControlId, drawingToolOrder } from "./chart/state.js";
import { PRIMARY_VISUAL_DEFAULTS, TREND_VISUAL_DEFAULTS, extendedPrimaryOrderObjects, extendedPrimaryVisualObjects, indicatorCalculationSegments, primaryVisualObjects as initialPrimaryVisualObjects, trendVisualObjects } from "./chart/primary-structure.js";
import { drawIndicator as initialPaintIndicator, indicatorDecorationObjects, INDICATOR_MARKER_DEFAULTS, stopAllReportLabel } from "./chart/indicator-renderer.js";
import {
  indicatorPositionDrawing, indicatorPositionObjects, isIndicatorPosition, isPositionOverrideId,
  paintPositionBoxes, paintPositionRatio, positionBreakoutObject, positionGeometry as calculatePositionGeometry, POSITION_VISIBILITY_GROUPS,
  positionVisibilityKey, saveIndicatorPositionEdit,
} from "./chart/indicator-positions.js";
import { startLiveIndicatorProgress } from "./features/indicator-live-progress.js";
import * as initialVerdictLabels from "./chart/true-false-label.js";
import { buildCandleLod, chooseLodStride, lowerBoundTime } from "./chart/lod.js";
import { aggregateCandles as aggregate, appendCandleBuckets } from "./chart/candle-buckets.js";
import { mountRealtimeChart, readRealtimeUpdate, requestRealtimeUpdate, waitForRealtimeRetry } from "./features/realtime-chart.js";
import { mountMarketClock } from "./features/market-clock.js";
import { applyInterfaceScale, chartSettingsDefaults, chartSettingsMarkup, chartSettingsPreference, CHART_SETTINGS_KEY, normalizeChartSettings, readChartSettings } from "./features/chart-settings.js";
import { appliedSettingsResetEventKey, clearAppliedBrowserSettings } from "./features/applied-settings.js";
import { mountForexCalendar } from "./features/forex-calendar.js";
import { mountLauncherHealth } from "./features/launcher-health.js";
import { installRuntimeDiagnostics, isLocalTransportFailure } from "./features/runtime-diagnostics.js";
import { mountAlerts } from "./features/alerts/page.js";
import { mountCooking } from "./features/cooking/page.js";
import { chartTimeframes as TF } from "./features/chart-timeframes.js";
import { mountPriceAlerts } from "./features/alerts/price-alerts.js";
import { coordinateToRawTime, createViewAnchorCache, fractionalTimeAtCoordinate, rawIndexAtTime, rawIndexToCoordinate, remapCandleLogicalRange, selectDensityMode } from "./chart/view-transform.js";
import { calculationStageKey, calculationStageProgress, plannedCalculationStages, updateStageAggregate } from "./chart/progress.js";
import { clearAppCacheStorage, clearAppDatabases, clearAppStorage, clearDrawingStorage } from "./features/indicator-cache.js";
import { cacheManagerMarkup, mountCalculationCacheManager } from "./features/calculation-cache-manager.js";
import { buildIndicatorCalculationRequest } from "./features/indicator-calculation-request.js";
import { captureCalculationInputs, calculationInputsMatch, engineCalculationDuration, migrateIndicatorVisibility, restoreIndicatorLifecycle } from "./features/indicator-lifecycle.js";
import { primaryDetectionSummary } from "./features/primary-detection-summary.js";
import { applyWorkspaceState } from "./ui/workspace-state.js";
import { calculationReportChannel, calculationReportPublication, calculationReportSubscribe, isCalculationReportId,
  openManualReviewTab, saveCalculationChartTrace } from "./features/manual-review/tab.js";
import { initCandleExport } from "./features/candle-export.js";
import {
  mergeChronologicalCandles,
  reconcilePublishedCandles,
} from "./features/candle-update.js";
import { summarizeUiError } from "./ui/log-window.js";
import { createCaptureFeedback, indicatorApplyProblem, indicatorNotificationType, notificationPresentation } from "./ui/feedback.js";
import { setAnchoredPopoverOpen } from "./ui/popover.js";
import { formatInventoryDateTime, formatSymbolUpdateAge, formatSymbolWithBroker, symbolPipSize } from "./ui/symbol-format.js";
import { MIN_SAFE_BAR_SPACING } from "./chart/zoom-config.js";
import { resolveCanonicalChartPoint, positionTimeToCoordinate } from "./chart/drawing-coordinates.js";
import { drawScreenshotOverlay } from "./features/screenshot-overlay.js";
import { chartTabUrl, resolveChartTabState, resolveWorkspaceRefreshState, workspaceFromUrl, workspacePanel, workspacePanelUrl, workspaceTabUrl } from "./features/workspace-session.js";
import { createWorkspacePreferences } from "./features/workspace-preferences.js";
import { orderSymbolFiles } from "./features/symbol-inventory.js";
import { parseTehranMetadataTime } from "./features/raw-file-contract.js";
import { moveIndicatorRange, normalizeIndicatorRange } from "./chart/indicator-range.js";
import { calculateMeasureStats, positionLevels, initialPositionLevels, editPositionLevel, editPositionTime, positionEndTime, positionRightTime, positionWidthBars, translatePosition } from "./drawings/drawing-math.js";
import { measureRangeText, paintMeasureLabel } from "./drawings/measure-label.js";
import { createIndicatorCopy, drawIndicatorCopy, INDICATOR_COPY, indicatorCopyHits, indicatorCopyIds, isValidIndicatorCopy, recordIndicatorCopy } from "./drawings/indicator-copy.js";
import { DEFAULT_RISK_REWARD_LEVELS, riskRewardLevels } from "./drawings/drawing-math.js";
import { fullChartId, shortChartId } from "./ui/chart-identity.js";
import "./styles/tokens.css";
import "./styles/app.css";
import "./styles/indicator-cache.css";
import "./styles/realtime-chart.css";
import "./features/alerts/styles.css";
import "./features/cooking/styles.css";
import "./drawings/drawing.css";
import "./drawings/object-tree.css";
import "../../../engine/styles/reaction-detector.css";
import "./styles/qg-modern.css";
import "./styles/chart-settings.css";
import "./styles/responsive.css";
import { mountCompactWorkstation, compactWorkstationQuery } from "./ui/compact-workstation.js";

function allowsCheckboxLabelToggle(label) {
  return Boolean(label?.matches(".master-switch, .module-row, .alert-toggle, .indicator-app-cache-option, .forex-filter, .chart-pref"));
}

// Export controls keep their checkbox-only hit target, while the indicator's
// styled switches intentionally use their complete label row as the hit target.
document.addEventListener("click", (event) => {
  const target = event.target instanceof Element ? event.target : null;
  if (!target || target.matches('input[type="checkbox"]')) return;
  const checkboxLabel = target.closest("label");
  if (!checkboxLabel?.querySelector('input[type="checkbox"]')) return;
  if (allowsCheckboxLabelToggle(checkboxLabel)) return;
  if (checkboxLabel) event.preventDefault();
}, true);

function humanizeEvent(event) {
  return String(event || "")
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}
let runtimeErrors = [];
let journalUnavailable = false;
let journalNeedsRetry = false;
let launcherHealth;
const errorJournal = createErrorJournalClient({ storage: localStorage, changed(entries) {
  runtimeErrors = entries;
  diagnostics.publishNewServerDiagnostics(entries);
  refreshRuntimeHealth();
  if (document.querySelector("#errorLogModal:not(.hidden)")) renderErrorLog();
} });
function reportJournalFailure(error) {
  if (isLocalTransportFailure(error)) {
    journalNeedsRetry = true;
    return;
  }
  if (journalUnavailable) return;
  journalUnavailable = true;
  const entry = scrubDiagnostic({ scope: "ERROR LOG", level: "ERROR", event: "JOURNAL_UNAVAILABLE",
    id: createUniqueId(), recordedAt: Date.now(), ...errorDetails(error), route: "/api/error-journal",
    action: "Check local server access and write permissions for the project cache." });
  diagnostics.print(entry);
  void errorJournal.record(entry, { flushNow: false });
}
function reloadErrorJournal() {
  if (launcherHealth?.isDisconnected()) return Promise.resolve();
  return errorJournal.reload().then(() => {
    journalNeedsRetry = false;
    journalUnavailable = false;
    refreshRuntimeHealth();
    if (document.querySelector("#errorLogModal:not(.hidden)")) renderErrorLog();
  }, reportJournalFailure);
}
function formatSystemDateTime(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const pad = (part) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}
function refreshRuntimeHealth() {
  const control = document.querySelector("#healthStatus");
  const label = document.querySelector("#healthLabel");
  const hasErrors = runtimeErrors.length > 0 || journalUnavailable;
  if (label) label.textContent = hasErrors ? "Error" : "Healthy";
  if (control) {
    control.dataset.state = hasErrors ? "error" : "healthy";
    control.setAttribute("aria-label", journalUnavailable ? "Error journal storage unavailable. Open error log." : hasErrors ? `${runtimeErrors.length} recorded errors. Open error log.` : "Application healthy. No errors recorded.");
  }
}
const diagnostics = installRuntimeDiagnostics(payload => {
  void errorJournal.record({ ...payload, id: payload.id ?? createUniqueId(), recordedAt: payload.recordedAt ?? Date.now() },
    { flushNow: !launcherHealth?.isDisconnected() }).catch(reportJournalFailure);
}, { isRuntimeAvailable: () => launcherHealth?.check() ?? true });
function createLogger(scope) {
  const emit = (level, event, details = {}) => {
    const payload = scrubDiagnostic({ ...details, time: new Date().toISOString(), level: level.toUpperCase(), event });
    const status = document.querySelector("#latestEvent");
    if (status && (level === "info" || level === "error")) {
      status.dataset.level = level;
      status.textContent = humanizeEvent(event);
      status.title = `${payload.time} • ${event}`;
    }
    if (level === "error" || level === "warn") diagnostics.emit(scope, payload.level, event, payload);
  };
  return {
    debug: (event, details) => emit("debug", event, details),
    info: (event, details) => emit("info", event, details),
    warn: (event, details) => emit("warn", event, details),
    error: (event, error, details = {}) => emit("error", event, {
      ...details,
      ...errorDetails(error),
    }),
  };
}
const log = {
  chart: createLogger("CHART"),
  indicator: createLogger("INDICATOR"),
};

// `crypto.randomUUID` is absent in some browsers that otherwise expose the
// Web Crypto API. IDs here are client-side correlation and drawing IDs, so use
// secure random bytes when available and retain a UUID v4-compatible fallback.
function createUniqueId() {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }

  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const liveIndicatorTabId = createUniqueId();


const DRAWING_TOOL_ORDER_KEY = "qg:drawing-tool-order:v1";
const workspacePreferences = createWorkspacePreferences({
  storage: localStorage,
  canSync: () => !launcherHealth?.isDisconnected(),
  onDeferred(key, error) {
    log.chart.warn("WORKSPACE_PREFERENCE_WRITE_DEFERRED", { key, route: "/api/workspace-preferences",
      action: "The browser kept this preference. Synchronization retries when the local service is reachable.", ...errorDetails(error) });
  },
});
const requestedWorkspace = workspaceFromUrl(window.location.href);
const drawingToolDefinitions = [
  ["cursor", "Cursor"],
  ["line", "Trend line"],
  ["hline", "Horizontal line"],
  ["vline", "Vertical line"],
  ["hray", "Horizontal ray"],
  ["fib", "Fibo retracement"],
  ["brush", "Brush"],
  ["rect", "Rectangle"],
  ["circle", "Circle"],
  ["text", "Text"],
  ["path", "Path"],
  ["measure", "Measure"],
  ["long", "Long position"],
  ["short", "Short position"],
  ["rr", "R:R"],
];
const drawingToolById = new Map(drawingToolDefinitions);
const legacyDrawingToolOrder = (() => {
  try {
    return JSON.parse(localStorage.getItem(DRAWING_TOOL_ORDER_KEY) || "null");
  } catch { return null; }
})();
const drawingTools = drawingToolOrder(drawingToolDefinitions, legacyDrawingToolOrder);
const materialIcon = (name) => {
  const paths = {
    expand_more: '<path d="m7 10 5 5 5-5"/>',
    dashboard: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/>',
    candlestick_chart: '<path d="M7 3v3m0 9v6m-3-5h6V6H4zM17 3v6m0 9v3m-3-3h6V9h-6z"/>',
    tune: '<path d="M4 7h5m4 0h7M9 4v6m-5 7h9m4 0h3m-7-3v6"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5 9-5Zm-8 10 8 5 8-5M4 17l8 5 8-5"/>',
    account_tree: '<path d="M6 3v12m0-8h8m0 0v4m0-4h4v4M4 15h4v4H4zm8-4h4v4h-4zm4 0h4v4h-4z"/>',
    notifications: '<path d="M6 17h12l-1.5-2V10a4.5 4.5 0 0 0-9 0v5L6 17Zm4 3h4"/>',
    history: '<path d="M4 12a8 8 0 1 0 2-5.3L4 9M4 4v5h5m3-2v5l3 2"/>',
    terminal: '<path d="M4 5h16v14H4zM7 9l3 3-3 3m5 0h5"/>',
    settings: '<path d="M9.7 3.8 10.5 2h3l.8 1.8 1.7.7 1.8-.7 2.1 2.1-.7 1.8.7 1.7 1.8.8v3l-1.8.8-.7 1.7.7 1.8-2.1 2.1-1.8-.7-1.7.7-.8 1.8h-3l-.8-1.8-1.7-.7-1.8.7-2.1-2.1.7-1.8-.7-1.7-1.8-.8v-3l1.8-.8.7-1.7-.7-1.8 2.1-2.1 1.8.7 1.7-.7Z"/><circle cx="12" cy="12" r="3"/>',
    account_circle: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="9" r="3"/><path d="M6.5 18c1.3-2.5 3.1-3.7 5.5-3.7s4.2 1.2 5.5 3.7"/>',
    undo: '<path d="m9 7-4 4 4 4M5 11h8a6 6 0 0 1 6 6"/>',
    redo: '<path d="m15 7 4 4-4 4m4-4h-8a6 6 0 0 0-6 6"/>',
    visibility: '<path d="M3 12s3.3-5 9-5 9 5 9 5-3.3 5-9 5-9-5-9-5Z"/><circle cx="12" cy="12" r="2.5"/>',
    visibility_off: '<path d="m4 4 16 16M9.5 7.5A8.5 8.5 0 0 1 12 7c5.7 0 9 5 9 5a14 14 0 0 1-2.2 2.6M6.2 9.1A14 14 0 0 0 3 12s3.3 5 9 5c.9 0 1.8-.1 2.5-.4"/>',
    photo_camera: '<path d="M4 7h4l1.5-2h5L16 7h4v12H4z"/><circle cx="12" cy="13" r="3.5"/>',
    fullscreen: '<path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5"/>',
    refresh: '<path d="M20 7v5h-5M4 17v-5h5M18 9a7 7 0 0 0-12-2L4 9m2 6a7 7 0 0 0 12 2l2-2"/>',
    event: '<path d="M5 5h14v15H5zM8 3v4m8-4v4M5 9h14"/>',
    play_arrow: '<path d="m9 6 9 6-9 6Z"/>',
    check: '<path d="m5 12 4 4 10-10"/>',
    delete: '<path d="M5 7h14M9 7V4h6v3m-8 0 1 13h8l1-13M10 10v7m4-7v7"/>',
    star: '<path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z"/>',
    keyboard_double_arrow_left: '<path d="m13 7-5 5 5 5m5-10-5 5 5 5"/>',
    keyboard_double_arrow_right: '<path d="m11 7 5 5-5 5M6 7l5 5-5 5"/>',
    drag_handle: '<path d="M8 9h8M8 15h8"/>',
    delete_sweep: '<path d="M5 7h10m-8 0 1 12h6l1-12M9 7V4h4v3m5 5h3m-3 4h2"/>',
    content_copy: '<path d="M8 8h11v12H8zM5 16H4V4h11v1"/>',
    content_cut: '<circle cx="6.5" cy="6.5" r="2.5"/><circle cx="6.5" cy="17.5" r="2.5"/><path d="m8.6 8.1 12-5.1M8.6 15.9l12 5.1"/>',
    importExport: '<path d="M7 3v8m0-8L4 6m3-3 3 3M17 21v-8m0 8-3-3m3 3 3-3M4 13h16"/>',
    bookmark: '<path d="M7 4h10v16l-5-3-5 3Z"/>',
    close: '<path d="m7 7 10 10M17 7 7 17"/>',
    search: '<circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/>',
    add: '<path d="M12 5v14M5 12h14"/>',
    restart_alt: '<path d="M5 8V4m0 0h4M5 4l3 3a7 7 0 1 1-2 7"/>',
    more_vert: '<circle cx="12" cy="5" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="1" fill="currentColor" stroke="none"/>',
  };
  return `<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${paths[name] || '<circle cx="12" cy="12" r="7"/>'}</svg>`;
};
const stitchDrawingIcon = (name) => {
  const paths = {
    rr: '<svg viewBox="0 0 28 28" aria-hidden="true"><path d="M14 4v20M9 9l5-5 5 5M9 19l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    line: '<svg viewBox="0 0 28 28" aria-hidden="true"><path d="M7.354 21.354l14-14-.707-.707-14 14zM22.5 8c-1.381 0-2.5-1.119-2.5-2.5S21.119 3 22.5 3 25 4.119 25 5.5 23.881 8 22.5 8zm-17 17C4.119 25 3 23.881 3 22.5S4.119 20 5.5 20 8 21.119 8 22.5 6.881 25 5.5 25z"/></svg>',
    vline: '<svg viewBox="0 0 28 28" aria-hidden="true"><path d="M15 12.5V4h-1v8.5zm-1 4V25h1v-8.5zM14.5 16A2.5 2.5 0 1 1 14.5 11a2.5 2.5 0 0 1 0 5z"/></svg>',
    hline: '<svg viewBox="0 0 28 28" aria-hidden="true"><path d="M8.5 15H25v-1H8.5zM6.5 17A2.5 2.5 0 1 1 6.5 12a2.5 2.5 0 0 1 0 5z"/></svg>',
    brush: '<svg viewBox="0 0 28 28" aria-hidden="true"><path d="m1.789 23 .859-.854.221-.228c.18-.19.38-.409.597-.655.619-.704 1.238-1.478 1.815-2.298.982-1.396 1.738-2.776 2.177-4.081 1.234-3.667 5.957-4.716 8.923-1.263 3.251 3.785-.037 9.38-5.379 9.38zm9.211-1c4.544 0 7.272-4.642 4.621-7.728-2.45-2.853-6.225-2.015-7.216.931-.474 1.408-1.273 2.869-2.307 4.337-.599.852-1.241 1.653-1.882 2.383l-.068.078zM18.182 6.002l-1.419 1.286c-1.031.935-1.075 2.501-.096 3.48l1.877 1.877c.976.976 2.553.954 3.513-.045l5.65-5.874-.721-.693-5.65 5.874c-.574.596-1.507.609-2.086.031l-1.877-1.877c-.574-.574-.548-1.48.061-2.032l1.419-1.286z"/></svg>',
    rect: '<svg viewBox="0 0 28 28" aria-hidden="true"><path d="M7.5 6h13v-1h-13zM7.5 23h13v-1h-13zM5 7.5v13h1v-13zM22 7.5v13h1v-13zM5.5 8A2.5 2.5 0 1 1 5.5 3a2.5 2.5 0 0 1 0 5zm17 0A2.5 2.5 0 1 1 22.5 3a2.5 2.5 0 0 1 0 5zm0 17a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5zm-17 0a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"/></svg>',
    circle: '<svg viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
    fib: '<svg viewBox="0 0 28 28" aria-hidden="true"><path d="M4.5 5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM2 6.5A2.5 2.5 0 0 1 6.95 6H24v1H6.95A2.5 2.5 0 0 1 2 6.5zm2.5 8.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM2 16.5a2.5 2.5 0 0 1 4.95-.5h13.1a2.5 2.5 0 1 1 0 1H6.95A2.5 2.5 0 0 1 2 16.5zm18 1.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zm-15.5 3a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM2 22.5a2.5 2.5 0 0 1 4.95-.5H24v1H6.95A2.5 2.5 0 0 1 2 22.5z"/></svg>',
    text: '<svg viewBox="0 0 28 28" aria-hidden="true"><path d="M8 6.5c0-.28.22-.5.5-.5H14v16h-2v1h5v-1h-2V6h5.5c.28 0 .5.22.5.5V9h1V6.5c0-.83-.67-1.5-1.5-1.5h-12C7.67 5 7 5.67 7 6.5V9h1z"/></svg>',
    arrow: '<svg viewBox="0 0 28 28" aria-hidden="true"><path d="M11 10.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0zm4 7a1.5 1.5 0 1 1 3 0 1.5 1.5 0 0 1-3 0zm11-8.8V13h1V7h-6v1h4.3l-7.42 7.41a2.49 2.49 0 0 0-2.76 0l-3.53-3.53a2.5 2.5 0 1 0-4.17 0L1 18.29l.7.71 6.42-6.41a2.49 2.49 0 0 0 2.76 0l3.53 3.53a2.5 2.5 0 1 0 4.17 0z"/></svg>',
  };
  Object.assign(paths, {
    cursor: '<svg viewBox="0 0 28 28" aria-hidden="true"><g fill="currentColor"><path d="M18 15h8v-1h-8z"/><path d="M14 18v8h1v-8zM14 3v8h1V3zM3 15h8v-1H3z"/></g></svg>',
    line: '<svg viewBox="0 0 28 28" aria-hidden="true"><g fill="currentColor" fill-rule="nonzero"><path d="M7.354 21.354l14-14-.707-.707-14 14z"/><path d="M22.5 7c.828 0 1.5-.672 1.5-1.5S23.328 4 22.5 4 21 4.672 21 5.5 21.672 7 22.5 7zm0 1c-1.381 0-2.5-1.119-2.5-2.5S21.119 3 22.5 3 25 4.119 25 5.5 23.881 8 22.5 8zM5.5 24c.828 0 1.5-.672 1.5-1.5S6.328 21 5.5 21 4 21.672 4 22.5 4.672 24 5.5 24zm0 1C4.119 25 3 23.881 3 22.5S4.119 20 5.5 20 8 21.119 8 22.5 6.881 25 5.5 25z"/></g></svg>',
    fib: '<svg viewBox="0 0 28 28" aria-hidden="true"><g fill="currentColor" fill-rule="nonzero"><path d="M3 5h22V4H3zM3 17h22v-1H3zM3 11h19.5v-1H3zM5.5 23H25v-1H5.5z"/><path d="M3.5 24c.828 0 1.5-.672 1.5-1.5S4.328 21 3.5 21 2 21.672 2 22.5 2.672 24 3.5 24zm0 1C2.119 25 1 23.881 1 22.5S2.119 20 3.5 20 6 21.119 6 22.5 4.881 25 3.5 25zm21-13c.828 0 1.5-.672 1.5-1.5S25.328 9 24.5 9s-1.5.672-1.5 1.5.672 1.5 1.5 1.5zm0 1c-1.381 0-2.5-1.119-2.5-2.5S23.119 8 24.5 8 27 9.119 27 10.5 25.881 13 24.5 13z"/></g></svg>',
    vline: '<svg viewBox="0 0 28 28" aria-hidden="true"><g fill="currentColor" fill-rule="nonzero"><path d="M15 12.5V4h-1v8.5zM14 16.5V25h1v-8.5z"/><path d="M14.5 16c.828 0 1.5-.672 1.5-1.5s-.672-1.5-1.5-1.5-1.5.672-1.5 1.5.672 1.5 1.5 1.5zm0 1c-1.381 0-2.5-1.119-2.5-2.5s1.119-2.5 2.5-2.5 2.5 1.119 2.5 2.5-1.119 2.5-2.5 2.5z"/></g></svg>',
    measure: '<svg viewBox="0 0 28 28" aria-hidden="true"><g transform="rotate(-45 14 14)" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><rect x="2.7" y="9.4" width="22.6" height="9.2" rx="1.3"/><path d="M7 9.4v4.5m4.6-4.5v3m4.8-3v4.5m4.6-4.5v3"/></g></svg>',
    arrow: '<svg viewBox="0 0 28 28" aria-hidden="true"><g fill="currentColor"><path fill-rule="nonzero" d="M7.354 21.354l14-14-.707-.707-14 14z"/><path d="m21 7-8 3 5 5z"/><path fill-rule="nonzero" d="M22.5 7c.828 0 1.5-.672 1.5-1.5S23.328 4 22.5 4 21 4.672 21 5.5 21.672 7 22.5 7zm0 1c-1.381 0-2.5-1.119-2.5-2.5S21.119 3 22.5 3 25 4.119 25 5.5 23.881 8 22.5 8zM5.5 24c.828 0 1.5-.672 1.5-1.5S6.328 21 5.5 21 4 21.672 4 22.5 4.672 24 5.5 24zm0 1C4.119 25 3 23.881 3 22.5S4.119 20 5.5 20 8 21.119 8 22.5 6.881 25 5.5 25z"/></g></svg>',
    hline: '<svg viewBox="0 0 28 28" aria-hidden="true"><g fill="currentColor" fill-rule="nonzero"><path d="M4 15h8.5v-1H4zM16.5 15H25v-1h-8.5z"/><path d="M14.5 16c.828 0 1.5-.672 1.5-1.5s-.672-1.5-1.5-1.5-1.5.672-1.5 1.5.672 1.5 1.5 1.5zm0 1c-1.381 0-2.5-1.119-2.5-2.5s1.119-2.5 2.5-2.5 2.5 1.119 2.5 2.5-1.119 2.5-2.5 2.5z"/></g></svg>',
    path: '<svg viewBox="0 0 28 28" aria-hidden="true"><path fill="currentColor" d="M11 10.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0zm4 7a1.5 1.5 0 1 1 3 0 1.5 1.5 0 0 1-3 0zm11-8.8V13h1V7h-6v1h4.3l-7.42 7.41a2.49 2.49 0 0 0-2.76 0l-3.53-3.53a2.5 2.5 0 1 0-4.17 0L1 18.29l.7.71 6.42-6.41a2.49 2.49 0 0 0 2.76 0l3.53 3.53a2.5 2.5 0 1 0 4.17 0z"/></svg>',
  });
  Object.assign(paths, {
    hray: '<svg viewBox="0 0 28 28" aria-hidden="true"><g fill="currentColor" fill-rule="nonzero"><path d="M8.5 15h16.5v-1h-16.5z"/><path d="M6.5 16c.828 0 1.5-.672 1.5-1.5s-.672-1.5-1.5-1.5-1.5.672-1.5 1.5.672 1.5 1.5 1.5zm0 1c-1.381 0-2.5-1.119-2.5-2.5s1.119-2.5 2.5-2.5 2.5 1.119 2.5 2.5-1.119 2.5-2.5 2.5z"/></g></svg>',
    long: '<svg viewBox="0 0 28 28" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" clip-rule="evenodd" d="M4.5 5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM2 6.5A2.5 2.5 0 0 1 6.95 6H24v1H6.95A2.5 2.5 0 0 1 2 6.5zM4.5 15a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM2 16.5a2.5 2.5 0 0 1 4.95-.5h13.1a2.5 2.5 0 1 1 0 1H6.95A2.5 2.5 0 0 1 2 16.5zM22.5 15a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm-18 6a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM2 22.5a2.5 2.5 0 0 1 4.95-.5H24v1H6.95A2.5 2.5 0 0 1 2 22.5z"/><path fill="currentColor" fill-rule="evenodd" clip-rule="evenodd" d="M22.4 8.94l-1.39.63-.41-.91 1.39-.63.41.91zm-4 1.8l-1.39.63-.41-.91 1.39-.63.41.91zm-4 1.8l-1.4.63-.4-.91 1.39-.63.41.91zm-4 1.8l-1.4.63-.4-.91 1.39-.63.41.91z"/></svg>',
    short: '<svg viewBox="0 0 28 28" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" clip-rule="evenodd" d="M4.5 24a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zM2 22.5a2.5 2.5 0 0 0 4.95.5H24v-1H6.95a2.5 2.5 0 0 0-4.95.5zM4.5 14a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zM2 12.5a2.5 2.5 0 0 0 4.95.5h13.1a2.5 2.5 0 1 0 0-1H6.95a2.5 2.5 0 0 0-4.95.5zM22.5 14a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm-18-6a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zM2 6.5a2.5 2.5 0 0 0 4.95.5H24V6H6.95A2.5 2.5 0 0 0 2 6.5z"/><path fill="currentColor" fill-rule="evenodd" clip-rule="evenodd" d="M22.4 20.06l-1.39-.63-.41.91 1.39.63.41-.91zm-4-1.8l-1.39-.63-.41.91 1.39.63.41-.91zm-4-1.8l-1.4-.63-.4.91 1.39.63.41-.91zm-4-1.8L9 14.03l-.4.91 1.39.63.41-.91z"/></svg>',
  });
  return paths[name] || materialIcon(name);
};
const TIMEFRAME_PIN_KEY = "qg:pinned-timeframes:v1";
const WORKSPACE_REFRESH_KEY = "qg:workspace-refresh:v1";
const storedWorkspaceRefresh = (() => {
  try {
    const value = JSON.parse(localStorage.getItem(WORKSPACE_REFRESH_KEY) || "null");
    return value && typeof value === "object" ? value : {};
  } catch { return {}; }
})();
const pinnedTimeframes = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(TIMEFRAME_PIN_KEY) || "null");
    if (Array.isArray(saved)) {
      const valid = [...new Set(saved.map(Number))].filter((seconds) =>
        TF.some((item) => item.s === seconds),
      );
      if (valid.length) return valid;
    }
  } catch {}
  return [5, 30, 60];
})();
const navigationItems = [
  ["dashboard", "Dashboard", "dashboardBtn"],
  ["sendReceive", "FARAZ Exporter", "candleExportBtn"],
  ["candlestick_chart", "Chart", "chartNavBtn"],
  ["tune", "Indicator settings", "indicatorBtn"],
  ["layers", "Object tree", "objectTreeBtn"],
  ["cooking", "Cooking", "cookingBtn"],
  ["notifications", "Advanced Alert", "alertBtn"],
  ["history", "Trading history", "historyBtn"],
  ["importExport", "Import / Export", "chartTransferBtn"],
  ["terminal", "Logs", "navLogs"],
  ["settings", "Chart settings", "settingsNavBtn"],
  ["account_circle", "User profile", "profileBtn"],
];
const state = {
  inventory: [],
  file: null,
  raw: [],
  data: [],
  chartRender: null,
  chartViewRevision: 0,
  chartDensityMode: "exact",
  pointerIsPanning: false,
  tf: resolveWorkspaceRefreshState(storedWorkspaceRefresh, { timeframes: TF.map((item) => item.s) }).timeframe || restoredTimeframe(localStorage, TF),
  tool: "cursor",
  drawings: [],
  draft: null,
  history: [],
  hover: null,
  theme: "light",
  chartTimeFormat: "compact",
  magnet: false,
  drawingsVisible: true,
  drawingsLocked: false,
  treeSelectedIds: [],
  objectFolders: [],
  collapsedObjectFolders: [],
  collapsedSymbolGroups: [],
  indicatorRange: { from: null, to: null, dragging: null, preview: false },
    indicator: {
    enabled: false,
    results: null,
    loading: false,
    settings: null,
    calculationKey: null,
      hitBoxes: [],
      objects: [],
      objectMap: new Map(),
      selectedObjectId: null,
      activity: [],
      lastCalculation: null,
  },
};
const TEHRAN = "Asia/Tehran";
const OBJECT_TREE_KEY = "qg:object-tree:v1";
try {
  const storedTree = JSON.parse(localStorage.getItem(OBJECT_TREE_KEY) || "{}");
  state.objectFolders = Array.isArray(storedTree.folders)
    ? storedTree.folders.filter((folder) => folder?.id && folder?.name)
    : [];
  state.collapsedObjectFolders = Array.isArray(storedTree.collapsed)
    ? storedTree.collapsed
    : [];
} catch {}
function saveObjectTreePreferences() {
  localStorage.setItem(OBJECT_TREE_KEY, JSON.stringify({
    folders: state.objectFolders,
    collapsed: state.collapsedObjectFolders,
  }));
}
const tehranDateTime = new Intl.DateTimeFormat("en-CA", {
  timeZone: TEHRAN,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
const tehranTick = new Intl.DateTimeFormat("en-GB", {
  timeZone: TEHRAN,
  month: "short",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
const tehranIndicatorLogTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: TEHRAN,
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
const tehranMonth = new Intl.DateTimeFormat("en-US", { timeZone: TEHRAN, month: "short" });
const fibPriceFormat = new Intl.NumberFormat("en-US", { minimumFractionDigits: 4, maximumFractionDigits: 4 });
function formatTehran(time, axis = false) {
  const date = new Date(Number(time) * 1000);
  return (axis ? tehranTick : tehranDateTime).format(date).replace(",", "");
}
function formatChartAxisTime(time, format = state.chartTimeFormat) {
  const date = new Date(Number(time) * 1000);
  const parts = tehranDateTime
    .formatToParts(date)
    .reduce((output, part) => ((output[part.type] = part.value), output), {});
  const hhmm = `${parts.hour}:${parts.minute}`;
  if (format === "time") return `${hhmm}:${parts.second}`;
  if (format === "numeric") return `${parts.day}/${parts.month} ${hhmm}`;
  if (format === "full")
    return `${parts.year}-${parts.month}-${parts.day} ${hhmm}:${parts.second}`;
  return `${parts.day} ${tehranMonth.format(date)} ${hhmm}`;
}
function parseTehranInput(value) {
  const m = value.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/,
  );
  if (!m) return NaN;
  return Math.floor(
    (Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) - 12600000) /
      1000,
  );
}
function inputFromTehran(time) {
  if (!Number.isFinite(Number(time))) {
    log.chart.warn("INVALID_TIME_FOR_TEHRAN_INPUT", { time });
    return "";
  }
  const parts = tehranDateTime
    .formatToParts(new Date(Number(time) * 1000))
    .reduce((o, p) => ((o[p.type] = p.value), o), {});
  if (!parts.year || !parts.month || !parts.day) {
    log.chart.error("TEHRAN_DATE_PARTS_MISSING", new Error("Date formatter returned incomplete parts"), { time, parts });
    return "";
  }
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
}

document.querySelector("#app").innerHTML = `<main class="app">
 <header class="topbar">
 <div class="topbar-scroll" role="group" aria-label="Workspace controls">
 <div class="topbar-left" data-workspace-group="chart-left"><button class="control symbol-control" id="symbolBtn" aria-label="Select symbol" aria-haspopup="dialog" aria-expanded="false">FXCM:USOIL ${materialIcon("expand_more")}</button><div class="divider"></div><div class="timeframes" aria-label="Pinned timeframes"></div></div>
 <div class="top-drawing-tools" data-workspace-group="drawing" aria-label="Drawing tools. Drag to reorder, or use Alt plus Left or Right Arrow."></div>
 <div class="top-actions"><button class="icon-btn" id="undoBtn" title="Undo" aria-label="Undo">${materialIcon("undo")}</button><button class="icon-btn" id="redoBtn" title="Redo" aria-label="Redo">${materialIcon("redo")}</button><button class="icon-btn" id="hideAllBtn" title="Hide drawings" aria-label="Hide drawings" aria-pressed="false">${materialIcon("visibility")}</button><div class="divider"></div><button class="icon-btn" id="screenshotBtn" title="Screenshot chart" aria-label="Screenshot chart"><span class="material-symbols-outlined">photo_camera</span></button><button class="icon-btn" id="reportBtn" title="Calculation report" aria-label="Calculation report">${icon("exportCandles", 17)}</button><button class="icon-btn" id="fullscreenBtn" title="Full screen" aria-label="Full screen">${materialIcon("fullscreen")}</button><button class="icon-btn" id="reloadIndicatorBtn" title="Project cache" aria-label="Project cache" aria-haspopup="dialog" aria-controls="indicatorCacheManager">${icon("database", 17)}</button><button class="icon-btn" id="gotoBtn" title="Go to date" aria-label="Go to date">${materialIcon("event")}</button></div></div></header>
 <section class="workspace"><aside class="leftbar" aria-label="Workspace navigation">${navigationItems.map(([name, label, id, disabled]) => `<button class="tool nav-item ${id === "chartNavBtn" ? "active" : ""}" id="${id}" data-label="${label}" title="${label}" aria-label="${label}"${disabled ? " disabled" : ""}>${["candleExportBtn", "cookingBtn"].includes(id) ? icon(name, 18) : materialIcon(name)}</button>`).join("")}</aside>
 <div class="chart-shell"><div id="chart" class="chart"></div><canvas id="draw" class="drawing-layer"></canvas><div class="chart-head"><div class="instrument"><span id="chartSymbol">—</span><span class="badge" id="chartTf">1m</span></div><div class="ohlc" aria-label="Open high low close"><span>O <b id="o">—</b></span><span>H <b id="h">—</b></span><span>L <b id="l">—</b></span><span>C <b id="c">—</b></span></div></div><div id="indicatorRangeHandles" class="indicator-range-handles hidden" aria-hidden="true"><div id="rangeFromGuide" class="range-guide from"></div><div id="rangeToGuide" class="range-guide to"></div><button id="rangeFromHandle" class="range-handle from" type="button" aria-label="Indicator range From"><span class="material-symbols-outlined range-handle-mark" aria-hidden="true">drag_handle</span><span class="range-handle-tip"></span></button><button id="rangeToHandle" class="range-handle to" type="button" aria-label="Indicator range To"><span class="material-symbols-outlined range-handle-mark" aria-hidden="true">drag_handle</span><span class="range-handle-tip"></span></button></div><div class="chart-nav-wrap"><button class="chart-nav-btn" id="navGoFirst" title="First candle" aria-label="First candle"><span class="material-symbols-outlined">keyboard_double_arrow_left</span></button><button class="chart-nav-btn" id="navGoLast" title="Last candle" aria-label="Last candle"><span class="material-symbols-outlined">keyboard_double_arrow_right</span></button></div><div id="loading" class="loading"><div class="loader-card"><div class="spinner"></div><div class="progress" id="progress">Loading market data...</div></div></div></div></section>
 <footer class="statusbar" aria-label="Workstation status">
  <div class="status-scroll">
   <div class="status-cluster status-runtime" aria-label="Runtime status">
     <button class="status-group status-state status-health" id="healthStatus" type="button" data-state="healthy" title="Application health"><i class="dot" aria-hidden="true"></i><b id="healthLabel">Healthy</b></button>
     <button class="status-group status-state status-indicator" id="indicatorStatusFooter" type="button" data-state="inactive" title="Open indicator settings" aria-label="Open indicator settings"><i class="dot" aria-hidden="true"></i><b>Indicator</b></button>
     <button class="status-group status-state status-cache" id="cacheStatusFooter" type="button" data-state="idle" title="Project cache" aria-label="Project cache" aria-haspopup="dialog" aria-controls="indicatorCacheManager"><i class="dot" aria-hidden="true"></i><b>Project cache</b></button>
     <button class="status-group status-state status-faraz" id="farazStatusFooter" type="button" data-state="inactive" title="Open FARAZ Exporter" aria-label="Open FARAZ Exporter"><i class="dot" aria-hidden="true"></i><b>FARAZ</b></button>
     <button class="status-group status-state status-realtime" id="realtimeStatusFooter" type="button" data-state="inactive" aria-label="Real-Time · Disabled"><i class="dot" aria-hidden="true"></i><b>Real-Time</b></button>
     <span class="status-group status-state status-live-calculation" id="liveCalculationStatusFooter" data-state="inactive" title="Live-Calculation is disabled"><i class="dot" aria-hidden="true"></i><b>Live-Calculation</b></span>
   </div>
   <span class="status-separator" aria-hidden="true"></span>
   <div class="status-cluster status-market" aria-label="Visible chart range">
     <span class="status-group status-data" title="Candle count for the selected chart timeframe"><span id="candleCount">0 candles</span></span>
     <button class="status-group status-range" id="copyRawFilename" type="button" aria-label="Copy complete RAW filename" title="Copy RAW filename" disabled><span>From <time id="chartFrom">—</time></span><span>To <time id="chartTo">—</time></span></button>
   </div>
   <span class="status-separator" aria-hidden="true"></span>
  </div>
   <button class="status-cluster status-clock" id="clock" type="button" aria-controls="marketClockPopup" aria-expanded="false"><time><span data-clock-date></span> <span data-clock-time></span></time></button>
 </footer></main>
 <div id="symbolMenu" class="popover symbol-menu hidden" role="dialog" aria-label="Local symbols"><header class="compact-symbol-heading"><h2>Local symbols</h2><button id="closeCompactSymbols" class="icon-btn" type="button" aria-label="Close local symbols">${icon("close", 20)}</button></header><div id="symbolList" role="list"></div></div>
 ${cacheManagerMarkup(icon)}
 <div id="gotoModal" class="modal-backdrop hidden"><div class="modal goto-dialog" role="dialog" aria-modal="true" aria-labelledby="gotoTitle"><div class="modal-title"><span id="gotoTitle">Go to date and time</span><button class="icon-btn modal-close" aria-label="Close">${icon("close")}</button></div><p>Jump to an exact candle in Tehran time.</p><div class="field"><label>Tehran date & time</label><button class="date-field" id="gotoPickerButton"><b id="gotoInputDisplay">Select date & time</b>${icon("calendar",16)}</button><input type="hidden" id="gotoInput"></div><div class="modal-actions"><button class="btn modal-close">Cancel</button><button class="btn primary" id="gotoApply">Go to candle</button></div></div></div>
 ${chartSettingsMarkup(icon)}<div id="toast" class="toast hidden" aria-atomic="true"><span id="toastIcon" class="toast-icon" aria-hidden="true"></span><span class="toast-copy"><strong id="toastTitle"></strong><span id="toastMessage"></span></span><button id="toastClose" type="button" aria-label="Close notification">${icon("close", 16)}</button><i class="toast-progress" aria-hidden="true"></i></div><div id="errorLogModal" class="modal-backdrop error-log-backdrop hidden"><section class="modal error-log-dialog" role="dialog" aria-modal="true" aria-labelledby="errorLogTitle"><header class="modal-title"><div><strong id="errorLogTitle">Error log</strong><small id="errorLogSummary">No errors recorded</small></div><button id="closeErrorLog" class="icon-btn" type="button" aria-label="Close error log">${icon("close", 18)}</button></header><div id="errorLogList" class="error-log-list"></div><footer class="modal-actions"><button id="clearErrorLogs" class="icon-btn" type="button" title="Clear all errors" aria-label="Clear all errors"><span class="material-symbols-outlined">delete_sweep</span></button><button id="copyErrorLogs" class="icon-btn" type="button" title="Copy all errors" aria-label="Copy all errors"><span class="material-symbols-outlined">content_copy</span></button></footer></section></div>`;

document.querySelector("#app").insertAdjacentHTML("afterend", `<div id="cutCandlesModal" class="modal-backdrop hidden"><section class="modal cut-candles-dialog" role="dialog" aria-modal="true" aria-labelledby="cutCandlesTitle"><header class="modal-title"><strong id="cutCandlesTitle">Cut candle range</strong><button id="closeCutCandles" class="icon-btn modal-close" type="button" aria-label="Close cut options">${icon("close", 18)}</button></header><p id="cutCandlesDescription">Choose how to persist the selected inclusive candle range.</p><div class="cut-candles-options" role="radiogroup" aria-label="Cut destination"><label class="cut-candles-option"><input type="radio" name="cutCandlesMode" value="replace" checked><span><strong>Cut current file</strong><small>Keep this chart ID and its drawings.</small></span></label><label class="cut-candles-option"><input type="radio" name="cutCandlesMode" value="new"><span><strong>Create a new file</strong><small>Use a new chart ID without copying drawings.</small></span></label></div><footer class="modal-actions"><button id="cancelCutCandles" class="btn" type="button">Cancel</button><button id="confirmCutCandles" class="btn primary" type="button">Cut range</button></footer></section></div>`);
document.querySelector("#app").insertAdjacentHTML("afterend", `<div id="chartTransferModal" class="modal-backdrop hidden"><section class="modal chart-transfer-dialog" role="dialog" aria-modal="true" aria-labelledby="chartTransferTitle" aria-describedby="chartTransferDescription"><header class="modal-title"><div class="transfer-heading"><span class="transfer-heading-icon">${icon("importExport", 20)}</span><strong id="chartTransferTitle">Import / Export</strong></div><button id="closeChartTransfer" class="icon-btn modal-close" type="button" aria-label="Close Import / Export">${icon("close", 18)}</button></header><p id="chartTransferDescription">Move the current chart's RAW data and drawings between computers using one folder.</p><div class="chart-transfer-options"><button id="exportChartTransfer" class="chart-transfer-option" type="button"><span class="chart-transfer-option-icon">${icon("download", 21)}</span><span><strong>Export current chart</strong><small>Save RAW, metadata, and drawings to a new folder.</small></span>${icon("chevron", 17)}</button><button id="importChartTransfer" class="chart-transfer-option" type="button"><span class="chart-transfer-option-icon">${icon("folder", 21)}</span><span><strong>Import chart folder</strong><small>Add an exported chart to this workstation and load its drawings.</small></span>${icon("chevron", 17)}</button></div><p id="chartTransferStatus" class="chart-transfer-status" aria-live="polite"></p><footer class="modal-actions"><button id="cancelChartTransfer" class="btn" type="button">Cancel</button></footer></section></div>`);

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
$(".status-market")?.insertAdjacentHTML("beforeend", `<span class="status-group status-chart-id" title="Stable chart ID">ID <b id="chartIdFooter">NULL</b></span>`);
for (const [selector, label, iconName, variant] of [
  ["#clearErrorLogs", "Clear", "delete_sweep", "danger"],
  ["#copyErrorLogs", "Copy", "content_copy", "primary"],
]) {
  const action = $(selector);
  if (!action) continue;
  action.className = `btn error-log-action ${variant}`;
  action.innerHTML = `${materialIcon(iconName)}<span>${label}</span>`;
}
const captureFeedback = createCaptureFeedback();
$(".top-actions").dataset.workspaceGroup = "chart-actions";
$(".status-runtime").dataset.workspaceGroup = "runtime";
$(".status-market").dataset.workspaceGroup = "market";
$("#clock").dataset.workspaceGroup = "clock";
$(".topbar-scroll").insertAdjacentHTML(
  "beforeend",
  '<div class="workspace-header-slot" data-workspace-group="workspace" hidden aria-hidden="true"></div>',
);
const appRoot = $(".app");
const compactWorkstation = mountCompactWorkstation(appRoot, { icon });
const compactChartLayout = window.matchMedia(compactWorkstationQuery);
function replaceMaterialIcons(root = document) {
  root.querySelectorAll?.(".material-symbols-outlined").forEach((element) => {
    const wrapper = document.createElement("template");
    wrapper.innerHTML = materialIcon(element.textContent.trim());
    const replacement = wrapper.content.firstElementChild;
    for (const className of element.classList) {
      if (className !== "material-symbols-outlined") replacement.classList.add(className);
    }
    element.replaceWith(replacement);
  });
}
replaceMaterialIcons(appRoot);
new MutationObserver((records) => {
  for (const record of records) {
    for (const node of record.addedNodes) {
      if (node.nodeType === Node.ELEMENT_NODE) replaceMaterialIcons(node);
    }
  }
}).observe(appRoot, { childList: true, subtree: true });
for (const id of ["indicatorBtn", "objectTreeBtn", "settingsNavBtn", "historyBtn"]) {
  const control = $(`#${id}`);
  if (control) control.dataset.workspaceGroup = "chart-actions";
}
const chartTransferTrigger = $("#chartTransferBtn");
if (chartTransferTrigger) {
  chartTransferTrigger.setAttribute("aria-haspopup", "dialog");
  chartTransferTrigger.setAttribute("aria-expanded", "false");
}
function persistWorkspaceRefresh(workspace = appRoot.dataset.workspace || "chart") {
  try {
    localStorage.setItem(WORKSPACE_REFRESH_KEY, JSON.stringify({
      workspace,
      fileId: state.file?.id || storedWorkspaceRefresh.fileId || null,
      timeframe: state.tf,
    }));
  } catch {}
}
function persistChartTabUrl(item = state.file) {
  if (!item?.chartId) return;
  const next = chartTabUrl(window.location.href, { chartId: item.chartId, timeframe: state.tf });
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (next !== current) window.history.replaceState(window.history.state, "", next);
}
let workspaceNavigated = false;
function setWorkspaceState(name, { persist = true, history = "replace" } = {}) {
  const topbar = $(".topbar");
  const scrollLeft = topbar.scrollLeft;
  applyWorkspaceState(appRoot, name);
  compactWorkstation.close({ focus: name !== "fullscreen-chart" });
  if (persist && name !== "fullscreen-chart") {
    workspaceNavigated = true;
    persistWorkspaceRefresh(name);
    let next = workspaceTabUrl(window.location.href, name);
    if (["chart", "cooking"].includes(name) && history === "push" && state.file?.chartId) {
      next = chartTabUrl(next, { chartId: state.file.chartId, timeframe: state.tf });
    }
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (next !== current) window.history[history === "push" ? "pushState" : "replaceState"](window.history.state, "", next);
  }
  requestAnimationFrame(() => {
    topbar.scrollLeft = Math.min(scrollLeft, Math.max(0, topbar.scrollWidth - topbar.clientWidth));
  });
}
setWorkspaceState("chart", { persist: false });
$(".topbar").addEventListener("focusin", (event) => {
  if (window.matchMedia(compactWorkstationQuery).matches) {
    event.target?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }
});
$(".top-actions")?.insertAdjacentHTML("afterbegin", `<button class="icon-btn" id="applyIndicatorRangeBtn" title="Calculate indicator for selected range" aria-label="Calculate indicator for selected range">${materialIcon("play_arrow")}</button>`);
$(".top-actions")?.insertAdjacentHTML("afterbegin", `<button class="icon-btn" id="cutCandlesBtn" title="Cut candles" aria-label="Cut candles">${materialIcon("content_cut")}</button>`);
$("#cutCandlesBtn")?.insertAdjacentHTML("beforebegin", `<button class="icon-btn price-alert-status" type="button" id="priceAlertStatusBtn" aria-label="Price alerts" aria-haspopup="dialog" aria-controls="priceAlertList priceAlertSettings" aria-expanded="false">${icon("ringingBell", 21)}</button><button class="icon-btn" type="button" id="realtimeChartBtn"></button><span class="divider price-alert-divider" aria-hidden="true"></span>`);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[character]);
function errorLogText() {
  return runtimeErrors.map((entry) => {
    const { scope, time, level, event, error, stack, recordedAt, ...details } = entry;
    return [
      `[${formatSystemDateTime(recordedAt)}] ${scope} • ${level} • ${event}`,
      error ? `Error: ${error}` : "",
      Object.keys(details).length ? `Details: ${JSON.stringify(details, null, 2)}` : "",
      stack ? `Stack:\n${stack}` : "",
    ].filter(Boolean).join("\n");
  }).join("\n\n────────────────────────────────\n\n");
}
async function copyTextToClipboard(text) {
  if (window.isSecureContext && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // A browser can expose Clipboard API but still deny it; the selection
      // fallback below keeps Copy usable over the workstation's HTTP LAN URL.
    }
  }

  const selection = document.createElement("textarea");
  selection.value = text;
  selection.setAttribute("readonly", "");
  selection.setAttribute("aria-hidden", "true");
  selection.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
  document.body.append(selection);
  selection.select();
  selection.setSelectionRange(0, selection.value.length);
  const copied = document.execCommand?.("copy");
  selection.remove();
  if (!copied) throw new Error("Browser denied clipboard access.");
}
function renderErrorLog() {
  const list = $("#errorLogList");
  $("#errorLogSummary").textContent = runtimeErrors.length
    ? `${runtimeErrors.length} recorded diagnostics${journalUnavailable ? " · storage unavailable" : ""}`
    : journalUnavailable ? "Error journal is unavailable" : "No errors recorded";
  list.innerHTML = runtimeErrors.length ? runtimeErrors.map((entry) => {
    const { scope, level, event, error, stack, recordedAt, time, ...details } = entry;
    const detailText = Object.keys(details).length ? JSON.stringify(details, null, 2) : "No additional details.";
    return `<article class="error-log-entry" data-level="${escapeHtml(level)}"><header><span>${escapeHtml(level)} · ${escapeHtml(scope)}</span><time>${escapeHtml(formatSystemDateTime(recordedAt))}</time></header><strong>${escapeHtml(humanizeEvent(event))}</strong>${error ? `<p>${escapeHtml(error)}</p>` : ""}<pre>${escapeHtml(detailText)}${stack ? `\n\n${escapeHtml(stack)}` : ""}</pre></article>`;
  }).join("") : '<div class="error-log-empty">No application errors have been recorded.</div>';
}
function persistWorkspacePanel(panel) {
  const next = workspacePanelUrl(window.location.href, panel);
  if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
    window.history.replaceState(window.history.state, "", next);
  }
}
function closeErrorLog() {
  $("#errorLogModal").classList.add("hidden");
  if (workspacePanel(window.location.href) === "errors") persistWorkspacePanel(null);
}
function openErrorLog() {
  renderErrorLog();
  $("#errorLogModal").classList.remove("hidden");
  persistWorkspacePanel("errors");
  void reloadErrorJournal();
}
$("#healthStatus").onclick = openErrorLog;
$("#closeErrorLog").onclick = closeErrorLog;
$("#errorLogModal").onclick = (event) => { if (event.target === $("#errorLogModal")) closeErrorLog(); };
$("#clearErrorLogs").onclick = async () => {
  try {
    await errorJournal.clear();
    journalUnavailable = false;
    refreshRuntimeHealth();
    renderErrorLog();
    toast("Error log cleared", "success");
  } catch (error) {
    reportJournalFailure(error);
    toast("Could not clear the error log", "error");
  }
};
window.addEventListener("online", reloadErrorJournal);
window.addEventListener("focus", reloadErrorJournal);
void reloadErrorJournal();
$("#copyErrorLogs").onclick = async () => {
  const text = errorLogText();
  if (!text) return toast("No errors to copy", "info");
  try {
    await copyTextToClipboard(text);
    toast("Error log copied", "success");
  } catch (error) {
    log.chart.error("ERROR_LOG_COPY_FAILED", error);
    toast("Unable to copy the error log", "error");
  }
};
refreshRuntimeHealth();
function renderDrawingToolbar(focusTool) {
  const toolbar = $(".top-drawing-tools");
  if (!toolbar) return;
  const reorderEnabled = !window.matchMedia(compactWorkstationQuery).matches;
  toolbar.innerHTML = drawingTools.map((id) => {
    const label = drawingToolById.get(id);
    const reorderHint = reorderEnabled ? ". Drag to reorder; Alt plus Left or Right Arrow also reorders." : "";
    return `<button class="tool ${state.tool === id ? "active" : ""}" type="button" draggable="${reorderEnabled}" data-tool="${id}" data-drawing-tool="${id}" data-label="${label}" title="${label}" aria-label="${label}${reorderHint}" aria-pressed="${state.tool === id}">${stitchDrawingIcon(id)}</button>`;
  }).join("");
  if (focusTool) toolbar.querySelector(`[data-drawing-tool="${focusTool}"]`)?.focus();
}
renderDrawingToolbar();
const WIDTH_LEVELS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3];
function widthLevelOptions(defaultPx) {
  const closestLevel = WIDTH_LEVELS.reduce(
    (best, value, index) =>
      Math.abs(value - defaultPx) < Math.abs(WIDTH_LEVELS[best] - defaultPx) ? index : best,
    0,
  );
  return WIDTH_LEVELS.map(
    (value, index) =>
      `<option value="${value}"${index === closestLevel ? " selected" : ""}>${value}</option>`,
  ).join("");
}
function widthRow(id, label, defaultPx) {
  return `<div class="setting-row style-width-row"><label for="${id}">${label}</label><select id="${id}">${widthLevelOptions(defaultPx)}</select></div>`;
}
function lineStyleRow(id, defaultValue) {
  return `<div class="setting-row"><label>Line style</label><select id="${id}"><option value="solid"${defaultValue === "solid" ? " selected" : ""}>Solid</option><option value="dash"${defaultValue === "dash" ? " selected" : ""}>Dashed</option><option value="dot"${defaultValue === "dot" ? " selected" : ""}>Dotted</option></select></div>`;
}
function fontSizeRow(id, label, defaultPx) {
  return `<label class="range-label"><span>${label} <b id="${id}Value">${defaultPx}px</b></span><input id="${id}" type="range" min="8" max="32" value="${defaultPx}"></label>`;
}
function rangeRow(id, label, min, max, defaultValue, unit = "") {
  return `<label class="range-label"><span>${label} <b id="${id}Value">${defaultValue}${unit}</b></span><input id="${id}" type="range" min="${min}" max="${max}" value="${defaultValue}"></label>`;
}
function swatchRow(entries) {
  return `<div class="style-grid">${entries
    .map(([id, label, , value]) => `<label>${label}<input id="${id}" type="color" aria-label="${label}" value="${value}"></label>`)
    .join("")}</div>`;
}
function styleModule(key, title, rows) {
  const fields = rows.join("");
  const ids = [...fields.matchAll(/<(?:input|select) id="([^"]+)"/g)].map(([, id]) => id);
  const bodyId = `indicator-style-${key}`;
  return `<section class="style-module" data-style-module="${key}">
    <header class="style-module-header">
      <button type="button" class="style-module-toggle" aria-expanded="true" aria-controls="${bodyId}"><strong>${title}</strong>${icon("chevron", 14)}</button>
      <button type="button" class="style-reset-btn" data-style-reset="${ids.join(",")}" aria-label="Reset ${title}">${icon("refresh", 14)}</button>
    </header><div class="style-module-body" id="${bodyId}">${fields}</div></section>`;
}
function styleColors(...entries) {
  return swatchRow(entries.map(([id, label, value = indicatorDisplayDefaults[id]]) => [id, label, "color", value]));
}
function styleWeight(id, value = indicatorDisplayDefaults[id]) {
  const options = [[300, "Light"], [400, "Regular"], [500, "Medium"], [600, "Semibold"], [700, "Bold"]];
  return `<div class="setting-row"><label for="${id}">Font weight</label><select id="${id}">${options.map(([weight, name]) =>
    `<option value="${weight}"${weight === value ? " selected" : ""}>${name}</option>`).join("")}</select></div>`;
}
function optionalSizeRow(id) {
  const sizes = Array.from({ length: 27 }, (_, index) => index + 6);
  return `<div class="setting-row"><label for="${id}">Font size</label><select id="${id}"><option value="0">Auto</option>${sizes.map(value =>
    `<option value="${value}">${value}px</option>`).join("")}</select></div>`;
}
function lineAppearance(prefix, color, width, pattern, opacity = 100) {
  return [styleColors([`${prefix}Color`, "Line color", color]), widthRow(`${prefix}Width`, "Line width", width),
    lineStyleRow(`${prefix}LineStyle`, pattern), rangeRow(`${prefix}Opacity`, "Line opacity", 0, 100, opacity, "%")];
}
function zoneAppearance(prefix, fill, border) {
  return [styleColors([`${prefix}Fill`, "Fill", fill], [`${prefix}Border`, "Border", border]),
    rangeRow(`${prefix}Opacity`, "Fill opacity", 0, 100, 20, "%"),
    rangeRow(`${prefix}BorderOpacity`, "Border opacity", 0, 100, 100, "%"),
    widthRow(`${prefix}Width`, "Border width", .25), lineStyleRow(`${prefix}LineStyle`, "solid")];
}
function markerAppearance(prefix) {
  return [fontSizeRow(`${prefix}Size`, "Font size", INDICATOR_MARKER_DEFAULTS[`${prefix}Size`]),
    styleWeight(`${prefix}Weight`), rangeRow(`${prefix}Gap`, "Distance from candle", 0, 48, 12, "px")];
}
const indicatorLayerGroups = [
  { id: "foundation", title: "Foundation", rows: [
    ["reactionVisible", "Reaction"], ["blueLineEnabled", "Blue Line"], ["aVisible", "A"],
    ["sVisible", "S"], ["eVisible", "E"], ["eStopVisible", "E stop line", false],
    ["orderVisible", "Order reaction"], ["orderStopVisible", "Order stop"],
    ["foundationTfVisible", "Foundation T/F label"],
    ["foundationStarsVisible", "Repetition stars (*)"], ["foundationXVisible", "Repetition X"],
  ] },
  { id: "secondary", title: "Secondary", rows: [
    ["stopAllVisible", "StopAll"], ["secondaryTfVisible", "Secondary T/F label"],
    ["secondaryNaVisible", "N/A label"],
  ] },
  { id: "primary", title: "PH-PL", rows: [
    ["phGroupVisible", "PH", true, "Marker and label"], ["plGroupVisible", "PL", true, "Marker and label"],
    ["extendedPrimaryVisible", "E +n", false],
    ["mblGroupVisible", "MBL", true, "Line and label"], ["primaryTfVisible", "Third T/F label"],
    ["trendLineVisible", "Change market line", true, "Line and timestamp"],
  ] },
  { id: "positions", title: "Positions", groups: POSITION_VISIBILITY_GROUPS.map(([label, types]) => ({
    label, rows: types.map(type => [positionVisibilityKey(type), type, false]),
  })) },
  { id: "liquidity", title: "Liquidity", rows: [
    ["liquidityActiveVisible", "Active liquidity"],
    ["liquidityCollectedVisible", "Collected liquidity", false],
    ["liquidityRepeatedVisible", "Repeated F liquidity", false],
  ] },
];
const indicatorDisplayDefaults = {
  ...Object.fromEntries(indicatorLayerGroups.flatMap(({ rows, groups }) =>
    (rows || groups.flatMap(group => group.rows)).map(([id, , checked = true]) => [id, checked]))),
  ...Object.fromEntries(Object.entries(PRIMARY_VISUAL_DEFAULTS).filter(([id]) => !id.endsWith("Visible"))),
  ...initialVerdictLabels.TRUE_FALSE_VISUAL_DEFAULTS,
  ...TREND_VISUAL_DEFAULTS,
  bullBorderOpacity: 100, bearBorderOpacity: 100, orderBorderOpacity: 100, stopAllBorderOpacity: 100,
  eStopOpacity: 100, orderStopOpacity: 100, stopAllLineStyle: "solid", stopAllLabelColor: "#ff9800", stopAllWeight: 600,
  aWeight: 500, sWeight: 500, eWeight: 600,
  ...Object.fromEntries(["active", "collected", "repeated"].flatMap(kind => {
    const prefix = `liquidity${kind[0].toUpperCase()}${kind.slice(1)}`;
    return [[`${prefix}Color`, "#b8b8b8"], [`${prefix}Width`, .5], [`${prefix}LineStyle`, "solid"],
      [`${prefix}Opacity`, 100], [`${prefix}LabelSize`, 0], [`${prefix}LabelColor`, "#b8b8b8"], [`${prefix}LabelWeight`, 500]];
  })),
  positionEntryColor: "#2962ff", positionTargetColor: "#089981", positionStopColor: "#f23645",
  positionWidth: .5, positionLineStyle: "dash", positionOpacity: 10, positionLabelColor: "#171a21",
  positionLabelSize: 10, positionLabelWeight: 500, positionLabelBackground: "#ffffff",
  positionBreakoutColor: "#6d28d9", positionBreakoutWidth: 1, positionBreakoutLineStyle: "dash", positionBreakoutOpacity: 100,
};
function indicatorSettingsGroup(tab, key, body) {
  const group = indicatorLayerGroups.find(({ id }) => id === key);
  const bodyId = `indicator-${tab}-${key}`;
  return `<section class="style-group" data-style-group="${key}"><button type="button" class="style-group-header" aria-controls="${bodyId}" aria-expanded="true"><strong>${group.title}</strong><span class="style-group-chevron">${icon("chevron", 16)}</span></button><div id="${bodyId}" class="style-group-body">${body}</div></section>`;
}
function indicatorLayerRows(rows) {
  return rows.map(([key, title, checked = true, description]) => `<label class="module-row"><span><b>${title}</b>${description ? `<small>${description}</small>` : ""}</span><input id="${key}" class="module-toggle-input" type="checkbox" aria-label="Toggle ${title}"${checked ? " checked" : ""}><span class="module-toggle" aria-hidden="true"></span></label>`).join("");
}
function verdictAppearance(prefix, title) {
  return styleModule(`${prefix}-verdict`, title, [
    styleColors([`${prefix}TfTrueColor`, "T"], [`${prefix}TfFalseColor`, "F"], [`${prefix}TfNaColor`, "N/A"]),
    optionalSizeRow(`${prefix}TfSize`), styleWeight(`${prefix}TfWeight`),
    rangeRow(`${prefix}TfGap`, "Distance from marker", 0, 16, 3, "px"),
  ]);
}
function repetitionAppearance(prefix, title) {
  return styleModule(prefix, title, [styleColors([`${prefix}Color`, "Text color"]),
    optionalSizeRow(`${prefix}Size`), styleWeight(`${prefix}Weight`)]);
}
function liquidityAppearance(kind, title) {
  const prefix = `liquidity${kind}`;
  return styleModule(`liquidity-${kind.toLowerCase()}`, title, [
    ...lineAppearance(prefix, indicatorDisplayDefaults[`${prefix}Color`], .5, "solid"),
    styleColors([`${prefix}LabelColor`, "Label color"]), optionalSizeRow(`${prefix}LabelSize`), styleWeight(`${prefix}LabelWeight`),
  ]);
}
document.body.insertAdjacentHTML(
  "beforeend",
  `<div id="drawingToolbar" class="drawing-toolbar hidden"><span class="toolbar-grip">⋮⋮</span><input id="objectText" class="object-text hidden" type="text" maxlength="24" aria-label="Object text"><select id="objectSize" class="object-size hidden" aria-label="Text size"><option>9</option><option>11</option><option>13</option><option>14</option><option>16</option></select><input id="strokeColor" type="color" value="#2962ff" title="Line color" aria-label="Line color and opacity"><input id="fillColor" type="color" value="#2962ff" title="Fill color" aria-label="Fill color and opacity"><select id="lineWidth" title="Line width"><option value="0.5">0.5</option><option value="0.75">0.75</option><option value="1">1</option><option value="2">2</option></select><select id="lineStyle" title="Line style"><option value="solid">Solid</option><option value="dash">Dashed</option><option value="dot">Dotted</option></select><label class="opacity-control hidden"><span>Opacity</span><input id="fillOpacity" type="range" min="0" max="1" step="0.01" value="0.1"></label><div id="rrLevelControls" class="drawing-step-controls hidden" role="group" aria-label="Risk-reward levels"><button id="rrRemoveLevels" type="button" title="Remove 5 risk-reward levels" aria-label="Remove 5 risk-reward levels">−5</button><output id="rrLevelCount" aria-label="Risk-reward level count">10 R</output><button id="rrAddLevels" type="button" title="Add 5 risk-reward levels" aria-label="Add 5 risk-reward levels">+5</button></div><button id="lockDrawing" title="Lock" aria-label="Lock drawing">${icon("lock", 18)}</button><button id="copyDrawing" title="Duplicate" aria-label="Duplicate drawing">${icon("copy", 18)}</button><button id="deleteDrawing" class="danger" title="Delete" aria-label="Delete drawing">${icon("trash", 18)}</button></div>`,
);
$("#lockDrawing").insertAdjacentHTML("beforebegin", `<span id="positionLevels" class="position-levels hidden"><label>Target<input id="positionTarget" type="number" step="any" aria-label="Position target price"></label><label>Stop<input id="positionStop" type="number" step="any" aria-label="Position stop price"></label><label>Bars<input id="positionBars" type="number" min="0.001" step="any" aria-label="Position width in candles"></label></span>`);
$("#lockDrawing").insertAdjacentHTML("beforebegin", `<div id="liquidityLengthControls" class="drawing-step-controls hidden" role="group" aria-label="Liquidity line length"><button id="shortenLiquidity" type="button" title="Shorten liquidity line by 200 candles" aria-label="Shorten liquidity line by 200 candles">−200</button><button id="extendLiquidity" type="button" title="Extend liquidity line by 200 candles" aria-label="Extend liquidity line by 200 candles">+200</button></div>`);
$("#copyDrawing").insertAdjacentHTML("beforeend", '<span class="duplicate-label">Duplicate</span>');
const DEFAULT_CANDLE_SPACING = 8;
const chart = createChart($("#chart"), {
  layout: {
    background: { color: "#ffffff" },
    textColor: "#5f636e",
    fontSize: 10,
    attributionLogo: false,
    fontFamily:
      'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif',
  },
  grid: { vertLines: { visible: false }, horzLines: { visible: false } },
  crosshair: {
    mode: CrosshairMode.Normal,
    vertLine: {
      color: "#9598a1",
      width: 1,
      style: 3,
      labelBackgroundColor: "#2962ff",
    },
    horzLine: {
      color: "#9598a1",
      width: 1,
      style: 3,
      labelBackgroundColor: "#2962ff",
    },
  },
  rightPriceScale: {
    borderColor: "#e4e7ed",
    scaleMargins: { top: 0.12, bottom: 0.1 },
  },
  timeScale: {
    borderColor: "#e4e7ed",
    timeVisible: true,
    secondsVisible: true,
    rightOffset: 8,
    barSpacing: DEFAULT_CANDLE_SPACING,
    minBarSpacing: MIN_SAFE_BAR_SPACING,
    enableConflation: true,
    precomputeConflationOnInit: true,
  },
  handleScroll: {
    mouseWheel: true,
    pressedMouseMove: true,
    horzTouchDrag: true,
    vertTouchDrag: true,
  },
  handleScale: { axisPressedMouseMove: true, mouseWheel: true, pinch: true },
  kineticScroll: { mouse: true, touch: true },
  localization: { locale: "en-US" },
});
const series = chart.addSeries(CandlestickSeries, {
  upColor: "#089981",
  downColor: "#f23645",
  borderUpColor: "#089981",
  borderDownColor: "#f23645",
  wickUpColor: "#089981",
  wickDownColor: "#f23645",
  priceLineVisible: false,
  lastValueVisible: false,
});
const lastPriceLabel = series.createPriceLine({ price: 0, lineVisible: false, axisLabelVisible: false });
let chartSettings = normalizeChartSettings(workspacePreferences.get(chartSettingsPreference, readChartSettings()));
let resettingAppliedSettings = false;
const crosshairLineStyles = { solid: 0, dash: 2, dot: 1 };

function nativeCrosshairLine() {
  return { visible: chartSettings.crosshair, labelVisible: chartSettings.crosshair,
    color: chartSettings.crosshairColor, labelBackgroundColor: chartSettings.crosshairLabelColor,
    width: chartSettings.crosshairWidth, style: crosshairLineStyles[chartSettings.crosshairStyle] };
}

function applyChartSettings(persist = true) {
  state.theme = "light";
  applyInterfaceScale(chartSettings.zoom);
  document.documentElement.dataset.theme = "light";
  state.chartTimeFormat = chartSettings.timeFormat;
  chart.applyOptions({
    layout: {
      background: { color: chartSettings.backgroundColor },
      textColor: chartSettings.axisTextColor,
      fontSize: chartSettings.axisFontSize,
      fontFamily:
        'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif',
    },
    grid: {
      vertLines: { visible: chartSettings.gridVisible, color: chartSettings.gridColor },
      horzLines: { visible: chartSettings.gridVisible, color: chartSettings.gridColor },
    },
    crosshair: {
      mode: !chartSettings.crosshair ? CrosshairMode.Hidden
        : chartSettings.crosshairMode === "magnet" ? CrosshairMode.Magnet : CrosshairMode.Normal,
      vertLine: nativeCrosshairLine(),
      horzLine: nativeCrosshairLine(),
    },
    localization: { timeFormatter: time => formatChartAxisTime(time, chartSettings.labelTimeFormat) },
    rightPriceScale: {
      borderVisible: chartSettings.priceBorder,
      borderColor: "#e4e7ed",
    },
    timeScale: {
      borderVisible: chartSettings.timeBorder,
      borderColor: "#e4e7ed",
      minBarSpacing: MIN_SAFE_BAR_SPACING,
      tickMarkFormatter: (time) => formatChartAxisTime(time),
    },
  });
  series.applyOptions({
    upColor: chartSettings.upColor,
    downColor: chartSettings.downColor,
    borderUpColor: chartSettings.upColor,
    borderDownColor: chartSettings.downColor,
    wickUpColor: chartSettings.wickUpColor,
    wickDownColor: chartSettings.wickDownColor,
    priceFormat: { type: "price", precision: chartSettings.priceDecimals, minMove: 10 ** -chartSettings.priceDecimals },
    priceLineVisible: false,
    lastValueVisible: false,
  });
  syncLastPriceLabel();
  setOHLC(state.data.at(-1));
  const watermark = $("#chartWatermark");
  if (watermark) {
    watermark.textContent = state.file ? parseName(state.file) : "QG";
    watermark.classList.toggle("hidden", !chartSettings.watermark);
  }
  if (persist) {
    workspacePreferences.set(chartSettingsPreference, chartSettings);
    try { localStorage.setItem(CHART_SETTINGS_KEY, JSON.stringify(chartSettings)); } catch {}
  }
  requestAnimationFrame(drawAll);
}
document.body.insertAdjacentHTML(
  "beforeend",
  `<aside id="objectTree" class="object-tree hidden"><header><div><strong>Object Tree</strong><small id="objectCount">0 objects</small></div><div class="tree-header-actions"><button id="newObjectFolder" title="New folder" aria-label="New folder">${icon("folder", 17)}${icon("plus", 12)}</button><button id="closeObjectTree" title="Close object tree" aria-label="Close object tree">${icon("close", 18)}</button></div></header><div class="object-search searchbox">${icon("search", 15)}<input id="objectSearch" placeholder="Search objects" aria-label="Search objects"></div><div id="objectList" class="object-list" aria-label="Object tree"></div><footer><button id="lockAllObjects" title="Lock selected, or all when no objects are selected">${icon("lock", 15)}<span>Lock all</span></button><button id="deleteAllObjects" class="danger" title="Delete selected, or all when no objects are selected">${icon("trash", 15)}<span>Delete all</span></button></footer></aside>`,
);
chartSettings.watermark = false;
document.body.insertAdjacentHTML(
  "beforeend",
  '<div id="indicatorModal" class="indicator-backdrop hidden"></div>',
);
$("#indicatorModal").innerHTML = `
<section class="indicator-panel" role="dialog" aria-modal="true" aria-labelledby="indicatorTitle">
  <header class="indicator-header"><div class="indicator-heading"><strong id="indicatorTitle">QG Indicator</strong></div><label class="master-switch" title="Enable indicator"><input id="indicatorEnabled" type="checkbox"><span></span></label><button id="closeIndicator" class="indicator-close" aria-label="Close">${icon("close", 18)}</button></header>
  <nav class="indicator-tabs"><button class="active" data-indicator-tab="inputs">Configure</button><button data-indicator-tab="style">Appearance</button><button data-indicator-tab="info">Activity <span id="infoBadge">0</span></button></nav>
  <div class="indicator-body"></div>
  <footer><div id="indicatorStatus"><i></i><span>Indicator is disabled</span></div><button id="cancelIndicator">Close</button><button id="applyIndicator" class="primary">Apply & calculate</button></footer>
  <div id="indicatorLoading" class="indicator-loading hidden" role="dialog" aria-modal="true" aria-labelledby="calculationTitle"><section class="calculation-card"><header class="progress-header"><strong id="calculationTitle">Calculation in progress</strong><span id="calculationPercent">0%</span><button id="cancelIndicatorCalculation" type="button" aria-label="Cancel calculation" title="Cancel calculation">${icon("close", 16)}<span>Cancel</span></button></header><div class="calculation-overview"><p id="calculationStage">Connecting to the calculation</p><div class="calculation-track" role="progressbar" aria-label="Calculation progress" aria-valuenow="0"><i id="calculationBar"></i></div><div class="calculation-summary"><span id="calculationRemaining">Preparing stages</span><time id="calculationElapsed">Elapsed 0.0s</time></div></div><div class="calculation-scroll-region" tabindex="0" aria-label="Calculation stages"><section class="calculation-stage-wrap"><header><strong>Processing stages</strong><span id="calculationStageCount">0 stages</span></header><ol id="calculationSteps" aria-label="Calculation stages"></ol></section></div></section></div>
  <div id="dateTimePicker" class="datetime-picker hidden"><div class="picker-card"><header><div><strong id="pickerTitle">Select date & time</strong><small>Asia/Tehran</small></div><button id="pickerClose" aria-label="Close">${icon("close", 17)}</button></header><section class="calendar-section"><div class="picker-value-row"><span id="pickerDateValue"></span></div><div class="month-nav"><strong id="pickerMonth"></strong><div><button id="pickerPrev" aria-label="Previous month">‹</button><button id="pickerNext" aria-label="Next month">›</button></div></div><div class="weekday-row"><span>Mo</span><span>Tu</span><span>We</span><span>Th</span><span>Fr</span><span>Sa</span><span>Su</span></div><div id="pickerDays" class="picker-days"></div></section><section class="time-section" aria-label="Time"><div class="time-selects"><label><span>Hour</span><select id="pickerHour" aria-label="Hour">${Array.from({ length: 24 }, (_, i) => `<option value="${String(i).padStart(2, "0")}">${String(i).padStart(2, "0")}</option>`).join("")}</select></label><label><span>Minute</span><select id="pickerMinute" aria-label="Minute">${Array.from({ length: 60 }, (_, i) => `<option value="${String(i).padStart(2, "0")}">${String(i).padStart(2, "0")}</option>`).join("")}</select></label><label><span>Second</span><select id="pickerSecond" aria-label="Second">${Array.from({ length: 60 }, (_, i) => `<option value="${String(i).padStart(2, "0")}">${String(i).padStart(2, "0")}</option>`).join("")}</select></label></div></section><footer><button id="pickerToday">Today</button><span></span><button id="pickerCancel">Cancel</button><button id="pickerSave" class="primary">Apply</button></footer></div></div>
</section>`;
// Shared FARAZ-style picker is used by indicator ranges and Go To.
// These dialogs must live at the document root.  Keeping them inside the
// resizable/pinnable side panel makes fixed positioning relative to that panel
// in some browser layouts, which can clip the calculation card at the viewport
// edge instead of centering it.
document.body.append($("#dateTimePicker"), $("#indicatorLoading"));
$(".picker-card").setAttribute("role", "dialog");
$(".picker-card").setAttribute("aria-modal", "false");
$(".picker-card").setAttribute("aria-labelledby", "pickerTitle");
$("#indicatorModal .indicator-header").insertAdjacentHTML(
  "beforeend",
  `<button id="pinIndicatorPanel" class="panel-pin" type="button" title="Pin panel" aria-label="Pin indicator settings" aria-pressed="false">${icon("pin", 17)}</button>`,
);
$(".master-switch").after($("#pinIndicatorPanel"));
$("#objectTree header").insertAdjacentHTML(
  "beforeend",
  `<button id="pinObjectTree" class="panel-pin" type="button" title="Pin panel" aria-label="Pin object tree" aria-pressed="false">${icon("pin", 17)}</button>`,
);
$("#objectTree").setAttribute("role", "dialog");
$("#objectTree").setAttribute("aria-label", "Object tree");
$("#objectTree").setAttribute("aria-modal", "true");
$(".workspace").append($("#objectTree"), $("#indicatorModal"));
let candleExportController = null;
let symbolLoadController = null;
let symbolLoadRevision = 0;
let indicatorCalculationOwner = null;
let indicatorRestoreController = null;
let indicatorCacheClearing = false;
const indicatorCacheClearEventKey = "market-canvas:calculation-cache-cleared";
let realtimeChart = null;
let realtimeUpdateOwner = null;
let realtimePublicationRevision = 0;
let alertLiveView;
let farazFooterConnection;
function setFooterState(id, status, label, { nativeTitle = true } = {}) {
  const element = $(id);
  if (element.dataset.state !== status) element.dataset.state = status;
  if (nativeTitle && element.title !== label) element.title = label;
  if (element.getAttribute("aria-label") !== label) element.setAttribute("aria-label", label);
}
function updateLiveFooter() {
  const view = alertLiveView || {};
  const realtimeError = view.enabled && navigator.onLine === false ? "Network unavailable" : view.realtimeError;
  const calculationError = view.enabled && (view.indicatorError || view.liveCalculationError);
  const calculationActive = view.enabled && view.indicatorCalculation;
  setFooterState("#realtimeStatusFooter", view.standby ? "standby" : realtimeError ? "error" : view.enabled ? "active" : "inactive",
    view.standby ? "Real-Time · Standby (market closed)" : realtimeError ? `Real-Time · ${realtimeError}`
      : `Real-Time · ${view.enabled ? "Enabled" : "Disabled"}`,
    { nativeTitle: false });
  const calculationStandby = view.standby && calculationActive;
  setFooterState("#liveCalculationStatusFooter", calculationStandby ? "standby"
    : calculationError ? "error" : calculationActive ? "active" : "inactive",
    calculationStandby ? "Live-Calculation · Standby (market closed)" : calculationError
      ? `Live-Calculation · ${calculationError}` : `Live-Calculation · ${calculationActive ? "Enabled" : "Disabled"}`);
}
function updateFarazFooter() {
  const { connected, status } = farazFooterConnection || {};
  const problem = navigator.onLine === false ? "Network unavailable"
    : status?.error ? summarizeUiError(status.error)
      : status?.state === "expired_session" ? "Saved session was rejected" : "";
  const message = problem || (connected ? `Session active on ${status?.host || "faraz.io"}` : "No saved session");
  setFooterState("#farazStatusFooter", problem ? "error" : connected ? "active" : "inactive",
    `Open FARAZ Exporter · ${message}`);
}
for (const event of ["online", "offline"]) {
  window.addEventListener(event, () => {
    updateLiveFooter();
    updateFarazFooter();
  });
}
const alertController = mountAlerts({
  root: $(".chart-shell"), headerRoot: $(".workspace-header-slot"), toast, createId: createUniqueId,
  preferences: workspacePreferences,
  notificationSettings: () => chartSettings,
  formatTime: time => formatSystemDateTime(time * 1000),
});
const cookingController = mountCooking({
  root: $(".chart-shell"), headerRoot: $(".workspace-header-slot"), icon,
  formatTime: time => inputFromTehran(time).replace("T", " "),
  getChart() {
    const file = state.file;
    if (!file?.chartId || !file.metadata?.dataSha256 || !state.raw.length) return null;
    return {
      id: file.id, chartId: file.chartId, rawSha256: file.metadata.dataSha256,
      symbol: formatSymbolWithBroker(file), rawSeconds: sourceTimeframeSeconds(file),
      from: state.raw[0].time, to: state.raw.at(-1).time, displayTimeframe: state.tf,
    };
  },
});
function selectWorkspaceNavigation(activeId) {
  $$(".leftbar .nav-item:enabled").forEach((button) => {
    const active = button.id === activeId;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
}
function showChartWorkspace({ history = "push" } = {}) {
  candleExportController?.close();
  alertController.close();
  cookingController.close();
  setWorkspaceState("chart", { history });
  selectWorkspaceNavigation("chartNavBtn");
  setDrawingToolsActive(true);
  requestAnimationFrame(resize);
}
function chartWorkspaceActive() {
  return !$(".chart-shell").classList.contains("candle-export-active")
    && !$(".chart-shell").classList.contains("alert-workspace-active")
    && !$(".chart-shell").classList.contains("cooking-workspace-active");
}
candleExportController = initCandleExport({
  root: $(".chart-shell"),
  headerRoot: $(".workspace-header-slot"),
  icon,
  toast,
  getDefaults: () => ({ symbol: state.file?.broker === "BINANCE" ? state.file.symbol : formatSymbolWithBroker(state.file || {}), timeframeSeconds: state.tf }),
  inputFromTehran,
  parseTehranInput,
  setDateTimeValue,
  openDateTimePicker,
  onConnectionChange: (connected, status) => {
    farazFooterConnection = { connected, status };
    updateFarazFooter();
  },
  onInventoryChanged: () => { void refreshSymbolInventory(); },
});
function showFarazWorkspace({ history = "push" } = {}) {
  alertController.close();
  cookingController.close();
  closeSidePanel($("#objectTree"));
  closeSidePanel($("#indicatorModal"));
  setWorkspaceState("faraz", { history });
  selectWorkspaceNavigation("candleExportBtn");
  setDrawingToolsActive(false);
  candleExportController.open();
}
$("#candleExportBtn").onclick = () => showFarazWorkspace();
$("#farazStatusFooter").onclick = () => showFarazWorkspace();
function showAlertWorkspace({ history = "push" } = {}) {
  candleExportController?.close();
  cookingController.close();
  closeSidePanel($("#objectTree"));
  closeSidePanel($("#indicatorModal"));
  selectDrawing(null);
  setWorkspaceState("alert", { history });
  selectWorkspaceNavigation("alertBtn");
  setDrawingToolsActive(false);
  alertController.open();
}
$("#alertBtn").onclick = () => showAlertWorkspace();
function showCookingWorkspace({ history = "push" } = {}) {
  candleExportController?.close();
  alertController.close();
  closeSidePanel($("#objectTree"));
  closeSidePanel($("#indicatorModal"));
  selectDrawing(null);
  setWorkspaceState("cooking", { history });
  selectWorkspaceNavigation("cookingBtn");
  setDrawingToolsActive(false);
  cookingController.open();
}
$("#cookingBtn").onclick = () => showCookingWorkspace();
const workspaceNavigation = {
  chart: showChartWorkspace, faraz: showFarazWorkspace, alert: showAlertWorkspace, cooking: showCookingWorkspace,
};
function restoreWorkspaceAfterRefresh() {
  if (workspaceNavigated) return;
  const workspace = requestedWorkspace || resolveWorkspaceRefreshState(storedWorkspaceRefresh, {
    fileIds: state.inventory.map((item) => item.id), timeframes: TF.map((item) => item.s),
  }).workspace;
  workspaceNavigation[workspace]({ history: "replace" });
}
window.addEventListener("popstate", () => {
  const { href, pathname, search, hash } = window.location;
  const requested = workspaceFromUrl(href);
  const workspace = requested || "chart";
  if (appRoot.dataset.workspace !== workspace || (requested && workspaceTabUrl(href, workspace) !== `${pathname}${search}${hash}`)) {
    workspaceNavigation[workspace]({ history: "replace" });
  }
  const tabState = resolveChartTabState(window.location.search, {
    inventory: state.inventory, timeframes: TF.map((item) => item.s),
  });
  const item = tabState.fileId && state.inventory.find((candidate) => candidate.id === tabState.fileId);
  if (item && (item.id !== state.file?.id || symbolLoadController)) {
    if (tabState.timeframe) state.tf = tabState.timeframe;
    void loadFile(item).catch((error) => {
      log.chart.error("CHART_HISTORY_LOAD_FAILED", error);
      toast("Unable to reopen the chart from browser history.", "error");
    });
  } else if (tabState.timeframe) {
    selectTimeframe(tabState.timeframe, TF.find((frame) => frame.s === tabState.timeframe).l);
  }
});
$("#chartNavBtn").onclick = () => {
  showChartWorkspace();
};
let chartTransferLastTrigger = null;
function setChartTransferStatus(message = "", state = "") {
  const status = $("#chartTransferStatus");
  if (!status) return;
  status.textContent = message;
  if (state) status.dataset.state = state;
  else delete status.dataset.state;
}
function setChartTransferBusy(busy) {
  $("#exportChartTransfer").disabled = busy;
  $("#importChartTransfer").disabled = busy;
  $("#cancelChartTransfer").disabled = busy;
}
function openChartTransfer(event) {
  chartTransferLastTrigger = event?.currentTarget || chartTransferTrigger;
  $("#chartTransferModal").classList.remove("hidden");
  chartTransferTrigger?.setAttribute("aria-expanded", "true");
  setChartTransferStatus();
  $("#exportChartTransfer").focus();
}
function closeChartTransfer({ restoreFocus = true } = {}) {
  $("#chartTransferModal").classList.add("hidden");
  chartTransferTrigger?.setAttribute("aria-expanded", "false");
  setChartTransferBusy(false);
  if (restoreFocus) compactWorkstation.restoreFocus(chartTransferLastTrigger);
}
function transferSegment(value, fallback = "chart") {
  const cleaned = String(value || "").trim().replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 72);
  return cleaned || fallback;
}
async function transferDirectoryHasFile(directory, name) {
  try { await directory.getFileHandle(name, { create: false }); return true; }
  catch { return false; }
}
async function resolveChartTransferDirectory(directory) {
  if (await transferDirectoryHasFile(directory, "manifest.json")) return directory;
  if (typeof directory.entries !== "function") throw new Error("Select the exported chart folder containing manifest.json.");
  for await (const [, handle] of directory.entries()) {
    if (handle.kind === "directory" && await transferDirectoryHasFile(handle, "manifest.json")) return handle;
  }
  throw new Error("Select the exported chart folder containing manifest.json.");
}
async function readTransferFile(directory, name) {
  const handle = await directory.getFileHandle(name, { create: false });
  return (await handle.getFile()).text();
}
async function writeTransferFile(directory, name, value) {
  const handle = await directory.getFileHandle(name, { create: true });
  const writable = await handle.createWritable();
  try { await writable.write(value); }
  finally { await writable.close(); }
}
async function exportCurrentChart() {
  if (!state.file) throw new Error("Select a chart before exporting.");
  if (typeof window.showDirectoryPicker !== "function") throw new Error("Folder export requires a Chromium browser with File System Access enabled.");
  const response = await fetch(`/api/chart-transfer/export?id=${encodeURIComponent(state.file.id)}`, { cache: "no-store" });
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || "Unable to prepare the chart export.");
  const bundle = await response.json();
  const root = await window.showDirectoryPicker({ mode: "readwrite" });
  const folderName = `${transferSegment(bundle.manifest.symbol)}-${transferSegment(bundle.manifest.timeframe, "timeframe")}-${Date.now()}`;
  const folder = await root.getDirectoryHandle(folderName, { create: true });
  await writeTransferFile(folder, bundle.manifest.rawFile, JSON.stringify(bundle.raw));
  await writeTransferFile(folder, bundle.manifest.metadataFile, `${JSON.stringify(bundle.metadata, null, 2)}\n`);
  await writeTransferFile(folder, bundle.manifest.drawingsFile, `${JSON.stringify(bundle.drawings, null, 2)}\n`);
  await writeTransferFile(folder, "manifest.json", `${JSON.stringify({ kind: bundle.kind, version: bundle.version, ...bundle.manifest }, null, 2)}\n`);
  return { folderName, drawingCount: bundle.drawings.length, candleCount: bundle.raw.length };
}
async function importChartFolder() {
  if (typeof window.showDirectoryPicker !== "function") throw new Error("Folder import requires a Chromium browser with File System Access enabled.");
  const picked = await window.showDirectoryPicker({ mode: "read" });
  const directory = await resolveChartTransferDirectory(picked);
  const manifest = JSON.parse(await readTransferFile(directory, "manifest.json"));
  const raw = JSON.parse(await readTransferFile(directory, manifest.rawFile || "raw.json"));
  const metadata = JSON.parse(await readTransferFile(directory, manifest.metadataFile || "raw.meta.json"));
  const drawings = JSON.parse(await readTransferFile(directory, manifest.drawingsFile || "drawings.json"));
  const response = await fetch("/api/chart-transfer/import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind: manifest.kind, version: manifest.version, manifest, raw, metadata, drawings }),
  });
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || "Unable to import the selected chart folder.");
  const result = await response.json();
  const pendingUpdate = realtimeUpdateOwner;
  realtimeChart?.stop();
  if (pendingUpdate) await pendingUpdate.finished;
  await refreshSymbolInventory();
  const imported = state.inventory.find((item) => item.id === result.id);
  if (!imported) throw new Error("The chart was imported but is missing from the symbol list.");
  showChartWorkspace();
  await loadFile(imported);
  return { ...result, candleCount: raw.length };
}
chartTransferTrigger?.addEventListener("click", openChartTransfer);
$("#closeChartTransfer").onclick = () => closeChartTransfer();
$("#cancelChartTransfer").onclick = () => closeChartTransfer();
$("#chartTransferModal").addEventListener("click", (event) => { if (event.target === $("#chartTransferModal")) closeChartTransfer(); });
$("#exportChartTransfer").onclick = async () => {
  setChartTransferBusy(true);
  setChartTransferStatus("Preparing the current chart…");
  try {
    const result = await exportCurrentChart();
    closeChartTransfer({ restoreFocus: false });
    toast(`Chart exported to ${result.folderName} • ${result.candleCount.toLocaleString()} candles • ${result.drawingCount} drawings`, "success");
  } catch (error) {
    if (error?.name !== "AbortError") {
      setChartTransferStatus(error.message, "error");
      toast(error.message, "error");
    }
    setChartTransferBusy(false);
  }
};
$("#importChartTransfer").onclick = async () => {
  setChartTransferBusy(true);
  setChartTransferStatus("Reading the exported chart folder…");
  try {
    const result = await importChartFolder();
    closeChartTransfer({ restoreFocus: false });
    toast(`${result.symbol} added to symbols • ${result.candleCount.toLocaleString()} candles • ${result.drawings} drawings restored`, "success");
  } catch (error) {
    if (error?.name !== "AbortError") {
      setChartTransferStatus(error.message, "error");
      toast(error.message, "error");
    }
    setChartTransferBusy(false);
  }
};
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !$("#chartTransferModal").classList.contains("hidden")) {
    event.preventDefault();
    closeChartTransfer();
  }
});
$(".indicator-body").innerHTML = `
  <div class="indicator-tab active" data-indicator-page="inputs">
    <section class="tv-section"><h3>Detection</h3>
      <div class="setting-row trend-row"><label>Trend <small>Required</small></label><div class="segment compact trend-segment"><button aria-pressed="false" data-direction="bullish">Bullish</button><button aria-pressed="false" data-direction="bearish">Bearish</button></div></div>
      <div class="setting-row timeframe-row"><label>Analysis timeframe</label><select id="indicatorTf"><option value="follow">Follow chart timeframe</option>${TF.map((t) => `<option value="${t.s}">${t.l}</option>`).join("")}</select></div>
    </section>
    <section class="tv-section"><h3>Range</h3>
      <div class="range-dates">${["From", "To"].map(endpoint => `<div class="indicator-range-field">
        <button type="button" class="range-copy" data-copy-range="${endpoint}" title="Copy date and time">${endpoint} · Asia/Tehran</button>
        <div class="date-field"><button type="button" class="range-copy-value" id="indicator${endpoint}Display" data-copy-range="${endpoint}">Select ${endpoint === "From" ? "start" : "end"}</button>
        <button type="button" class="range-calendar" id="indicator${endpoint}Button" aria-label="Choose ${endpoint.toLowerCase()} date and time">${icon("calendar", 16)}</button></div>
        <input id="indicator${endpoint}" type="hidden"></div>`).join("")}</div>
      <div class="range-shortcuts"><button data-range="all">All available data</button><button data-range="visible">Visible chart</button></div>
    </section>
    ${indicatorLayerGroups.map(({ id, rows, groups }) => indicatorSettingsGroup("configure", id,
      rows ? indicatorLayerRows(rows) : `<div class="position-toggle-groups">${groups.map(({ label, rows }) =>
        `<fieldset><legend>${label}</legend>${indicatorLayerRows(rows)}</fieldset>`).join("")}</div>`,
    )).join("")}
  </div>
  <div class="indicator-tab" data-indicator-page="style">
    ${indicatorSettingsGroup("style", "foundation", [
      styleModule("reaction-bull", "Bullish reaction", zoneAppearance("bull", "#86efac", "#22c55e")),
      styleModule("reaction-bear", "Bearish reaction", zoneAppearance("bear", "#fca5a5", "#ef4444")),
      styleModule("blue", "Blue Line", lineAppearance("blue", "#06b6d4", 3, "solid")),
      styleModule("a", "A label", [styleColors(["aColor", "Text color", "#7c3aed"]), ...markerAppearance("a")]),
      styleModule("s", "S labels", [styleColors(["sBullColor", "Blue S", "#2563eb"], ["sBearColor", "Red S", "#f23645"]), ...markerAppearance("s")]),
      styleModule("e", "E labels", [styleColors(["eBlueColor", "Blue family", "#1e3a8a"], ["eRedColor", "Red family", "#7f1d1d"]), ...markerAppearance("e")]),
      styleModule("e-stop", "E stop lines", lineAppearance("eStop", "#111111", 1, "dot")),
      styleModule("order", "Order reaction boxes", [styleColors(["orderFill", "Fill", "#d1d3d6"], ["orderColor", "Border", "#8a8f98"]),
        rangeRow("orderOpacity", "Fill opacity", 0, 100, 20, "%"), rangeRow("orderBorderOpacity", "Border opacity", 0, 100, 100, "%"),
        widthRow("orderWidth", "Border width", .25), lineStyleRow("orderLineStyle", "solid")]),
      styleModule("order-stop", "Order stop lines", lineAppearance("orderStop", "#ef4444", 1, "dot").concat(
        '<div class="setting-row"><label for="orderStopCap">Unbroken stop cap</label><input id="orderStopCap" type="number" min="1" max="200" value="200"></div>')),
      verdictAppearance("foundation", "Foundation T/F labels"),
      repetitionAppearance("foundationStar", "Repetition stars"),
      repetitionAppearance("foundationX", "Repetition X"),
    ].join(""))}
    ${indicatorSettingsGroup("style", "secondary", [
      styleModule("stopall", "StopAll marker and number", [...zoneAppearance("stopAll", "#ff9800", "#ff9800"),
        styleColors(["stopAllLabelColor", "Number color"]), fontSizeRow("stopAllSize", "Font size", INDICATOR_MARKER_DEFAULTS.stopAllSize),
        styleWeight("stopAllWeight"), rangeRow("stopAllRadius", "Circle radius", 3, 24, INDICATOR_MARKER_DEFAULTS.stopAllRadius, "px"),
        rangeRow("stopAllGap", "Number distance", 0, 48, 16, "px")]),
      verdictAppearance("secondary", "Secondary verdicts and N/A"),
      styleModule("secondary-na", "N/A marker", [optionalSizeRow("secondaryNaSize"), styleWeight("secondaryNaWeight")]),
    ].join(""))}
    ${indicatorSettingsGroup("style", "primary", [
      styleModule("primary-shapes", "PH and PL markers", [styleColors(["primaryArrowColor", "PH marker"], ["primaryCircleColor", "PL marker"]),
        rangeRow("primaryArrowSize", "Chevron size", 4, 32, 12, "px"), widthRow("primaryArrowWidth", "Chevron stroke", 2),
        rangeRow("primaryArrowOpacity", "Chevron opacity", 0, 100, 100, "%"), rangeRow("primaryCircleRadius", "Circle radius", 2, 28, 4, "px"),
        rangeRow("primaryCircleOpacity", "Circle opacity", 0, 100, 100, "%"), rangeRow("primaryGap", "Distance from candle", 0, 48, 12, "px")]),
      styleModule("primary-label", "PH and PL labels", [styleColors(["phLabelColor", "PH text"], ["plLabelColor", "PL text"]),
        fontSizeRow("primaryLabelSize", "Font size", 12), styleWeight("primaryLabelWeight"), rangeRow("primaryLabelGap", "Distance from marker", 0, 48, 10, "px")]),
      styleModule("mbl", "Matching behavior leg", [...lineAppearance("mbl", indicatorDisplayDefaults.mblColor, 2, "dot"),
        styleColors(["mblLabelColor", "Label color"]), fontSizeRow("mblSize", "Label size", PRIMARY_VISUAL_DEFAULTS.mblSize), styleWeight("mblLabelWeight")]),
      verdictAppearance("primary", "Primary T/F labels"),
      styleModule("trend-transition", "Change market line and timestamp", [
        styleColors(["trendBullColor", "Bullish line"], ["trendBearColor", "Bearish line"], ["trendLabelColor", "Timestamp text"], ["trendLabelBackground", "Timestamp background"]),
        widthRow("trendLineWidth", "Line width", 1), lineStyleRow("trendLineStyle", "dash"), rangeRow("trendOpacity", "Line opacity", 0, 100, 100, "%"),
        fontSizeRow("trendLabelSize", "Timestamp font size", TREND_VISUAL_DEFAULTS.trendLabelSize), styleWeight("trendLabelWeight")]),
    ].join(""))}
    ${indicatorSettingsGroup("style", "positions", [
      styleModule("position", "Buy and Sell position boxes", [styleColors(["positionEntryColor", "Entry"], ["positionTargetColor", "Target"],
        ["positionStopColor", "Stop"], ["positionLabelColor", "Text"], ["positionLabelBackground", "Ratio background"]),
        widthRow("positionWidth", "Border and entry width", .5), lineStyleRow("positionLineStyle", "dash"),
        rangeRow("positionOpacity", "Area fill opacity", 0, 100, 10, "%"), fontSizeRow("positionLabelSize", "Label size", 10), styleWeight("positionLabelWeight")]),
      styleModule("position-breakout", "Position 2.3 breakout", lineAppearance("positionBreakout", "#6d28d9", 1, "dash")),
    ].join(""))}
    ${indicatorSettingsGroup("style", "liquidity", [
      liquidityAppearance("Active", "Active liquidity"),
      liquidityAppearance("Collected", "Collected liquidity"),
      liquidityAppearance("Repeated", "Repeated F liquidity"),
    ].join(""))}
  </div>
  <div class="indicator-tab" data-indicator-page="info">
    <section class="tv-section">
      <h3>Detection summary</h3>
      <div id="indicatorInfo" class="indicator-info"><div class="info-empty">Run the pipeline to see Reaction, Blue Line, A, S, E, StopAll, PH, PL, MBL, range and engine details.</div></div>
    </section>
  </div>`;
$$(".style-module-toggle").forEach(button => {
  button.onclick = () => {
    const collapsed = button.closest(".style-module").classList.toggle("collapsed");
    button.setAttribute("aria-expanded", String(!collapsed));
  };
});
$$(".style-group-header").forEach((header) => {
  header.addEventListener("click", () => {
    const group = header.closest(".style-group");
    const collapsed = group.classList.toggle("collapsed");
    header.setAttribute("aria-expanded", String(!collapsed));
  });
});
function refreshAppearancePreviews() {
  $$("[data-color-input]").forEach(trigger => {
    const input = document.getElementById(trigger.dataset.colorInput);
    if (input) trigger.style.setProperty("--swatch", input.value);
  });
}
refreshAppearancePreviews();
const COLOR_PALETTE = [
  "#ffffff", "#f3f4f6", "#d1d5db", "#9ca3af", "#6b7280", "#4b5563", "#374151", "#1f2937", "#111827", "#000000",
  "#f43f5e", "#f97316", "#fde047", "#4caf50", "#16a34a", "#06b6d4", "#2563eb", "#7c3aed", "#9333ea", "#e91e63",
  "#fecdd3", "#fed7aa", "#fef3c7", "#dcfce7", "#ccfbf1", "#cffafe", "#dbeafe", "#e9d5ff", "#e9d5ff", "#fce7f3",
  "#fda4af", "#fdba74", "#fde68a", "#bbf7d0", "#99f6e4", "#a5f3fc", "#bfdbfe", "#ddd6fe", "#d8b4fe", "#fbcfe8",
  "#fb7185", "#fb923c", "#fcd34d", "#86efac", "#5eead4", "#67e8f9", "#93c5fd", "#c4b5fd", "#c084fc", "#f9a8d4",
  "#f0525d", "#f97316", "#facc15", "#4ade80", "#2dd4bf", "#22d3ee", "#60a5fa", "#a78bfa", "#a855f7", "#f472b6",
  "#ef4444", "#f97316", "#fbbf24", "#22c55e", "#14b8a6", "#06b6d4", "#3b82f6", "#8b5cf6", "#9333ea", "#ec4899",
  "#b91c1c", "#ea580c", "#f59e0b", "#15803d", "#0f766e", "#0891b2", "#1d4ed8", "#6d28d9", "#7e22ce", "#be185d",
  "#7f1d1d", "#c2410c", "#d97706", "#166534", "#115e59", "#0e7490", "#1e3a8a", "#4c1d95", "#581c87", "#9d174d",
];
const COLOR_OPACITY_TARGETS = {
  strokeColor: "fillOpacity",
  fillColor: "fillOpacity",
  bullFill: "bullOpacity",
  bearFill: "bearOpacity",
  stopAllFill: "stopAllOpacity",
  primaryCircleColor: "primaryCircleOpacity",
  orderFill: "orderOpacity",
  blueColor: "blueOpacity",
};
function colorControlTrigger(input) {
  return input?.parentElement?.querySelector(`[data-color-input="${input.id}"]`) || null;
}
function syncColorControl(input) {
  const trigger = colorControlTrigger(input);
  if (trigger) trigger.style.setProperty("--swatch", input.value);
}
function replaceNativeColorControls() {
  $$("input[type='color']:not([data-native-color])").forEach((input) => {
    if (!input.id || colorControlTrigger(input)) return;
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "color-swatch-trigger";
    trigger.dataset.colorInput = input.id;
    trigger.style.setProperty("--swatch", input.value);
    trigger.setAttribute("aria-label", input.getAttribute("aria-label") || input.title || "Choose color");
    trigger.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      openUniversalColorPicker(input);
    });
    input.classList.add("color-value-input");
    input.tabIndex = -1;
    input.setAttribute("aria-hidden", "true");
    input.insertAdjacentElement("afterend", trigger);
    const label = input.closest("label");
    label?.addEventListener("click", (event) => {
      if (!event.target.closest(`[data-color-input="${input.id}"]`)) event.preventDefault();
    }, true);
    input.addEventListener("input", () => trigger.style.setProperty("--swatch", input.value));
  });
}
document.body.insertAdjacentHTML(
  "beforeend",
  `<section id="qgColorPicker" class="qg-color-picker hidden" role="dialog" aria-modal="false" aria-label="Color and opacity">
    <div class="qg-palette">${COLOR_PALETTE.map((color) => `<button type="button" data-qg-color="${color}" style="--swatch:${color}" aria-label="Use ${color}"></button>`).join("")}</div>
    <label class="qg-custom-color">Custom color<input id="qgNativeColor" data-native-color type="color" value="#2962ff" aria-label="Choose custom color"></label>
    <label class="qg-opacity-row"><span>Opacity</span><input id="qgOpacity" type="range" min="0" max="100" step="1" value="100"><b id="qgOpacityValue">100%</b></label>
  </section>`,
);
let activeColorTarget = null;
let activeOpacityTarget = null;
let colorDrawingSnapshot = null;
let colorDrawingChanged = false;
function beginColorDrawingHistory() {
  if (!colorDrawingSnapshot || colorDrawingChanged) return;
  checkpoint(colorDrawingSnapshot);
  colorDrawingChanged = true;
}
function closeUniversalColorPicker(restoreFocus = true) {
  const picker = $("#qgColorPicker");
  if (picker.classList.contains("hidden")) return;
  picker.classList.add("hidden");
  colorControlTrigger(activeColorTarget)?.setAttribute("aria-expanded", "false");
  if (colorDrawingChanged) saveDrawings();
  const trigger = activeColorTarget;
  activeColorTarget = null;
  activeOpacityTarget = null;
  colorDrawingSnapshot = null;
  colorDrawingChanged = false;
  if (restoreFocus) colorControlTrigger(trigger)?.focus();
}
function openUniversalColorPicker(target) {
  activeColorTarget = target;
  const opacityTargetId = COLOR_OPACITY_TARGETS[target.id];
  activeOpacityTarget = opacityTargetId ? $("#" + opacityTargetId) : null;
  colorDrawingSnapshot = selected() ? historySnapshot() : null;
  colorDrawingChanged = false;
  $("#qgNativeColor").value = target.value;
  const opacityValue = activeOpacityTarget
    ? Math.round(Number(activeOpacityTarget.value) * (activeOpacityTarget.max === "1" ? 100 : 1))
    : 100;
  $("#qgOpacity").value = String(opacityValue);
  $("#qgOpacityValue").textContent = `${opacityValue}%`;
  $(".qg-opacity-row").classList.toggle("is-disabled", !activeOpacityTarget);
  $("#qgOpacity").disabled = !activeOpacityTarget;
  $$("[data-qg-color]").forEach((swatch) =>
    swatch.classList.toggle("selected", swatch.dataset.qgColor.toLowerCase() === target.value.toLowerCase()),
  );
  const picker = $("#qgColorPicker"), rect = (colorControlTrigger(target) || target).getBoundingClientRect();
  picker.classList.remove("hidden");
  const { width, height } = picker.getBoundingClientRect();
  const scale = picker.currentCSSZoom || 1;
  picker.style.left = `${Math.max(8, Math.min(innerWidth - width - 8, rect.left)) / scale}px`;
  picker.style.top = `${Math.max(8, Math.min(innerHeight - height - 8, rect.bottom + 6)) / scale}px`;
  colorControlTrigger(target)?.setAttribute("aria-expanded", "true");
  picker.querySelector("[data-qg-color]")?.focus();
}
function previewColor(value) {
  if (!activeColorTarget) return;
  if (selectedIndicatorObject()) return;
  beginColorDrawingHistory();
  activeColorTarget.value = value;
  $("#qgNativeColor").value = value;
  activeColorTarget.dispatchEvent(new Event("input", { bubbles: true }));
  refreshAppearancePreviews();
}
function syncRangeProgress(input) {
  const min = Number(input.min || 0), max = Number(input.max || 100), value = Number(input.value);
  const progress = max > min ? ((value - min) / (max - min)) * 100 : 0;
  input.style.setProperty("--range-progress", `${Math.max(0, Math.min(100, progress))}%`);
}
function initializeRangeProgress() {
  $$("input[type='range']").forEach((input) => {
    syncRangeProgress(input);
    input.addEventListener("input", () => syncRangeProgress(input));
  });
}
function isUniversalColorTarget(target) {
  return target instanceof Element
    ? target.closest('input[type="color"]:not([data-native-color])')
    : null;
}
// A native color input opens before its click handler runs in some browsers.
// Capture pointer input first so every Appearance swatch consistently opens
// the shared picker instead of a platform-specific dialog.
document.addEventListener("pointerdown", (event) => {
  const colorInput = isUniversalColorTarget(event.target);
  if (!colorInput) {
    if (!event.target.closest('#qgColorPicker, input[type="color"]')) closeUniversalColorPicker(false);
    return;
  }
  event.preventDefault();
  event.stopPropagation();
  openUniversalColorPicker(colorInput);
}, true);
document.addEventListener("keydown", (event) => {
  const colorInput = isUniversalColorTarget(event.target);
  if (!colorInput || !["Enter", " "].includes(event.key)) return;
  event.preventDefault();
  openUniversalColorPicker(colorInput);
});
document.addEventListener("click", (event) => {
  if (isUniversalColorTarget(event.target)) return;
  const swatch = event.target.closest("[data-qg-color]");
  if (swatch) previewColor(swatch.dataset.qgColor);
});
replaceNativeColorControls();
initializeRangeProgress();
$("#qgNativeColor").addEventListener("input", (event) => previewColor(event.target.value));
$("#qgOpacity").addEventListener("input", (event) => {
  if (!activeOpacityTarget) return;
  beginColorDrawingHistory();
  const percent = Number(event.target.value);
  $("#qgOpacityValue").textContent = `${percent}%`;
  activeOpacityTarget.value = String(activeOpacityTarget.max === "1" ? percent / 100 : percent);
  activeOpacityTarget.dispatchEvent(new Event("input", { bubbles: true }));
});
$("#qgOpacity").addEventListener("change", () => {
  activeOpacityTarget?.dispatchEvent(new Event("change", { bubbles: true }));
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !$("#qgColorPicker").classList.contains("hidden")) {
    event.stopImmediatePropagation();
    closeUniversalColorPicker();
  }
});
// Keep the compact panel focused on controls; range timezone and module detail
// remain available in the picker / tooltips, not as permanent visual noise.
$$('.range-dates > label > span').forEach((label, index) => {
  label.textContent = index ? 'To' : 'From';
});
$$('.section-help, .module-row small').forEach((node) => node.remove());
$('#indicatorStatus span').textContent = '';
$('#applyIndicator').textContent = 'Apply';
function activateIndicatorTab(target, moveFocus = false) {
  $$('[data-indicator-tab]').forEach((tab) => {
    const active = tab.dataset.indicatorTab === target;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
    if (active && moveFocus) tab.focus();
  });
  $$('[data-indicator-page]').forEach((page) => {
    const active = page.dataset.indicatorPage === target;
    page.classList.toggle('active', active);
    page.hidden = !active;
  });
  if (target === "info") {
    if (state.indicator.infoDetailsDirty) renderIndicatorInfo();
    else renderIndicatorActivity();
  }
}
$('.indicator-tabs').setAttribute('role', 'tablist');
$('.indicator-tabs').setAttribute('aria-label', 'Indicator settings');
$$('[data-indicator-tab]').forEach((tab) => {
  const name = tab.dataset.indicatorTab;
  tab.setAttribute('role', 'tab');
  tab.id = `indicator-tab-${name}`;
  tab.setAttribute('aria-controls', `indicator-page-${name}`);
  tab.addEventListener('keydown', (event) => {
    const tabs = $$('[data-indicator-tab]');
    const index = tabs.indexOf(tab);
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    else return;
    event.preventDefault();
    activateIndicatorTab(tabs[next].dataset.indicatorTab, true);
  });
});
$$('[data-indicator-page]').forEach((page) => {
  const name = page.dataset.indicatorPage;
  page.setAttribute('role', 'tabpanel');
  page.id = `indicator-page-${name}`;
  page.setAttribute('aria-labelledby', `indicator-tab-${name}`);
});
activateIndicatorTab('inputs');
$$("[data-jump-tab]").forEach((button) => {
  button.addEventListener("click", () => {
    activateIndicatorTab(button.dataset.jumpTab);
  });
});
$$("[data-style-reset]").forEach((button) => {
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    const ids = button.dataset.styleReset.split(",");
    for (const id of ids) {
      const element = $("#" + id);
      if (!element || !(id in indicatorDefaults.controls)) continue;
      const value = indicatorDefaults.controls[id];
      if (element.type === "checkbox") element.checked = Boolean(value);
      else element.value = value;
      element.dispatchEvent(new Event("input", { bubbles: true }));
      element.dispatchEvent(new Event("change", { bubbles: true }));
    }
  });
});
$(".indicator-panel > footer").insertAdjacentHTML("afterbegin", `<div class="tpl-bar"><button id="templateBtn" class="tpl-bar-btn" type="button" aria-haspopup="menu" aria-expanded="false"><span class="material-symbols-outlined" aria-hidden="true">bookmark</span><span>Templates</span><span class="material-symbols-outlined tpl-chevron" aria-hidden="true">expand_more</span></button><div id="templateMenu" class="tpl-dropdown hidden" role="menu" aria-label="Indicator templates"><header class="tpl-dropdown-title"><span class="material-symbols-outlined" aria-hidden="true">bookmark</span><b>Templates</b><small>Indicator styles</small><button id="templateClose" type="button" aria-label="Close templates"><span class="material-symbols-outlined" aria-hidden="true">close</span></button></header><label class="tpl-search"><span class="material-symbols-outlined" aria-hidden="true">search</span><input id="templateSearch" type="search" placeholder="Search templates" autocomplete="off" aria-label="Search templates"></label><div id="savedTemplates" class="tpl-list"></div><footer class="tpl-dropdown-actions"><button class="tpl-action" data-template-action="save" role="menuitem"><span class="material-symbols-outlined" aria-hidden="true">add</span><span>Save current</span></button><button class="tpl-action" data-template-action="default" role="menuitem"><span class="material-symbols-outlined" aria-hidden="true">restart_alt</span><span>Reset defaults</span></button></footer></div></div>`);
const objectTreeBtn = $("#objectTreeBtn");
chart.applyOptions({
  localization: {
    locale: "en-US",
    timeFormatter: (time) => formatTehran(time, false),
  },
  timeScale: { tickMarkFormatter: (time) => formatChartAxisTime(time) },
});

const CHART_LOD_TARGET_CANDLES = 4_000;
const CHART_LOD_BARS_PER_PIXEL = 2;
const CHART_LOD_STABLE_DATA_LIMIT = 100_000;
function viewportIndexRange(range) {
  const first = state.data[0], last = state.data.at(-1);
  if (!first || !last) return null;
  const from = Number(range?.from ?? first.time);
  const to = Number(range?.to ?? last.time);
  const start = Math.max(0, lowerBoundTime(state.data, Math.min(from, to)) - 1);
  const end = Math.min(state.data.length, lowerBoundTime(state.data, Math.max(from, to)) + 1);
  return { start, end: Math.max(start + 1, end) };
}
function renderChartViewport(range, { preserveRange = false, force = false, followAppended = 0, viewportShift = followAppended } = {}) {
  const visible = viewportIndexRange(range);
  if (!visible) return;
  const previous = state.chartRender;
  const scale = chart.timeScale();
  const logical = preserveRange && previous ? scale.getVisibleLogicalRange() : null;
  const shift = previous ? viewportShift / previous.stride : 0;
  if (followAppended) {
    visible.start = Math.min(state.data.length - 1, visible.start + followAppended);
    visible.end = Math.min(state.data.length, visible.end + followAppended);
  }
  const restoreViewport = () => {
    if (!logical) return;
    const shifted = { from: logical.from + shift, to: logical.to + shift };
    scale.setVisibleLogicalRange(remapCandleLogicalRange(shifted, previous, state.chartRender));
  };
  if (state.data.length <= CHART_LOD_STABLE_DATA_LIMIT) {
    if (!force && state.chartRender?.fullData) return;
    series.setData(state.data);
    state.chartViewRevision += 1;
    state.chartDensityMode = "exact";
    state.chartRender = { start: 0, end: state.data.length, stride: 1, displayCount: state.data.length, display: state.data, fullData: true, revision: state.chartViewRevision };
    restoreViewport();
    return;
  }
  const visibleCount = Math.max(1, visible.end - visible.start);
  const viewportWidth = Math.max(1, chartElement.clientWidth);
  const densityMode = selectDensityMode({
    candlesPerPixel: visibleCount / viewportWidth,
    previous: state.chartDensityMode,
    gestureActive: state.pointerIsPanning || Boolean(state.indicatorRange.dragging),
  });
  const stride = densityMode === "exact" ? 1 : chooseLodStride(
    visibleCount,
    viewportWidth,
    densityMode === "extreme" ? 1 : CHART_LOD_BARS_PER_PIXEL,
  );
  const buffer = Math.max(
    visibleCount,
    Math.ceil((CHART_LOD_TARGET_CANDLES * stride) / 2),
  );
  const start = Math.max(0, Math.floor((visible.start - buffer) / stride) * stride);
  const end = Math.min(state.data.length, visible.end + buffer);
  const margin = previous ? Math.floor((previous.end - previous.start) * 0.15) : 0;
  const coverage = previous &&
    visible.start >= previous.start && visible.end <= previous.end &&
    (previous.start === 0 || visible.start >= previous.start + margin) &&
    (previous.end === state.data.length || visible.end <= previous.end - margin);
  if (!force && previous?.stride === stride && previous?.densityMode === densityMode && coverage) return;
  const display = buildCandleLod(state.data, start, end, stride);
  series.setData(display);
  state.chartViewRevision += 1;
  state.chartDensityMode = densityMode;
  state.chartRender = { start, end, stride, displayCount: display.length, display, densityMode, revision: state.chartViewRevision };
  restoreViewport();
}
let chartViewportFrame = 0,
  chartViewportTimer = 0;
function scheduleChartViewport(delay = 140) {
  if (!state.data.length) return;
  clearTimeout(chartViewportTimer);
  chartViewportTimer = setTimeout(() => {
    if (chartViewportFrame) return;
    chartViewportFrame = requestAnimationFrame(() => {
      chartViewportFrame = 0;
      // Never replace series data while the pointer is still dragging the
      // chart. A stale range would make the viewport jump under the cursor.
      if (state.pointerIsPanning) return;
      renderChartViewport(chart.timeScale().getVisibleRange(), { preserveRange: true });
    });
  }, delay);
}
function sourceCandleAt(time) {
  if (!state.data.length || time == null) return null;
  const index = lowerBoundTime(state.data, Number(time));
  const candidate = state.data[index];
  if (candidate && Number(candidate.time) === Number(time)) return candidate;
  return state.data[Math.max(0, Math.min(state.data.length - 1, index - 1))];
}
function fmt(v) {
  return Number.isFinite(v) ? series.priceFormatter().format(v) : "—";
}
function compactCount(value) {
  return new Intl.NumberFormat("en-US", {
    notation: value >= 1000 ? "compact" : "standard",
    maximumFractionDigits: 1,
  }).format(value);
}
function setOHLC(d) {
  if (!d) return;
  const color = Number(d.close) >= Number(d.open) ? "var(--chart-bullish)" : "var(--chart-bearish)";
  [["#o", d.open], ["#h", d.high], ["#l", d.low], ["#c", d.close]].forEach(([selector, value]) => {
    const node = $(selector);
    node.textContent = fmt(value);
    node.style.color = color;
  });
}
let resetPriceRangeOnFit = false;
function viewportZoomKey() {
  return state.file?.chartId ? `viewport:${state.file.chartId}:${state.tf}` : null;
}

function positionLatestCandle() {
  const scale = chart.timeScale();
  const projection = state.chartRender;
  if (!projection) return;
  const key = viewportZoomKey();
  let savedSpan = key ? workspacePreferences.get(key) : null;
  if (!savedSpan) {
    try { savedSpan = Number(sessionStorage.getItem(`chart-visible-bars:${state.file?.chartId || state.file?.id}:${state.tf}`)); } catch {}
  }
  const defaultSpan = projection.displayCount - 1 + scale.options().rightOffset;
  const span = savedSpan > 0 ? savedSpan / projection.stride : defaultSpan;
  const last = projection.displayCount - 1;
  const rightSpace = chartSettings.rightPadding / 100;
  const to = last + (span + 1) * rightSpace - .5 - (span + 1) / Math.max(1, scale.width());
  scale.setVisibleLogicalRange({ from: to - span, to });
}
let viewportSaveTimer;
function saveViewportZoom() {
  const key = viewportZoomKey();
  const range = chart.timeScale().getVisibleLogicalRange();
  if (resettingAppliedSettings || symbolLoadController || !key || !range || !state.chartRender) return;
  const span = Math.round((range.to - range.from) * state.chartRender.stride * 100) / 100;
  if (span > 0) workspacePreferences.set(key, span);
}
window.addEventListener("pagehide", saveViewportZoom);

function renderTf(fit = true) {
  const started = performance.now();
  const scale = chart.timeScale();
  const range = fit ? null : scale.getVisibleRange();
  const projection = state.chartRender;
  const logical = !fit && projection ? scale.getVisibleLogicalRange() : null;
  const anchorIndex = logical ? Math.max(0, Math.min(state.data.length - 1,
    Math.round(projection.start + (logical.from + logical.to) / 2 * projection.stride))) : null;
  const anchorTime = anchorIndex === null ? null : state.data[anchorIndex]?.time;
  // The selected source timeframe already has canonical OHLC candles. Reusing
  // it avoids allocating a second multi-million-candle array on large files.
  state.data = state.tf === sourceTimeframeSeconds()
    ? state.raw
    : aggregate(state.raw, state.tf);
  priceAlerts.setDisplayCandles(state.data);
  if (fit) state.chartRender = null;
  const viewportShift = anchorTime == null ? 0 : Math.min(state.data.length - 1, lowerBoundTime(state.data, anchorTime)) - anchorIndex;
  renderChartViewport(range, { force: true, preserveRange: !fit, viewportShift });
  $("#chartTf").textContent = TF.find((x) => x.s === state.tf)?.l;
  $("#candleCount").textContent = `${new Intl.NumberFormat("en-US").format(state.data.length)} candles`;
  const firstCandle = state.data.at(0), lastCandle = state.data.at(-1);
  $("#chartFrom").textContent = firstCandle ? formatSystemDateTime(firstCandle.time * 1000) : "—";
  $("#chartTo").textContent = lastCandle ? formatSystemDateTime(lastCandle.time * 1000) : "—";
  chart.applyOptions({
    timeScale: { secondsVisible: state.tf < 60, timeVisible: state.tf < 86400 },
  });
  setOHLC(state.data.at(-1));
  syncLastPriceLabel();
  if (fit) {
    if (resetPriceRangeOnFit) series.priceScale().setAutoScale(true);
    resetPriceRangeOnFit = false;
    positionLatestCandle();
  }
  drawAll();
  const renderTiming = {
    symbol: state.file?.symbol,
    timeframeSeconds: state.tf,
    sourceCandles: state.raw.length,
    renderedCandles: state.data.length,
    displayCandles: state.chartRender?.displayCount || 0,
    displayStride: state.chartRender?.stride || 1,
    durationMs: Math.round((performance.now() - started) * 100) / 100,
    fitContent: fit,
  };
  window.__QG_PERF__ = { ...(window.__QG_PERF__ || {}), chart: renderTiming };
  log.chart.info("TIMEFRAME_RENDERED", renderTiming);
}
function parseName(item) {
  return formatSymbolWithBroker(item);
}
function renderChartIdentity(item = state.file) {
  const id = fullChartId(item?.chartId);
  const symbol = item ? parseName(item) : "NULL";
  if ($("#chartIdFooter")) {
    $("#chartIdFooter").textContent = shortChartId(id);
    $("#chartIdFooter").title = id;
  }
  if ($("#chartSymbol")) $("#chartSymbol").textContent = symbol;
  if ($("#symbolBtn")) {
    const parts = symbol.split(":");
    const ticker = parts.at(-1);
    const broker = parts.slice(0, -1).join(":");
    $("#symbolBtn").innerHTML = `${escapeHtml(symbol)} ${materialIcon("expand_more")}<span class="compact-symbol-label" aria-hidden="true"><strong>${escapeHtml(ticker)}</strong><small>${escapeHtml(broker)}</small></span>`;
    $("#symbolBtn").dataset.compactSymbol = ticker;
    $("#symbolBtn").title = symbol;
  }
  const range = $("#copyRawFilename");
  range.disabled = !item;
  range.title = item ? `Copy RAW filename · ${item.id.split("/").at(-1)}` : "Open a RAW chart to copy its filename";
  marketClock.refresh();
  cookingController.refresh();
}
function sourceTimeframeSeconds(item = state.file) {
  const match = String(item?.timeframe || "").match(/^(\d+)([SMHD])$/i);
  if (!match) return 1;
  const unit = { S: 1, M: 60, H: 3600, D: 86400 }[match[2].toUpperCase()];
  return Number(match[1]) * unit;
}
function timeframeLongLabel(item) {
  const value = Number.parseInt(item.l, 10);
  const unit = item.l.endsWith("s") ? "second" : item.l.endsWith("m") ? "minute" : item.l.endsWith("H") ? "hour" : "day";
  return `${value} ${unit}${value === 1 ? "" : "s"}`;
}
function timeframeGroups() {
  return [
    ["Seconds", TF.filter((item) => item.s < 60)],
    ["Minutes", TF.filter((item) => item.s >= 60 && item.s < 3600)],
    ["Hours", TF.filter((item) => item.s >= 3600 && item.s < 86400)],
    ["Days", TF.filter((item) => item.s >= 86400)],
  ].filter(([, items]) => items.length);
}
function renderTimeframeControls(keepMenuOpen = false) {
  const container = $(".timeframes");
  if (!container) return;
  const minimum = sourceTimeframeSeconds();
  const pinned = [...pinnedTimeframes]
    .sort((left, right) => left - right)
    .map((seconds) => TF.find((item) => item.s === seconds))
    .filter(Boolean);
  container.innerHTML = `${pinned.map((item) => `<button class="tf ${state.tf === item.s ? "active" : ""}" type="button" data-tf="${item.s}" ${item.s < minimum ? "disabled" : ""} aria-pressed="${state.tf === item.s}">${item.l}</button>`).join("")}<button id="timeframeMenuButton" class="timeframe-menu-button ${pinnedTimeframes.includes(state.tf) ? "" : "active"}" type="button" aria-label="Open timeframe menu" aria-haspopup="menu" aria-expanded="false">${materialIcon("expand_more")}</button><div id="timeframeMenu" class="timeframe-menu hidden" role="menu">${timeframeGroups().map(([title, items]) => `<section class="timeframe-group"><h3>${title}</h3>${items.map((item) => `<div class="timeframe-menu-row ${state.tf === item.s ? "selected" : ""}"><button type="button" data-timeframe-select="${item.s}" role="menuitem" ${item.s < minimum ? "disabled" : ""}><span>${timeframeLongLabel(item)}</span><small>${item.l}</small></button><button type="button" class="timeframe-star ${pinnedTimeframes.includes(item.s) ? "active" : ""}" data-timeframe-pin="${item.s}" aria-label="${pinnedTimeframes.includes(item.s) ? "Unpin" : "Pin"} ${timeframeLongLabel(item)}" aria-pressed="${pinnedTimeframes.includes(item.s)}">${materialIcon("star")}</button></div>`).join("")}</section>`).join("")}</div>`;
  if (keepMenuOpen) requestAnimationFrame(() => setTimeframeMenuOpen(true));
  $("#timeframeMenuButton").dataset.currentTimeframe = TF.find(item => item.s === state.tf)?.l || "TF";
}
function updateTimeframeAvailability() {
  const minimum = sourceTimeframeSeconds();
  if (state.tf < minimum) state.tf = minimum;
  renderTimeframeControls(!$("#timeframeMenu")?.classList.contains("hidden"));
}
async function loadInventory() {
  log.chart.info("SYMBOL_INVENTORY_REQUESTED");
  await refreshSymbolInventory({ initial: true });
  log.chart.info("SYMBOL_INVENTORY_LOADED", { symbols: state.inventory.length });
  const refreshState = resolveWorkspaceRefreshState(storedWorkspaceRefresh, {
    fileIds: state.inventory.map((item) => item.id), timeframes: TF.map((item) => item.s),
  });
  const tabState = resolveChartTabState(window.location.search, {
    inventory: state.inventory, timeframes: TF.map((item) => item.s),
  });
  if (tabState.timeframe || refreshState.timeframe) state.tf = tabState.timeframe || refreshState.timeframe;
  const remembered = tabState.fileId || refreshState.fileId || localStorage.getItem("qg:last-symbol");
  const next = state.inventory.find((item) => item.id === remembered) || state.inventory[0];
  await loadFile(next);
  if (!next) {
    renderChartIdentity(null);
    $("#loading")?.classList.add("hidden");
    $("#progress").textContent = "No local RAW candle files";
  }
}
let inventoryRefreshPromise = null;
let lastInventoryFailure;
function inventorySignature(items) {
  return items.map((item) => `${item.id}|${item.chartId || ""}|${item.bytes}|${item.savedAt}|${item.updatedAt ?? ""}|${item.metadata?.dataSha256 || ""}`).join("\n");
}
async function requestSymbolInventory() {
  const response = await fetch("/api/symbols", {
    signal: AbortSignal.timeout(12_000), cache: "no-store", reportTransportFailure: false,
  });
  if (!response.ok) {
    const error = new Error(`Symbol inventory request failed with HTTP ${response.status}`);
    log.chart.error("SYMBOL_INVENTORY_FAILED", error, { status: response.status });
    throw error;
  }
  return response.json();
}
function refreshSymbolInventory({ initial = false, background = false } = {}) {
  if (inventoryRefreshPromise) return inventoryRefreshPromise;
  if (background && launcherHealth?.isDisconnected()) return Promise.resolve(false);
  if (realtimeUpdateOwner || indicatorCalculationOwner) return Promise.resolve(false);
  const publication = realtimePublicationRevision;
  const refresh = (async () => {
    const nextInventory = await requestSymbolInventory().catch(async error => {
      if (!isLocalTransportFailure(error) || (await launcherHealth?.check()) === false) throw error;
      return requestSymbolInventory();
    });
    if (realtimeUpdateOwner || indicatorCalculationOwner || publication !== realtimePublicationRevision) return false;
    const previousFile = state.file;
    const changed = inventorySignature(state.inventory) !== inventorySignature(nextInventory);
    state.inventory = nextInventory;
    if (changed) {
      renderSymbolList();
      candleExportController?.syncRawInventory(nextInventory);
      log.chart.info("SYMBOL_INVENTORY_UPDATED", { symbols: state.inventory.length, initial });
    }
    if (previousFile && !symbolLoadController) {
      const active = nextInventory.find(item => previousFile.chartId && item.chartId === previousFile.chartId)
        || nextInventory.find(item => item.id === previousFile.id);
      if (!active && !background) {
        state.file = null;
        state.raw = [];
        priceAlerts.update(null, []);
        realtimeChart?.contextChanged();
        renderChartIdentity(null);
      } else if (active) {
        const dataChanged = (
          previousFile.id !== active.id ||
          Number(previousFile.bytes) !== Number(active.bytes)
          || Number(previousFile.count) !== Number(active.count)
          || Number(previousFile.from) !== Number(active.from)
          || Number(previousFile.to) !== Number(active.to)
          || Number(previousFile.savedAt) !== Number(active.savedAt)
          || previousFile.metadata?.dataSha256 !== active.metadata?.dataSha256
        );
        if (dataChanged) {
          if (active.id !== previousFile.id && active.to > previousFile.to && active.from === previousFile.from
              && previousFile.metadata?.dataSha256 && state.raw.length) {
            const loadRevision = symbolLoadRevision;
            const baseTail = state.raw.at(-1).time;
            const replay = await readCommittedRealtimeAppend(previousFile, baseTail);
            if (realtimeUpdateOwner || indicatorCalculationOwner || publication !== realtimePublicationRevision
                || loadRevision !== symbolLoadRevision || symbolLoadController || state.file?.id !== previousFile.id) return changed;
            if (replay) {
              applyRealtimeCandles(replay.file, replay.candles);
              realtimeChart?.useStoredVerification(replay.file.chartId, replay.file.metadata?.candleVerification);
              realtimeChart?.requestIndicatorUpdate();
              return changed;
            }
          }
          await loadFile(active, { reconcileLive: true });
        } else if (changed) {
          state.file = active;
          renderChartIdentity(active);
        }
      }
    }
    return changed;
  })();
  let trackedRefresh;
  trackedRefresh = refresh.then((changed) => {
    lastInventoryFailure = undefined;
    return changed;
  }, async error => {
    if (!background) throw error;
    const transportFailure = isLocalTransportFailure(error);
    if (transportFailure && (launcherHealth?.isDisconnected() || !(await launcherHealth?.check()))) return false;
    if (lastInventoryFailure !== error.message) {
      lastInventoryFailure = error.message;
      const details = { chartId: state.file?.chartId, route: "/api/symbols",
        action: "Check the local RAW inventory. The current chart stays loaded while Chart retries." };
      if (transportFailure) log.chart.error("SYMBOL_INVENTORY_REFRESH_FAILED", error, details);
      else log.chart.warn("SYMBOL_INVENTORY_REFRESH_FAILED", { ...details, ...errorDetails(error) });
    }
    return false;
  }).finally(() => {
    if (inventoryRefreshPromise === trackedRefresh) inventoryRefreshPromise = null;
  });
  inventoryRefreshPromise = trackedRefresh;
  return trackedRefresh;
}

async function readCommittedRealtimeAppend(file, lastCandleTime) {
  try {
    const response = await fetch("/api/candle-files/realtime", {
      method: "POST", headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" },
      signal: AbortSignal.timeout(12_000),
      body: JSON.stringify({ id: file.id, chartId: file.chartId, lastCandleTime,
        baseSha256: file.metadata.dataSha256, phase: "replay" }),
    });
    if (!response.ok) return null;
    const { status, result } = await readRealtimeUpdate(response);
    if (status !== 200) return null;
    const { file: updated, candles } = result;
    if (updated?.chartId !== file.chartId || !Array.isArray(candles) || !candles.length
        || updated.count !== file.count + candles.length || updated.to !== candles.at(-1).time
        || candles.some((row, i) => !Number.isSafeInteger(row.time) || row.time <= (i ? candles[i - 1].time : lastCandleTime))) return null;
    return { file: updated, candles };
  } catch (error) {
    log.chart.warn("REALTIME_CANDLE_REPLAY_DEFERRED", { chartId: file.chartId, message: error.message });
    return null;
  }
}

async function loadFile(item, { reconcileLive = false, cachedCalculation, resumeLive } = {}) {
  if (!item) return;
  const previous = state.file;
  const preserve = Boolean(reconcileLive && previous?.chartId && item.chartId === previous.chartId
    && item.timeframe === previous.timeframe && item.symbol === previous.symbol && item.broker === previous.broker);
  invalidateIndicatorCalculation();
  symbolLoadController?.abort();
  const controller = new AbortController();
  symbolLoadController = controller;
  if (!preserve) realtimeChart?.contextChanged();
  const loadRevision = ++symbolLoadRevision;
  const started = performance.now();
  let reconciledCandles = false;
  let repairedHistory = false;
  let loadedCache = false;
  log.chart.info("SYMBOL_LOAD_STARTED", { id: item.id, symbol: item.symbol });
  if (!state.data.length) {
    $("#loading").classList.remove("hidden");
    $("#progress").textContent = `Loading ${item.symbol}…`;
  }
  try {
    let rows;
    for (let attempt = 0; attempt < 4; attempt++) {
      const query = new URLSearchParams({ id: item.id });
      if (item.chartId) query.set("chartId", item.chartId);
      const response = await fetch(`/api/candles?${query}`, { signal: controller.signal, cache: "no-cache" });
      if (!response.ok) throw new Error(await response.text());
      const payload = await response.json();
      if (payload?.code !== "RAW_CHANGED") {
        rows = payload;
        break;
      }
      const successor = payload.file;
      if (!item.chartId || successor?.chartId !== item.chartId || successor.broker !== item.broker
          || successor.symbol !== item.symbol || successor.timeframe !== item.timeframe
          || typeof successor.id !== "string" || successor.id === item.id) throw new Error("The candle API returned an unrelated RAW revision.");
      item = successor;
    }
    if (loadRevision !== symbolLoadRevision) return;
    if (rows === undefined) throw new Error("The RAW file kept changing while it was being opened.");
    if (!Array.isArray(rows) || !rows.length)
      throw new Error("The candle file is empty or invalid.");
    const normalizedRows = new Array(rows.length);
    let validRows = true;
    let previousTime = 0;
    for (let index = 0; index < rows.length; index++) {
      const row = rows[index];
      const time = +row.time, open = +row.open, high = +row.high, low = +row.low, close = +row.close;
      normalizedRows[index] = { time, open, high, low, close };
      validRows &&= Number.isSafeInteger(time) && time > previousTime
        && Number.isFinite(open) && Number.isFinite(high) && Number.isFinite(low) && Number.isFinite(close)
        && high >= Math.max(open, close, low) && low <= Math.min(open, close, high);
      previousTime = time;
    }
    if (!validRows) throw new Error("The candle file failed strict chronology or OHLC validation.");
    if (loadRevision !== symbolLoadRevision) return;
    if (preserve) {
      const delta = reconcilePublishedCandles(state.raw, normalizedRows);
      if (delta) {
        const { candles, corrections, gapCandles } = delta;
        repairedHistory = Boolean(corrections.length || gapCandles.length);
        if (repairedHistory) invalidateRealtimeIndicatorHistory();
        applyRealtimeCandles(item, candles, corrections, gapCandles);
        reconciledCandles = Boolean(candles.length || corrections.length || gapCandles.length);
        return;
      }
      repairedHistory = true;
      reconciledCandles = true;
      invalidateRealtimeIndicatorHistory();
    }
    if (!preserve) saveChartIndicatorContext();
    state.file = item;
    state.raw = normalizedRows;
    if (item.chartId) state.inventory = state.inventory.map(entry => entry.chartId === item.chartId ? item : entry);
    renderChartIdentity(item);
    localStorage.setItem("qg:last-symbol", item.id);
    if (preserve) {
      moveRealtimeIndicatorPreferences(previous.id, item.id);
    } else {
      resetChartIndicatorContext();
      const savedIndicator = readPersistedIndicatorState(item.id);
      const persistedIndicator = restoreIndicatorLifecycle(savedIndicator);
      if ($("#rangePreset")) $("#rangePreset").value = "all";
      setDateTimeValue("#indicatorFrom", persistedIndicator.from || inputFromTehran(state.raw[0].time));
      setDateTimeValue("#indicatorTo", persistedIndicator.to || inputFromTehran(state.raw.at(-1).time));
      applyIndicatorForm(workspacePreferences.get("indicator-default") || persistedIndicator.form || indicatorDefaults);
      $("#indicatorEnabled").checked = workspacePreferences.get("indicator-enabled", savedIndicator?.enabled === true);
      if (persistedIndicator.form && item.chartId && !workspacePreferences.get(`indicator:${item.chartId}`)) {
        saveChartIndicatorContext();
      }
      openIndicator.restoredFor = persistedIndicator.form ? item.id : null;
      state.history = [];
      state.redo = [];
      state.drawings = [];
      if (cachedCalculation) state.tf = cachedCalculation.chartTimeframe;
    }
    updateTimeframeAvailability();
    persistWorkspaceRefresh();
    persistChartTabUrl(item);
    renderChartIdentity(item);
    renderSymbolList();
    $("#chartSymbol").textContent = parseName(item);
    priceAlerts.update(item, state.raw, sourceTimeframeSeconds(item), { baseline: !preserve });
    renderTf(!preserve);
    log.chart.info("SYMBOL_LOAD_COMPLETED", {
      id: item.id,
      symbol: item.symbol,
      rawCandles: state.raw.length,
      durationMs: Math.round((performance.now() - started) * 100) / 100,
    });
    if (!preserve) {
      const [, restored] = await Promise.all([
        loadDrawings(), restoreCachedIndicator(cachedCalculation?.cacheId),
      ]);
      loadedCache = Boolean(restored);
      if (cachedCalculation && !loadedCache && loadRevision === symbolLoadRevision) {
        throw new Error("The selected calculation cache is unavailable.");
      }
    }
    if (loadRevision !== symbolLoadRevision) return;
    if (!preserve) toast(`${parseName(item)} loaded • ${state.raw.length.toLocaleString()} candles`, "success");
  } catch (error) {
    if (error?.name === "AbortError" || loadRevision !== symbolLoadRevision) return;
    throw error;
  } finally {
    if (loadRevision === symbolLoadRevision) {
      symbolLoadController = null;
      $("#loading").classList.add("hidden");
      if (!preserve) realtimeChart?.contextChanged(loadedCache && cachedCalculation ? resumeLive : undefined);
      else if (reconciledCandles) {
        realtimeChart?.useStoredVerification(item.chartId, item.metadata?.candleVerification);
        if (!chartUpdateRunning) realtimeChart?.requestIndicatorUpdate({ repair: repairedHistory });
      }
    }
  }
}
function isSymbolBookmarked(item) {
  return Boolean(item.chartId && workspacePreferences.get(`bookmark:${item.chartId}`));
}

function renderSymbolList(filter = "") {
  const q = filter.toLowerCase();
  const matching = state.inventory.filter((item) =>
    [item.symbol, item.id, item.timeframe].some((value) => String(value || "").toLowerCase().includes(q)),
  );
  const groups = new Map();
  for (const item of matching) {
    const key = String(item.symbol || parseName(item)).replaceAll("_", ":").split(":").at(-1);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  const now = Date.now();
  const itemRow = (item) => {
    const selected = state.file?.id === item.id;
    const displayName = parseName(item);
    const encodedId = encodeURIComponent(item.id);
    const fullId = fullChartId(item.chartId);
    const displayId = shortChartId(item.chartId);
    const bookmarked = isSymbolBookmarked(item);
    const bookmarkLabel = bookmarked ? "Remove bookmark" : "Bookmark RAW file";
    const bookmark = item.chartId ? `<button class="symbol-bookmark" type="button" data-bookmark-chart-id="${encodeURIComponent(item.chartId)}" aria-pressed="${bookmarked}" aria-label="${bookmarkLabel} ${escapeHtml(displayId)}" title="${bookmarkLabel}">${icon("bookmark", 15)}</button>` : '<span class="symbol-bookmark-placeholder" aria-hidden="true"></span>';
    const from = formatInventoryDateTime(item.from).replace(/^(\d{4}-\d{2}-\d{2})[ T]/, "$1   ");
    const to = formatInventoryDateTime(item.to).replace(/^(\d{4}-\d{2}-\d{2})[ T]/, "$1   ");
    const updatedAt = item.updatedAt ?? item.metadata?.updatedAt;
    const tehranSeconds = parseTehranMetadataTime(updatedAt);
    const updatedTime = Number.isFinite(tehranSeconds) ? tehranSeconds * 1000 : new Date(updatedAt ?? NaN).getTime();
    const date = new Date(Number.isFinite(updatedTime) ? updatedTime : (item.savedAt ?? NaN));
    const age = formatSymbolUpdateAge(date.getTime(), now);
    const updated = age ? `<time class="symbol-updated" datetime="${date.toISOString()}" title="Last updated ${escapeHtml(formatInventoryDateTime(Math.floor(date.getTime() / 1000)))}">${escapeHtml(age)}</time>` : "";
    return `<div class="symbol-row ${selected ? "selected" : ""}" role="listitem"><button class="symbol-select" type="button" data-id="${encodedId}" aria-pressed="${selected}"><span class="symbol-avatar" aria-hidden="true">${escapeHtml(displayName.split(":").at(-1).slice(0, 2))}</span><span class="symbol-meta"><span class="symbol-title"><strong>${escapeHtml(displayName)}</strong><span class="symbol-chart-id" title="Permanent chart ID: ${escapeHtml(fullId)}">ID: ${escapeHtml(displayId)}</span><em>${escapeHtml(item.timeframe)}</em></span><span class="symbol-range"><small title="From ${escapeHtml(from)}"><b>FROM</b><span>${escapeHtml(from)}</span></small><i aria-hidden="true">→</i><small title="To ${escapeHtml(to)}"><b>TO</b><span>${escapeHtml(to)}</span></small></span><span class="symbol-stats"><span>${Number(item.count || 0).toLocaleString()} candles</span><span>${(item.bytes / 1048576).toFixed(1)} MB</span></span></span>${selected ? `<span class="symbol-selected" aria-label="Selected">${materialIcon("check")}</span>` : ""}</button>${bookmark}<button class="symbol-copy-id" type="button" data-copy-chart-id="${encodeURIComponent(fullId)}" aria-label="Copy complete chart ID ${escapeHtml(displayId)}" title="Copy complete chart ID">${materialIcon("content_copy")}</button><button class="symbol-delete" type="button" data-delete-id="${encodedId}" aria-label="Permanently delete ${escapeHtml(item.id)}" title="Permanently delete file">${materialIcon("delete")}</button>${updated}</div>`;
  };
  $("#symbolList").innerHTML = [...groups.entries()].map(([symbol, items]) =>
    `<section class="symbol-group"><div class="symbol-group-heading"><button class="symbol-group-toggle" type="button" data-symbol-group="${encodeURIComponent(symbol)}" aria-expanded="${!state.collapsedSymbolGroups.includes(symbol)}" aria-label="${state.collapsedSymbolGroups.includes(symbol) ? "Expand" : "Collapse"} ${escapeHtml(symbol)}"><span class="symbol-group-chevron" aria-hidden="true">${materialIcon("expand_more")}</span><strong>${escapeHtml(symbol)}</strong></button><small>${items.length} file${items.length === 1 ? "" : "s"}</small></div><div class="symbol-group-items ${state.collapsedSymbolGroups.includes(symbol) ? "hidden" : ""}">${orderSymbolFiles(items, isSymbolBookmarked).map(itemRow).join("")}</div></section>`,
  ).join("") || (state.inventory.length ? '<div class="symbol-empty">No matching symbols</div>' : "");
}
function toast(msg, type = "auto") {
  const el = $("#toast");
  const resolvedType = type === "auto"
    ? (/error|failed|invalid|outside|unable/i.test(msg)
        ? "error"
        : /loaded|updated|restored|saved|moved|enabled|recalculated|plotted|completed/i.test(msg)
          ? "success"
          : "info")
    : type;
  const preference = { info: "notifyInfo", success: "notifySuccess", error: "notifyError",
    alert: "notifyTrading" }[resolvedType];
  if (preference && !chartSettings[preference]) return;
  const presentation = notificationPresentation(resolvedType);
  $("#toastTitle").textContent = presentation.title;
  $("#toastMessage").textContent = msg;
  $("#toastIcon").innerHTML = icon(presentation.icon, 18);
  el.className = `toast toast-${resolvedType}`;
  el.setAttribute("role", ["alert", "error"].includes(resolvedType) ? "alert" : "status");
  el.style.setProperty("--toast-duration", `${presentation.duration}ms`);
  el.classList.remove("hidden");
  void el.offsetWidth;
  el.classList.add("toast-visible");
  toast.remaining = presentation.duration;
  toast.deadline = Date.now() + toast.remaining;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => {
    el.classList.add("hidden");
    el.classList.remove("toast-visible");
  }, toast.remaining);
}
function indicatorToast(msg, type = "info") {
  const allowedType = indicatorNotificationType(type);
  if (allowedType) toast(msg, allowedType);
}
$("#toast").addEventListener("mouseenter", () => {
  if ($("#toast").classList.contains("hidden")) return;
  toast.remaining = Math.max(0, (toast.deadline || Date.now()) - Date.now());
  clearTimeout(toast.t);
  $("#toast").classList.add("toast-paused");
});
$("#toast").addEventListener("mouseleave", () => {
  if ($("#toast").classList.contains("hidden")) return;
  toast.remaining = Math.max(750, toast.remaining || 4000);
  toast.deadline = Date.now() + toast.remaining;
  clearTimeout(toast.t);
  $("#toast").classList.remove("toast-paused");
  toast.t = setTimeout(() => {
    $("#toast").classList.add("hidden");
    $("#toast").classList.remove("toast-visible");
  }, toast.remaining);
});
$("#toastClose").onclick = () => {
  clearTimeout(toast.t);
  $("#toast").classList.add("hidden");
  $("#toast").classList.remove("toast-visible", "toast-paused");
};

chart.subscribeCrosshairMove((p) => {
  const canonicalTime = Number.isFinite(p.point?.x) ? canonicalTimeAtCoordinate(p.point.x) : p.time;
  if (!canonicalTime) {
    setOHLC(state.data.at(-1));
    return;
  }
  const d = sourceCandleAt(canonicalTime) || p.seriesData.get(series);
  if (d) setOHLC(d);
});
function selectTimeframe(seconds, label) {
  if (symbolLoadController) return;
  if (seconds < sourceTimeframeSeconds()) {
    toast(`The selected dataset cannot display below ${state.file.timeframe}`, "error");
    return;
  }
  if (state.tf === seconds) return;
  resetChartIndicatorContext();
  state.tf = seconds;
  workspacePreferences.set("chart-timeframe", seconds);
  try { localStorage.setItem(CHART_TIMEFRAME_KEY, String(seconds)); }
  catch (error) { log.chart.warn("TIMEFRAME_PERSIST_FAILED", { message: error.message }); }
  persistWorkspaceRefresh();
  persistChartTabUrl();
  renderTimeframeControls(false);
  renderTf();
  void restoreCachedIndicator().then(() => realtimeChart?.requestIndicatorUpdate());
  toast(`Chart timeframe changed to ${label}`, "info");
}
renderTimeframeControls();
function setTimeframeMenuOpen(open, { restoreFocus = false } = {}) {
  const trigger = $("#timeframeMenuButton");
  const menu = $("#timeframeMenu");
  if (!trigger || !menu) return;
  setAnchoredPopoverOpen({ menu, trigger, open });
  if (!open && restoreFocus) trigger.focus();
}
let timeframePositionFrame = 0;
function scheduleTimeframeMenuPosition() {
  if ($("#timeframeMenu")?.classList.contains("hidden") || timeframePositionFrame) return;
  timeframePositionFrame = requestAnimationFrame(() => {
    timeframePositionFrame = 0;
    if (!$("#timeframeMenu")?.classList.contains("hidden")) setTimeframeMenuOpen(true);
  });
}
$(".topbar").addEventListener("scroll", scheduleTimeframeMenuPosition, { passive: true });
$(".topbar-left").addEventListener("scroll", scheduleTimeframeMenuPosition, { passive: true });
window.addEventListener("resize", scheduleTimeframeMenuPosition, { passive: true });
window.visualViewport?.addEventListener("resize", scheduleTimeframeMenuPosition, { passive: true });
window.visualViewport?.addEventListener("scroll", scheduleTimeframeMenuPosition, { passive: true });
$(".timeframes").onclick = (event) => {
  event.stopPropagation();
  const pinnedButton = event.target.closest("[data-tf]");
  if (pinnedButton) {
    selectTimeframe(Number(pinnedButton.dataset.tf), pinnedButton.textContent.trim());
    return;
  }
  if (event.target.closest("#timeframeMenuButton")) {
    const menu = $("#timeframeMenu");
    const open = menu.classList.contains("hidden");
    setTimeframeMenuOpen(open);
    return;
  }
  const star = event.target.closest("[data-timeframe-pin]");
  if (star) {
    const seconds = Number(star.dataset.timeframePin);
    const index = pinnedTimeframes.indexOf(seconds);
    if (index >= 0) pinnedTimeframes.splice(index, 1);
    else pinnedTimeframes.push(seconds);
    pinnedTimeframes.sort((left, right) => left - right);
    workspacePreferences.set("timeframe-pins", pinnedTimeframes);
    localStorage.setItem(TIMEFRAME_PIN_KEY, JSON.stringify(pinnedTimeframes));
    renderTimeframeControls(true);
    return;
  }
  const menuItem = event.target.closest("[data-timeframe-select]");
  if (menuItem)
    selectTimeframe(
      Number(menuItem.dataset.timeframeSelect),
      menuItem.querySelector("span")?.textContent || menuItem.textContent.trim(),
    );
};
let symbolAgeTimer;
function refreshSymbolAges() {
  const now = Date.now();
  $$("#symbolList .symbol-updated").forEach((time) => {
    time.textContent = formatSymbolUpdateAge(time.dateTime, now);
  });
}
function setSymbolMenuOpen(open, { restoreFocus = false } = {}) {
  $("#symbolMenu").classList.toggle("hidden", !open);
  $("#symbolBtn").setAttribute("aria-expanded", String(open));
  if (open && !symbolAgeTimer) {
    refreshSymbolAges();
    symbolAgeTimer = setInterval(refreshSymbolAges, 15_000);
  } else if (!open && symbolAgeTimer) {
    clearInterval(symbolAgeTimer);
    symbolAgeTimer = undefined;
  }
  if (!open && restoreFocus) $("#symbolBtn").focus();
}
$("#symbolBtn").onclick = () => setSymbolMenuOpen($("#symbolMenu").classList.contains("hidden"));
$("#closeCompactSymbols").onclick = () => setSymbolMenuOpen(false, { restoreFocus: true });
document.addEventListener("pointerdown", (e) => {
  if (!e.target.closest(".timeframes")) {
    setTimeframeMenuOpen(false);
  }
  if (e.target.closest("#symbolBtn,#symbolMenu")) return;
  setSymbolMenuOpen(false);
}, true);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !$("#timeframeMenu")?.classList.contains("hidden")) {
    event.preventDefault();
    setTimeframeMenuOpen(false, { restoreFocus: true });
    return;
  }
  if (event.key === "Escape" && !$("#symbolMenu").classList.contains("hidden")) {
    event.preventDefault();
    setSymbolMenuOpen(false, { restoreFocus: true });
  }
});
$("#symbolList").onclick = async (e) => {
  const bookmarkButton = e.target.closest("[data-bookmark-chart-id]");
  if (bookmarkButton) {
    const encodedId = bookmarkButton.dataset.bookmarkChartId;
    const key = `bookmark:${decodeURIComponent(encodedId)}`;
    workspacePreferences.set(key, !workspacePreferences.get(key));
    renderSymbolList();
    $("#symbolList")?.querySelector(`[data-bookmark-chart-id="${CSS.escape(encodedId)}"]`)?.focus({ preventScroll: true });
    return;
  }
  const groupToggle = e.target.closest("[data-symbol-group]");
  if (groupToggle) {
    const symbol = decodeURIComponent(groupToggle.dataset.symbolGroup || "");
    const collapsed = state.collapsedSymbolGroups.includes(symbol);
    state.collapsedSymbolGroups = collapsed
      ? state.collapsedSymbolGroups.filter((value) => value !== symbol)
      : [...state.collapsedSymbolGroups, symbol];
    renderSymbolList();
    return;
  }
  const copyButton = e.target.closest("[data-copy-chart-id]");
  if (copyButton) {
    const fullId = decodeURIComponent(copyButton.dataset.copyChartId || "");
    try {
      await copyTextToClipboard(fullId);
      toast("Chart ID copied", "success");
    } catch (error) {
      log.chart.error("CHART_ID_COPY_FAILED", error);
      toast("Unable to copy the chart ID", "error");
    }
    return;
  }
  const deleteButton = e.target.closest("[data-delete-id]");
  if (deleteButton) {
    const item = state.inventory.find((entry) => encodeURIComponent(entry.id) === deleteButton.dataset.deleteId);
    if (!item || !window.confirm(`Permanently delete this candle file?\n\n${item.id}\n\nThis cannot be undone.`)) return;
    deleteButton.disabled = true;
    try {
      const response = await fetch("/api/candle-files/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: item.id }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || `Delete failed with HTTP ${response.status}.`);
      try {
        for (const key of [
          `market-canvas:${item.chartId || item.id}:drawings`,
          `market-canvas:${item.id}:drawings`,
        ]) localStorage.removeItem(key);
      } catch {}
      await refreshSymbolInventory();
      toast(`${item.id} was permanently deleted`, "success");
    } catch (error) {
      log.chart.error("CANDLE_FILE_DELETE_FAILED", error, { id: item.id });
      toast(error.message, "error");
    } finally {
      deleteButton.disabled = false;
    }
    return;
  }
  const row = e.target.closest("[data-id]");
  if (!row) return;
  setSymbolMenuOpen(false);
  await loadFile(
    state.inventory.find((i) => encodeURIComponent(i.id) === row.dataset.id),
  );
};
$("#fullscreenBtn").onclick = async () => {
  try {
    if (!document.fullscreenElement)
      await document.documentElement.requestFullscreen();
    else await document.exitFullscreen();
    toast(document.fullscreenElement ? "Fullscreen enabled" : "Fullscreen closed", "success");
    log.chart.info("FULLSCREEN_CHANGED", { enabled: Boolean(document.fullscreenElement) });
  } catch (error) {
    log.chart.error("FULLSCREEN_CHANGE_FAILED", error);
    toast("Full screen is not available in this browser context");
  }
};
document.addEventListener("fullscreenchange", () => {
  setWorkspaceState(document.fullscreenElement ? "fullscreen-chart" : "chart");
  $("#fullscreenBtn").classList.toggle("active", !!document.fullscreenElement);
  $("#fullscreenBtn").title = document.fullscreenElement
    ? "Exit full screen"
    : "Full screen";
});
const calculationReportTabs = new Set();
let reportChannel;
function notifyCalculationReport(tab, revision) {
  tab.postMessage({ type: calculationReportPublication, revision }, location.origin);
}
window.addEventListener("message", ({ origin, source, data }) => {
  if (origin !== location.origin || !source || data?.type !== calculationReportSubscribe) return;
  try {
    if (source.opener !== window || !source.location.pathname.startsWith("/info/")) return;
    calculationReportTabs.add(source);
    const revision = state.indicator.resultContext?.calculationId;
    if (revision) notifyCalculationReport(source, revision);
  } catch { /* The report may have navigated away. */ }
});
function publishReportRevision(revision) {
  if (!isCalculationReportId(revision)) return;
  for (const tab of calculationReportTabs) {
    try {
      if (tab.closed || !tab.location.pathname.startsWith("/info/")) calculationReportTabs.delete(tab);
      else notifyCalculationReport(tab, revision);
    } catch { calculationReportTabs.delete(tab); }
  }
  if (typeof BroadcastChannel !== "function") return;
  try {
    reportChannel ??= new BroadcastChannel(calculationReportChannel);
    reportChannel.postMessage({ revision });
  } catch { /* The report also checks the saved calculation revision. */ }
}

async function exportChartData() {
  const context = state.indicator.resultContext;
  if (!state.indicator.results || !context?.calculationId) {
    toast("Calculate the indicator before opening its report", "error");
    return;
  }
  try {
    const tab = openManualReviewTab(context, window);
    if (!tab) throw new Error("Allow pop-ups for this page and open the report again.");
    calculationReportTabs.add(tab);
    log.chart.info("CALCULATION_REPORT_OPENED", { calculationId: context.calculationId });
  } catch (error) {
    log.chart.error("CALCULATION_REPORT_OPEN_FAILED", error);
    toast(`Could not open the calculation report: ${error.message}`, "error");
  }
}
function refreshCurrentFileMetadata() {
  if (!state.file) return;
  const refreshed = state.inventory.find((item) => item.id === state.file.id);
  if (!refreshed) return;
  const currentCoverage = state.file.metadata?.farazCoverage;
  const inventoryCoverage = refreshed.metadata?.farazCoverage;
  // Inventory polling can finish with a snapshot taken just before the
  // verification POST. Keep the newer per-file FARAZ evidence in memory.
  const coverageTime = (value) => {
    const tehranSeconds = parseTehranMetadataTime(value);
    return Number.isFinite(tehranSeconds) ? tehranSeconds * 1000 : (Date.parse(value || "") || 0);
  };
  const currentVerifiedAt = coverageTime(currentCoverage?.verifiedAt);
  const inventoryVerifiedAt = coverageTime(inventoryCoverage?.verifiedAt);
  state.file = currentVerifiedAt > inventoryVerifiedAt
    ? { ...refreshed, metadata: { ...(refreshed.metadata || {}), farazCoverage: currentCoverage } }
    : refreshed;
}
$("#reportBtn").onclick = exportChartData;
$("#copyRawFilename").onclick = async () => {
  const filename = state.file?.id.split("/").at(-1);
  if (!filename) return;
  try {
    await copyTextToClipboard(filename);
    toast("RAW filename copied", "success");
  } catch (error) {
    log.chart.error("RAW_FILENAME_COPY_FAILED", error);
    toast(`Could not copy the RAW filename: ${error.message}`, "error");
  }
};
$("#gotoBtn").onclick = () => {
  setDateTimeValue(
    "#gotoInput",
    inputFromTehran(state.data.at(-1)?.time || Date.now() / 1000),
  );
  openDateTimePicker("#gotoInput", true);
};
let inventoryRefreshTimer = null;
function scheduleSymbolInventoryRefresh() {
  clearTimeout(inventoryRefreshTimer);
  inventoryRefreshTimer = null;
  if (document.visibilityState !== "visible") return;
  inventoryRefreshTimer = setTimeout(async () => {
    try {
      await refreshSymbolInventory({ background: true });
    } catch (error) {
      log.chart.warn("SYMBOL_INVENTORY_REFRESH_FAILED", { message: error.message });
    } finally {
      scheduleSymbolInventoryRefresh();
    }
  }, 1000);
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    void refreshSymbolInventory({ background: true })
      .catch((error) => log.chart.warn("SYMBOL_INVENTORY_REFRESH_FAILED", { message: error.message }))
      .finally(scheduleSymbolInventoryRefresh);
  } else {
    scheduleSymbolInventoryRefresh();
  }
});
scheduleSymbolInventoryRefresh();
$("#gotoPickerButton").onclick = () => openDateTimePicker("#gotoInput");
$$("#gotoModal .modal-close").forEach(
  (x) => (x.onclick = () => $("#gotoModal").classList.add("hidden")),
);
$("#gotoModal").addEventListener("click", event => {
  if (event.target === $("#gotoModal")) $("#gotoModal").classList.add("hidden");
});
$("#gotoApply").onclick = () => {
  const t = parseTehranInput($("#gotoInput").value);
  if (!Number.isFinite(t)) {
    toast("Enter a valid Tehran date and time");
    return;
  }
  const first = state.data[0]?.time,
    last = state.data.at(-1)?.time;
  if (t < first || t > last) {
    toast("That time is outside the available data range");
    return;
  }
  let lo = 0,
    hi = state.data.length - 1;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (state.data[m].time < t) lo = m + 1;
    else hi = m;
  }
  chart
    .timeScale()
    .setVisibleLogicalRange({
      from: Math.max(0, lo - 80),
      to: Math.min(state.data.length - 1, lo + 80),
    });
  $("#gotoModal").classList.add("hidden");
  toast("Moved to the nearest candle (Tehran)");
};
if ($("#shotBtn")) $("#shotBtn").onclick = () => {
  const a = document.createElement("a");
  a.download = `${state.file?.symbol || "chart"}-${TF.find((x) => x.s === state.tf)?.l}.png`;
  a.href = chart.takeScreenshot().toDataURL();
  a.click();
};
const chartSettingsPanel = $("#chartSettings");
const chartSettingsTabs = [...chartSettingsPanel.querySelectorAll("[data-chart-tab]")];
const chartSettingControls = [...chartSettingsPanel.querySelectorAll("[data-chart-setting]")];
let chartSettingsTrigger;

function selectChartSettingsTab(id, focus = false) {
  chartSettingsTabs.forEach(tab => {
    const active = tab.dataset.chartTab === id;
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
    document.getElementById(tab.getAttribute("aria-controls")).hidden = !active;
    if (active && focus) tab.focus();
  });
  chartSettingsPanel.querySelector(".chart-pref-body").scrollTop = 0;
}
function openChartSettings(trigger, tab) {
  chartSettingsTrigger = trigger;
  chartSettingsPanel.classList.remove("hidden");
  selectChartSettingsTab(tab || chartSettingsTabs.find(button => button.tabIndex === 0).dataset.chartTab, true);
}
function closeChartSettings() {
  chartSettingsPanel.classList.add("hidden");
  compactWorkstation.restoreFocus(chartSettingsTrigger);
}
$("#settingsNavBtn").onclick = event => openChartSettings(event.currentTarget);
$("#navLogs").onclick = event => openChartSettings(event.currentTarget, "logs");
$("#closeSettings").onclick = $("#doneChartSettings").onclick = closeChartSettings;
chartSettingsPanel.addEventListener("click", event => {
  if (event.target === chartSettingsPanel) closeChartSettings();
});
chartSettingsPanel.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    event.stopPropagation();
    closeChartSettings();
  }
  if (event.key !== "Tab") return;
  const items = [...chartSettingsPanel.querySelectorAll("button, input, select")]
    .filter(element => element.tabIndex >= 0 && element.getClientRects().length);
  const target = event.shiftKey ? items.at(-1) : items[0];
  if (document.activeElement === (event.shiftKey ? items[0] : items.at(-1))) {
    event.preventDefault();
    target?.focus();
  }
});
chartSettingsTabs.forEach((tab, index) => {
  tab.onclick = () => selectChartSettingsTab(tab.dataset.chartTab);
  tab.onkeydown = event => {
    const next = { ArrowRight: index + 1, ArrowDown: index + 1, ArrowLeft: index - 1, ArrowUp: index - 1,
      Home: 0, End: chartSettingsTabs.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    selectChartSettingsTab(chartSettingsTabs[(next + chartSettingsTabs.length) % chartSettingsTabs.length].dataset.chartTab, true);
  };
});
function syncChartSettingsForm() {
  chartSettingControls.forEach(control => {
    const value = chartSettings[control.dataset.chartSetting];
    if (control.type === "checkbox") control.checked = value;
    else control.value = value;
  });
}
chartSettingControls.forEach(control => {
  control.addEventListener(control.type === "color" ? "input" : "change", () => {
    const key = control.dataset.chartSetting;
    const value = control.type === "checkbox" ? control.checked
      : typeof chartSettingsDefaults[key] === "number" ? Number(control.value) : control.value;
    if (control.checkValidity() && control.value !== "") chartSettings[key] = value;
    syncChartSettingsForm();
    applyChartSettings();
  });
});
$("#resetChartSettings").onclick = () => {
  chartSettings = { ...chartSettingsDefaults };
  syncChartSettingsForm();
  applyChartSettings();
  toast("Chart settings restored");
};
window.addEventListener("storage", event => {
  if (event.key !== CHART_SETTINGS_KEY) return;
  chartSettings = readChartSettings();
  syncChartSettingsForm();
  applyChartSettings(false);
});
syncChartSettingsForm();
applyChartSettings(false);

const chartElement = $("#chart"),
  canvas = $("#draw"),
  ctx = canvas.getContext("2d"),
  shell = $(".chart-shell");
const findAlertChart = id => state.inventory.find(item => item.chartId === id)
  || (state.file?.chartId === id ? state.file : null);
const priceAlerts = mountPriceAlerts({
  shell, chartElement, statusButton: $("#priceAlertStatusBtn"),
  findChart: findAlertChart,
  openChart: async id => {
    const item = findAlertChart(id);
    if (!item) return false;
    await loadFile(item);
    return state.file?.chartId === id;
  },
  getPlot: () => ({
    width: chart.timeScale().width(),
    height: chartElement.clientHeight - chart.timeScale().height(),
    coordinateAt: price => series.priceToCoordinate(price),
    formatPrice: price => series.priceFormatter().format(price),
    priceStep: .01,
    priceAt: y => {
      const price = series.coordinateToPrice(y);
      return price == null ? null : Number(price.toFixed(2));
    },
  }),
  canPlace: () => chartWorkspaceActive() && state.tool === "cursor" && !state.interaction,
  redraw: scheduleDraw,
  formatDate: inputFromTehran,
  parseDate: parseTehranInput,
  openPicker: openDateTimePicker,
  closePicker: closeDateTimePicker,
  setDate: setDateTimeValue,
  createId: createUniqueId,
  toast,
  notificationSettings: () => chartSettings,
});
const chartControl = target => target.closest?.(".price-alert-trigger, .price-alert-dialog, .price-alert-line, .price-alert-stop, .price-alert-announcements, .advanced-alert-announcements, .chart-nav-wrap");
const drawingStyleDefaults = Object.freeze({
  stroke: "#2962ff",
  fill: "#2962ff",
  width: 0.5,
  style: "solid",
  opacity: 0.1,
});
Object.assign(state, {
  selected: null,
  selectedIds: [],
  redo: [],
  interaction: null,
  defaults: { ...drawingStyleDefaults },
});
$("#chart").insertAdjacentHTML(
  "afterend",
  '<div id="chartWatermark" class="chart-watermark hidden"></div>',
);
applyChartSettings(false);
const clone = (v) => JSON.parse(JSON.stringify(v));
function storageKey() {
  return `market-canvas:${state.file?.chartId || state.file?.id || "none"}:drawings`;
}
function legacyStorageKey() {
  return `market-canvas:${state.file?.id || "none"}:drawings`;
}
function indicatorOverrideKey() {
  return `market-canvas:${state.file?.id || "none"}:indicator-overrides:v1`;
}
function indicatorStateKey(fileId = state.file?.id) {
  return `market-canvas:${fileId || "none"}:indicator-runtime:v1`;
}
function readPersistedIndicatorState(fileId = state.file?.id) {
  const item = state.file?.id === fileId ? state.file : state.inventory.find((candidate) => candidate.id === fileId);
  const cached = item?.chartId && workspacePreferences.get(`indicator:${item.chartId}`);
  if (cached) return cached;
  try {
    const value = JSON.parse(localStorage.getItem(indicatorStateKey(fileId)) || "null");
    return value && typeof value === "object" ? value : null;
  } catch {
    return null;
  }
}
function saveChartIndicatorContext() {
  if (resettingAppliedSettings || !state.file) return;
  const preference = {
    form: captureIndicatorForm(), from: $("#indicatorFrom")?.value || "", to: $("#indicatorTo")?.value || "",
    enabled: $("#indicatorEnabled").checked,
  };
  if (state.file.chartId) workspacePreferences.set(`indicator:${state.file.chartId}`, preference);
  try {
    localStorage.setItem(indicatorStateKey(), JSON.stringify(preference));
  } catch (error) { log.chart.warn("INDICATOR_STATE_STORAGE_FAILED", { message: error.message }); }
}
function resetChartIndicatorContext() {
  clearActiveIndicatorCalculation({ persist: false, redraw: false });
  $("#indicatorEnabled").checked = false;
  setFooterCacheStatus();
  state.indicatorRange = { from: null, to: null, dragging: null, preview: false };
}
async function restoreCachedIndicator(cacheId, { replaceCurrent = false, stillRequested = () => true } = {}) {
  const file = state.file;
  if (!file || indicatorCacheClearing) return;
  indicatorRestoreController?.abort();
  const controller = new AbortController();
  indicatorRestoreController = controller;
  const { signal } = controller;
  const chartTimeframe = state.tf;
  const previous = state.indicator.resultContext;
  const isCurrent = () => !signal.aborted && state.tf === chartTimeframe && state.file?.id === file.id
    && stillRequested() && !indicatorCalculationOwner
    && (replaceCurrent ? state.indicator.resultContext === previous : !state.indicator.resultContext);
  const query = new URLSearchParams({ id: file.id, chartTimeframe, tabId: liveIndicatorTabId });
  if (file.chartId) query.set("chartId", file.chartId);
  if (cacheId) query.set("cacheId", cacheId);
  try {
    const response = await fetch(`/api/reactions/cached?${query}`, {
      cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
    });
    if (response.status === 404) return;
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const { payload, snapshot, proof, sourceFingerprint } = await response.json();
    if (!isCurrent()) return;
    const { calculationId, cacheId: savedCacheId, chartId, direction, timeframe, from, to } = snapshot.calculation;
    if (replaceCurrent && savedCacheId !== cacheId) return false;
    const saved = readPersistedIndicatorState(file.id);
    const restoredTimeframe = $("#indicatorTf").value === "follow" && timeframe === chartTimeframe
      ? "follow" : String(timeframe);
    if (cacheId || (!saved?.form && !workspacePreferences.get("indicator-default"))) {
      const form = captureIndicatorForm();
      applyIndicatorForm({ ...form, controls: { ...form.controls, indicatorTf: restoredTimeframe }, direction });
    }
    setDateTimeValue("#indicatorFrom", cacheId ? inputFromTehran(from) : saved?.from || inputFromTehran(from));
    setDateTimeValue("#indicatorTo", cacheId ? inputFromTehran(to) : saved?.to || inputFromTehran(to));
    state.indicatorRange.from = parseTehranInput($("#indicatorFrom").value);
    state.indicatorRange.to = parseTehranInput($("#indicatorTo").value);
    const enabled = Boolean(cacheId) || workspacePreferences.get("indicator-enabled", saved?.enabled !== false);
    $("#indicatorEnabled").checked = enabled;
    const settings = { ...indicatorSettings(), direction, timeframe: restoredTimeframe };
    const key = calculationKey(settings, from, to, timeframe, chartTimeframe);
    state.indicator.settings = settings;
    state.indicator.results = removeInvalidIndicatorCalculations(payload);
    state.indicator.calculationKey = key;
    replaceIndicatorResultContext({
      fileId: file.id, chartId, symbol: file.symbol, source: file,
      chartTimeframe, analysisTimeframe: timeframe, from, to, direction,
      calculationId, cacheId: savedCacheId, calculationKey: key, sourceFingerprint, liveProof: proof,
    });
    state.indicator.lastCalculation = {
      status: "Restored from calculation cache", cache: "file", timeframe, direction,
      durationMs: engineCalculationDuration(payload),
    };
    openIndicator.restoredFor = file.id;
    rebuildIndicatorObjects({ preserveOverrides: true });
    state.indicator.infoDetailsDirty = true;
    if ($("#indicatorModal:not(.hidden)") && $('[data-indicator-tab="info"].active')) renderIndicatorInfo();
    setFooterCacheStatus("file");
    setIndicatorVisibility(enabled, { persist: false });
    if (replaceCurrent) saveChartIndicatorContext();
    indicatorStatus(enabled ? "Cached indicator restored" : "", enabled ? "success" : undefined);
    publishReportRevision(calculationId);
    return true;
  } catch (error) {
    if (isCurrent()) {
      setFooterCacheStatus("error");
      log.indicator.warn("CALCULATION_CACHE_RESTORE_FAILED", { message: error.message });
    }
  } finally {
    if (indicatorRestoreController === controller) indicatorRestoreController = null;
  }
}
function invalidateIndicatorCalculation() {
  indicatorRestoreController?.abort();
  const owner = indicatorCalculationOwner;
  if (!owner) return;
  indicatorCalculationOwner = null;
  owner.requestAbort.abort();
  if (owner.progress) stopCalculationProgress(owner.progress, false);
  state.indicator.loading = false;
  $("#applyIndicator").disabled = false;
}
function clearActiveIndicatorCalculation({ persist = true, redraw = true } = {}) {
  invalidateIndicatorCalculation();
  state.indicator.results = null;
  state.indicator.settings = null;
  state.indicator.calculationKey = null;
  replaceIndicatorResultContext(null);
  state.indicator.lastCalculation = null;
  state.indicator.enabled = false;
  state.indicator.objects = [];
  state.indicator.objectMap = new Map();
  state.indicator.selectedObjectId = null;
  state.indicator.infoDetailsDirty = true;
  setIndicatorVisibility(false, { persist, redraw });
}
function readIndicatorOverrides() {
  try {
    const value = JSON.parse(localStorage.getItem(indicatorOverrideKey()) || "{}");
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}
function writeIndicatorOverrides(overrides) {
  if (!state.file) return;
  try {
    localStorage.setItem(indicatorOverrideKey(), JSON.stringify(overrides));
  } catch (error) {
    log.chart.warn("INDICATOR_OVERRIDE_STORAGE_FAILED", { message: error.message });
  }
}
function saveIndicatorObjectOverrides() {
  if (!state.file) return;
  const overrides = Object.fromEntries(Object.entries(readIndicatorOverrides())
    .filter(([id]) => isPositionOverrideId(id) || id.includes(":liquidity:")));
  state.indicator.objects.forEach((item) => {
    if (isIndicatorPosition(item) || item.type === "indicator-liquidity") delete overrides[item.id];
    if (!item.customized && !item.hidden && item.locked !== false && !item.positionEdit) return;
    overrides[item.id] = {
      offsetTime: Number(item.offsetTime) || 0,
      offsetPrice: Number(item.offsetPrice) || 0,
      positionEdit: item.positionEdit,
      liquidityEdit: item.liquidityEdit,
      color: item.color,
      fill: item.fill,
      width: item.width,
      lineStyle: item.lineStyle,
      opacity: item.opacity,
      text: item.text,
      size: item.size,
      weight: item.weight,
      customized: Boolean(item.customized),
      hidden: Boolean(item.hidden),
      locked: item.locked !== false,
    };
  });
  writeIndicatorOverrides(overrides);
}
let drawingSaveQueue = Promise.resolve();
function saveDrawings() {
  state.drawings = drawingArray(state.drawings);
  if (state.file) {
    try { localStorage.setItem(storageKey(), JSON.stringify(state.drawings)); }
    catch (error) { log.chart.warn("DRAWING_BROWSER_STORAGE_FAILED", { message: error.message }); }
    const snapshot = clone(state.drawings);
    const fileId = state.file.id;
    const chartId = state.file.chartId || "";
    // A single queue prevents a slow, older PUT from overwriting a later
    // interaction when the user edits a drawing several times in quick order.
    drawingSaveQueue = drawingSaveQueue
      .catch(() => {})
      .then(async () => {
        const response = await fetch('/api/drawings', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: fileId, chartId, drawings: snapshot }),
        });
        if (!response.ok) throw new Error(await response.text());
      })
      .catch((error) => log.chart.error('DRAWING_FILE_SAVE_FAILED', error, { id: fileId }));
  }
  renderObjectTree();
}
function validDrawingPoint(point) {
  return Boolean(
    point &&
      Number.isFinite(Number(point.time)) &&
      Number(point.time) > 0 &&
      Number.isFinite(Number(point.price)),
  );
}
function validStoredDrawing(drawing) {
  if (!drawing || typeof drawing !== "object" || !validDrawingPoint(drawing.a))
    return false;
  if (drawing.b != null && !validDrawingPoint(drawing.b)) return false;
  if (drawing.type === INDICATOR_COPY) return isValidIndicatorCopy(drawing);
  if (
    ["brush", "path"].includes(drawing.type) &&
    (!Array.isArray(drawing.points) ||
      !drawing.points.length ||
      drawing.points.some((point) => !validDrawingPoint(point)))
  )
    return false;
  return true;
}
async function loadDrawings() {
  const fileId = state.file?.id || "";
  const chartId = state.file?.chartId || "";
  const fileIdentity = chartId || fileId;
  const key = storageKey();
  try {
    let stored;
    try {
      const response = await fetch(
        `/api/drawings?chartId=${encodeURIComponent(chartId)}&id=${encodeURIComponent(fileId)}`,
      );
      if (!response.ok) throw new Error(await response.text());
      stored = await response.json();
    } catch (fileError) {
      log.chart.warn('DRAWING_FILE_READ_FALLBACK', {
        id: state.file?.id,
        message: fileError.message,
      });
      stored = JSON.parse(localStorage.getItem(key) || localStorage.getItem(legacyStorageKey()) || "[]");
    }
    if ((state.file?.chartId || state.file?.id) !== fileIdentity) return;
    const candidates = drawingArray(stored, null);
    // Do not overwrite unknown storage formats with an empty array.
    if (!candidates) throw new Error("Unrecognized drawing storage format");
    const invalid = candidates.filter((drawing) => !validStoredDrawing(drawing));
    state.drawings = candidates.filter(validStoredDrawing);
    // Storage quota/access errors must never erase drawings already recovered.
    try {
      if (invalid.length) {
        const quarantineKey = `${key}:invalid:${Date.now()}`;
        localStorage.setItem(quarantineKey, JSON.stringify(invalid));
        log.chart.warn("INVALID_DRAWINGS_QUARANTINED", {
          symbol: state.file?.symbol,
          invalidCount: invalid.length,
          validCount: state.drawings.length,
          quarantineKey,
        });
      }
      localStorage.setItem(key, JSON.stringify(state.drawings));
    } catch (error) { log.chart.warn("DRAWING_BROWSER_STORAGE_FAILED", { message: error.message }); }
  } catch (error) {
    if ((state.file?.chartId || state.file?.id) !== fileIdentity) return;
    state.drawings = drawingArray(state.drawings);
    log.chart.error("DRAWING_STORAGE_READ_FAILED", error, {
      key: storageKey(),
    });
  }
  state.selected = null;
  updateToolbar();
  renderObjectTree();
  drawAll();
}
let restoringCalculationHistory = false;
function updateHistoryButtons(active = chartWorkspaceActive()) {
  $("#undoBtn").disabled = !active || restoringCalculationHistory || !state.history?.length;
  $("#redoBtn").disabled = !active || restoringCalculationHistory || !state.redo?.length;
}
function checkpoint(snapshot = historySnapshot()) {
  state.history.push(snapshot);
  if (state.history.length > 80) state.history.shift();
  state.redo = [];
  updateHistoryButtons();
}
function historySnapshot(includeIndicatorForm = false) {
  const snapshot = normalizeHistorySnapshot(
    { drawings: state.drawings, indicatorObjects: state.indicator.objects },
    {},
  );
  snapshot.indicatorCalculationKey = state.indicator.calculationKey || null;
  snapshot.drawingsVisible = state.drawingsVisible;
  snapshot.drawingsLocked = state.drawingsLocked;
  snapshot.objectFolders = clone(state.objectFolders);
  if (includeIndicatorForm) {
    snapshot.indicatorForm = captureIndicatorForm();
    snapshot.indicatorOverrides = readIndicatorOverrides();
    snapshot.activeTemplateName = activeTemplateName;
  }
  return snapshot;
}
function restoreHistorySnapshot(snapshot) {
  const normalized = normalizeHistorySnapshot(snapshot, historySnapshot());
  state.drawings = normalized.drawings;
  state.drawingsVisible = snapshot.drawingsVisible ?? state.drawingsVisible;
  state.drawingsLocked = snapshot.drawingsLocked ?? state.drawingsLocked;
  if (snapshot.objectFolders) {
    state.objectFolders = clone(snapshot.objectFolders);
    saveObjectTreePreferences();
  }
  if (snapshot.indicatorForm) {
    activeTemplateName = snapshot.activeTemplateName;
    writeIndicatorOverrides(snapshot.indicatorOverrides);
    applyIndicatorForm(snapshot.indicatorForm);
    saveIndicatorConfiguration();
    saveChartIndicatorContext();
    renderTemplates();
  }
  const sameCalculation = (snapshot?.indicatorCalculationKey || null)
    === (state.indicator.calculationKey || null);
  if (sameCalculation) {
    const savedPositions = new Map(normalized.indicatorObjects
      .filter(isIndicatorPosition).map(item => [item.id, item]));
    const positions = state.indicator.objects.filter(isIndicatorPosition).map(item =>
      withPositionOverrides(item, savedPositions.get(item.id) ?? item));
    state.indicator.objects = [...normalized.indicatorObjects.filter(item => !isIndicatorPosition(item)), ...positions];
    state.indicator.objectMap = new Map(state.indicator.objects.map((item) => [item.id, item]));
  } else if (state.indicator.results) {
    // Keep the drawing undo stack, but project indicator output from the
    // current payload instead of reviving a stale calculation snapshot.
    rebuildIndicatorObjects();
  } else {
    state.indicator.objects = [];
    state.indicator.objectMap = new Map();
  }
  state.indicator.selectedObjectId = null;
  state.selected = null;
  state.selectedIds = [];
  state.treeSelectedIds = [];
  state.draft = null;
  state.interaction = null;
  updateHistoryButtons();
  syncDrawingVisibilityButton();
  saveDrawings();
  if (typeof saveIndicatorObjectOverrides === "function") saveIndicatorObjectOverrides();
  updateToolbar();
  renderObjectTree();
  drawAll();
}
const interfaceScale = () => Number(document.documentElement.style.zoom) || chartSettings.zoom / 100;
function resize() {
  const width = chartElement.clientWidth, height = chartElement.clientHeight;
  const pixels = devicePixelRatio * interfaceScale();
  chart.resize(width, height);
  canvas.width = width * pixels;
  canvas.height = height * pixels;
  canvas.style.width = width + "px";
  canvas.style.height = height + "px";
  ctx.setTransform(pixels, 0, 0, pixels, 0, 0);
  viewAnchorCache.invalidate();
  drawAll();
}
if (typeof ResizeObserver === "function") {
  new ResizeObserver(resize).observe(chartElement);
} else {
  window.addEventListener("resize", resize);
}
const viewAnchorCache = createViewAnchorCache();
const DRAWING_TIME_LOOKUP_LIMIT = 32_768;
const drawingTimeLookup = new Map();
let drawingTimeLookupSource = null;
let overlayFrame = null;

function drawingRawIndex(time) {
  if (drawingTimeLookupSource !== state.data) {
    drawingTimeLookupSource = state.data;
    drawingTimeLookup.clear();
  }
  const cached = drawingTimeLookup.get(time);
  if (cached !== undefined) return cached;
  const index = rawIndexAtTime(state.data, time);
  if (drawingTimeLookup.size < DRAWING_TIME_LOOKUP_LIMIT) drawingTimeLookup.set(time, index);
  return index;
}

function chartViewAnchors() {
  const render = state.chartRender;
  if (!render?.displayCount) return [];
  return viewAnchorCache.get(state.chartViewRevision, render.display, () => {
    // Display rows start at evenly spaced raw indices, even across market
    // gaps. Two endpoints describe the entire linear logical time scale.
    const scale = chart.timeScale();
    const last = render.displayCount - 1;
    return (last ? [0, last] : [0]).flatMap((index) => {
      const coordinate = scale.logicalToCoordinate(index);
      return Number.isFinite(coordinate) ? [{ rawIndex: render.start + index * render.stride, coordinate }] : [];
    });
  });
}
function canonicalTimeAtCoordinate(x) {
  if (state.chartRender?.fullData) return chart.timeScale().coordinateToTime(x);
  const anchors = chartViewAnchors();
  const first = anchors[0]?.coordinate;
  const last = anchors.at(-1)?.coordinate;
  if (anchors.length > 1 && x >= Math.min(first, last) && x <= Math.max(first, last)) {
    const rawTime = coordinateToRawTime(state.data, x, anchors);
    if (rawTime != null) return rawTime;
  }
  return chart.timeScale().coordinateToTime(x);
}
function coordinateAtCandleTime(time) {
  const index = drawingRawIndex(time);
  // Keep the exact-series contract for manual points between chart candles.
  if (state.chartRender?.fullData && !Number.isInteger(index)) return null;
  return rawIndexToCoordinate(index, overlayFrame?.anchors ?? chartViewAnchors());
}
function measureRawCandleSpacing() {
  const scale = chart.timeScale();
  const left = scale.logicalToCoordinate(0);
  const right = scale.logicalToCoordinate(1);
  return left == null || right == null ? 0 : (right - left) / (state.chartRender?.stride || 1);
}
function rawCandleSpacing() {
  return overlayFrame?.spacing ?? measureRawCandleSpacing();
}
function overlayPriceCoordinate(price) {
  const cache = overlayFrame?.prices;
  if (!cache) return series.priceToCoordinate(price);
  const cached = cache.get(price);
  if (cached !== undefined) return cached;
  const value = series.priceToCoordinate(price);
  cache.set(price, value);
  return value;
}
function canonicalCoordinateAtTime(time) {
  const target = Number(time);
  const first = state.data[0], last = state.data.at(-1);
  const edge = target < Number(first?.time) ? first : target > Number(last?.time) ? last : null;
  if (!edge) return coordinateAtCandleTime(target);
  const x = coordinateAtCandleTime(Number(edge.time));
  return x == null ? null : x + ((target - Number(edge.time)) / state.tf) * rawCandleSpacing();
}
function positionCoordinateAtTime(time) {
  return positionTimeToCoordinate({
    candles: state.data, time, timeframe: state.tf,
    timeToCoordinate: canonicalCoordinateAtTime,
    barSpacing: rawCandleSpacing(),
  });
}
function point(e, positionCoordinates = false) {
  // Coordinate conversion must use the actual Lightweight Charts surface.
  // The shell may have additional chrome or change its geometry when panels
  // are pinned, while drawings are anchored exclusively to the chart canvas.
  const r = chartElement.getBoundingClientRect(),
    x = (e.clientX - r.left) / interfaceScale(),
    y = (e.clientY - r.top) / interfaceScale();
  const result = {
    x,
    y,
    time: canonicalTimeAtCoordinate(x),
    price: series.coordinateToPrice(y),
  };
  // The chart library returns null to the right of the last bar. Drawings are
  // intentionally allowed there, so synthesize a stable future time instead
  // of clamping the point to the final candle.
  if (state.data.length && (result.time == null || result.price == null)) {
    const range = chart.timeScale().getVisibleLogicalRange();
    const from = range?.from ?? 0;
    const to = range?.to ?? Math.max(0, state.data.length - 1);
    const logical = from + (Math.max(0, Math.min(x, canvas.clientWidth)) / Math.max(1, canvas.clientWidth)) * (to - from);
    const candle = state.data[Math.max(0, Math.min(state.data.length - 1, Math.round(logical)))];
    if (result.time == null) {
      const first = state.data[0];
      const last = state.data.at(-1);
      const firstX = coordinateAtCandleTime(Number(first.time));
      const lastX = coordinateAtCandleTime(Number(last.time));
      const spacing = rawCandleSpacing();
      if (spacing > 0 && Number.isFinite(lastX) && x > lastX)
        result.time = Number(last.time) + Math.round((x - lastX) / spacing) * state.tf;
      else if (spacing > 0 && Number.isFinite(firstX) && x < firstX)
        result.time = Math.max(1, Number(first.time) + Math.round((x - firstX) / spacing) * state.tf);
      else result.time = candle?.time ?? null;
    }
    if (result.price == null) {
      let high = -Infinity, low = Infinity;
      for (const item of state.data) {
        high = Math.max(high, Number(item.high));
        low = Math.min(low, Number(item.low));
      }
      if (Number.isFinite(high) && Number.isFinite(low)) {
        result.price = high - (Math.max(0, Math.min(y, canvas.clientHeight)) / Math.max(1, canvas.clientHeight)) * (high - low || 1);
      }
    }
  }
  if (state.data.length && (positionCoordinates || isPosition(state.draft) || isPosition({ type: state.tool }) ||
      (state.interaction?.id && isPosition(selected())))) {
    const firstTime = Number(state.data[0].time), lastTime = Number(state.data.at(-1).time);
    const firstX = positionCoordinateAtTime(firstTime), lastX = positionCoordinateAtTime(lastTime);
    if (Number.isFinite(lastX) && x > lastX) {
      const spacing = positionCoordinateAtTime(lastTime + state.tf) - lastX;
      if (spacing > 0) result.time = lastTime + Math.round((x - lastX) / spacing) * state.tf;
    } else if (Number.isFinite(firstX) && x < firstX) {
      const spacing = firstX - positionCoordinateAtTime(firstTime - state.tf);
      if (spacing > 0) result.time = Math.max(1, firstTime + Math.round((x - firstX) / spacing) * state.tf);
    }
  }
  if (state.magnet && result.time != null && state.data.length) {
    let lo = 0, hi = state.data.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (state.data[mid].time < result.time) lo = mid + 1;
      else hi = mid;
    }
    const candle = state.data[lo];
    const prices = [candle.open, candle.high, candle.low, candle.close];
    result.time = candle.time;
    result.price = prices.reduce((best, value) =>
      Math.abs(value - result.price) < Math.abs(best - result.price) ? value : best,
    );
  }
  return result;
}
function isDrawingSurface(p) {
  return p && p.x >= 0 && p.y >= 0 &&
    p.x < chart.timeScale().width() &&
    p.y < canvas.clientHeight - chart.timeScale().height();
}
function xy(p) {
  if (!validDrawingPoint(p)) {
    log.chart.warn("INVALID_DRAWING_POINT_SKIPPED", {
      point: p ?? null,
    });
    return null;
  }
  const time = Number(p.time);
  // Drawings are anchored exclusively to market time and price.  Logical
  // indexes are viewport-relative and caused a completed drawing to shift
  // after the chart recalculated its scale or aggregation.
  return {
    x: canonicalCoordinateAtTime(time),
    y: overlayPriceCoordinate(Number(p.price)),
  };
}
function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}
const dashPatterns = { dash: [9, 6], dot: [1, 4], solid: [] };
function styleOf(d) {
  return d.style || drawingStyleDefaults;
}
function dash(s) {
  return s === "dash" || s === "dot" ? dashPatterns[s] : dashPatterns.solid;
}
function valid(q) {
  return q && q.x != null && q.y != null;
}
function handle(q) {
  ctx.beginPath();
  ctx.arc(q.x, q.y, 5, 0, Math.PI * 2);
  ctx.fillStyle = "#fff";
  ctx.fill();
  ctx.strokeStyle = "#2962ff";
  ctx.lineWidth = 2;
  ctx.setLineDash([]);
  ctx.stroke();
}
function isPosition(d) {
  return d?.type === "long" || d?.type === "short";
}
function storePositionEdit(item, previous, edited) {
  if (isIndicatorPosition(item)) saveIndicatorPositionEdit(item, previous, edited, state.data, state.tf);
  else Object.assign(item, edited);
}
function applyPositionEdit(item, previous, edited) {
  checkpoint();
  storePositionEdit(item, previous, edited);
  if (isIndicatorPosition(item)) saveIndicatorObjectOverrides();
  else saveDrawings();
  updateToolbar();
  drawAll();
}
function positionGeometry(d) {
  return calculatePositionGeometry(d, {
    candles: state.data, timeframe: state.tf,
    timeToX: positionCoordinateAtTime, priceToY: overlayPriceCoordinate,
  });
}
function drawPosition(d, selected, geometry = positionGeometry(d)) {
  if (!geometry) return;
  const { left, right, handles } = geometry;
  const s = styleOf(d);
  const padding = Math.max(100, s.width);
  if (overlayFrame && (Math.max(left, right) < -padding || Math.min(left, right) > overlayFrame.width + padding)) return;
  ctx.save();
  paintPositionBoxes(ctx, geometry, s);
  paintPositionRatio(ctx, geometry, (left + right) / 2, s.stroke);
  ctx.restore();
  if (selected && !d.locked) handles.forEach(handle);
}
const fibLevels = [0, 0.618, 1];
function fibLabel(d, level) {
  const price = Number(d.b.price) + (Number(d.a.price) - Number(d.b.price)) * level;
  return `${level} (${fibPriceFormat.format(price)})`;
}
const measureLabelHits = new Map();
function measureLabelContains(drawing, { x, y }) {
  const bounds = measureLabelHits.get(drawing);
  return bounds && x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom;
}

function measureRangeAt(point) {
  const drawing = hitTest(point);
  if (!measureLabelContains(drawing, point)) return null;
  const bounds = measureLabelHits.get(drawing);
  const stats = calculateMeasureStats(drawing.a, drawing.b || drawing.a, state.data, symbolPipSize(state.file?.symbol));
  return { bounds, ...measureRangeText(stats, chartSettings.priceDecimals) };
}
async function copyChartLabel(text, message) {
  try {
    await copyTextToClipboard(text);
    toast(message, "success");
  } catch {
    toast("Unable to copy the value", "error");
  }
}

function drawOne(d, selected, width, height, measureCards) {
  if (d.type === INDICATOR_COPY) {
    drawIndicatorCopy(ctx, d, indicatorCopyCoordinate, height);
    if (selected) {
      ctx.save();
      ctx.strokeStyle = "#3157d5";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      for (const hit of indicatorCopyHits(d, indicatorCopyCoordinate)) drawOverlaySelection(hit);
      ctx.restore();
    }
    return;
  }
  if (isPosition(d)) {
    drawPosition(d, selected);
    return;
  }
  const s = styleOf(d);
  // Freehand drawings can straddle the visible range.  Their legacy a/b
  // endpoints are metadata only; rejecting either endpoint used to hide the
  // entire stroke while it was being moved.
  if (["brush", "path"].includes(d.type)) {
    const pad = Math.max(7, s.width * 5); // Include handles and canvas miter joins.
    let earliest = d.preview ? Number(d.preview.time) : Infinity;
    let latest = d.preview ? Number(d.preview.time) : -Infinity;
    for (const point of d.points || []) {
      earliest = Math.min(earliest, Number(point?.time));
      latest = Math.max(latest, Number(point?.time));
    }
    if (earliest <= latest) {
      const left = canonicalCoordinateAtTime(earliest), right = canonicalCoordinateAtTime(latest);
      if ((right != null && right < -pad) || (left != null && left > width + pad)) return;
    }
    const pts = (d.points || []).map(xy).filter(valid);
    if (d.type === "path" && d.preview) {
      const preview = xy(d.preview);
      if (valid(preview)) pts.push(preview);
    }
    if (!pts.length) return;
    ctx.save();
    ctx.strokeStyle = s.stroke;
    ctx.lineWidth = s.width;
    ctx.setLineDash(dash(s.style));
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
    ctx.restore();
    if (selected && !d.locked && d.type === "path") pts.forEach(handle);
    return;
  }
  const a = xy(d.a),
    b = xy(d.b || d.a);
  if (!valid(a) || !valid(b)) return;
  const pad = Math.max(10, s.width * 5 + 10);
  const leftAnchor = Math.min(a.x, b.x), rightAnchor = Math.max(a.x, b.x);
  if (d.type === "measure" && (Math.max(a.y, b.y) < -pad || Math.min(a.y, b.y) > height + pad)) return;
  const entirelyLeft = rightAnchor < -pad, entirelyRight = leftAnchor > width + pad;
  if (entirelyLeft || entirelyRight) {
    if (["line", "arrow", "rect", "circle", "channel", "rr", "measure"].includes(d.type)) return;
    // Leave room for labels that extend past the object's time anchors.
    if (d.type === "fib" && (entirelyRight ||
        rightAnchor + 7 + Math.max(...fibLevels.map((level) => fibLabel(d, level).length)) * 11 < -pad)) return;
  }
  ctx.save();
  ctx.strokeStyle = s.stroke;
  ctx.fillStyle = rgba(s.fill, s.opacity);
  ctx.lineWidth = s.width;
  ctx.setLineDash(dash(s.style));
  ctx.beginPath();
  if (d.type === "hline") {
    ctx.moveTo(0, a.y);
    ctx.lineTo(width, a.y);
  } else if (d.type === "hray") {
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(width, a.y);
  } else if (d.type === "vline") {
    ctx.moveTo(a.x, 0);
    ctx.lineTo(a.x, height);
  } else if (d.type === "rect") {
    ctx.rect(a.x, a.y, b.x - a.x, b.y - a.y);
    ctx.fill();
  } else if (d.type === "circle") {
    ctx.ellipse(
      (a.x + b.x) / 2,
      (a.y + b.y) / 2,
      Math.abs(b.x - a.x) / 2,
      Math.abs(b.y - a.y) / 2,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  } else if (d.type === "rr") {
    ctx.setLineDash([]);
    ctx.lineWidth = 0.75;
    ctx.font = '500 11px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = "right";
    ctx.textBaseline = "bottom";
    for (const { price, label, color } of riskRewardLevels(d)) {
      const y = overlayPriceCoordinate(price);
      if (!Number.isFinite(y) || y < 0 || y > height) continue;
      ctx.beginPath();
      ctx.moveTo(leftAnchor, y);
      ctx.lineTo(rightAnchor, y);
      ctx.strokeStyle = ctx.fillStyle = color;
      ctx.stroke();
      ctx.fillText(label, Math.min(rightAnchor - 2, width - 2), y - 2);
    }
    ctx.beginPath();
  } else if (d.type === "fib") {
    const left = leftAnchor, right = rightAnchor;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    for (const level of fibLevels) {
      const y = b.y + (a.y - b.y) * level,
        highlight = level === 0.618;
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
      ctx.strokeStyle = highlight ? "#ff8a4c" : "#cbd0d7";
      ctx.lineWidth = highlight ? 1.5 : 1;
      ctx.setLineDash([]);
      ctx.stroke();
      ctx.fillStyle = highlight ? "#ff7a3d" : "#b6bcc6";
      ctx.font = `${highlight ? 700 : 500} 11px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.fillText(fibLabel(d, level), right + 7, y);
    }
    ctx.beginPath();
  } else if (d.type === "channel") {
    const offset = 34;
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(b.x, b.y + offset);
    ctx.lineTo(a.x, a.y + offset);
    ctx.closePath();
    ctx.fill();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.moveTo(a.x, a.y + offset);
    ctx.lineTo(b.x, b.y + offset);
  } else if (d.type === "measure") {
    const top = Math.min(a.y, b.y), bottom = Math.max(a.y, b.y);
    const middleX = (a.x + b.x) / 2, middleY = (top + bottom) / 2;
    ctx.rect(leftAnchor, top, rightAnchor - leftAnchor, bottom - top);
    ctx.fill();
    ctx.strokeStyle = rgba(s.stroke, 0.48);
    ctx.stroke();
    ctx.beginPath();
    ctx.strokeStyle = rgba(s.stroke, 0.26);
    ctx.moveTo(leftAnchor, middleY);
    ctx.lineTo(rightAnchor, middleY);
    ctx.moveTo(middleX, top);
    ctx.lineTo(middleX, bottom);
    ctx.stroke();
    measureCards.push({ drawing: d, area: { left: leftAnchor, right: rightAnchor, top, bottom } });
    ctx.beginPath();
  } else if (d.type === "text") {
    ctx.font = `600 ${d.textSize || 12 + s.width * 2}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.fillStyle = s.stroke;
    ctx.fillText(d.text, a.x, a.y);
  } else {
    ctx.moveTo(a.x, a.y);
    const ex = d.type === "ray" ? width : b.x,
      ey =
        d.type === "ray"
          ? a.y + ((width - a.x) * (b.y - a.y)) / (b.x - a.x || 1)
          : b.y;
    ctx.lineTo(ex, ey);
    if (d.type === "arrow") {
      const angle=Math.atan2(ey-a.y,ex-a.x),size=9;
      ctx.lineTo(ex-size*Math.cos(angle-.55),ey-size*Math.sin(angle-.55));
      ctx.moveTo(ex,ey);ctx.lineTo(ex-size*Math.cos(angle+.55),ey-size*Math.sin(angle+.55));
    }
  }
  ctx.stroke();
  ctx.restore();
  if (d.type === "vline" && a.x >= 0 && a.x <= width) {
    const label = formatChartAxisTime(d.a.time, chartSettings.labelTimeFormat), labelY = height - 21;
    ctx.save();
    ctx.font = '500 10px "SF Mono", Consolas, ui-monospace, monospace';
    const labelWidth = ctx.measureText(label).width + 12;
    const labelX = a.x - labelWidth / 2;
    ctx.fillStyle = s.stroke;
    ctx.fillRect(labelX, labelY, labelWidth, 19);
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, labelX + labelWidth / 2, labelY + 9.5);
    ctx.restore();
  }
  if (selected && !d.locked && d.type === "path") {
    (d.points || []).map(xy).filter(valid).forEach(handle);
  } else if (selected && !d.locked) {
    handle(a);
    if (!["hline", "hray", "vline", "text"].includes(d.type)) handle(b);
  }
}
function indicatorObject(id) {
  return state.indicator.objectMap.get(id);
}
function removeInvalidIndicatorCalculations(payload) {
  for (const group of Object.values(payload?.directions || {})) {
    for (const key of ["blueLines", "aZones", "sZones", "eZones", "stopAlls", "orderAudit", "primaryHighs", "primaryLows", "matchingBehaviorLegs"]) {
      if (Array.isArray(group[key]))
        group[key] = group[key].filter((item) => item.calculationValid !== false);
    }
  }
  return payload;
}
function withPositionOverrides(item, source) {
  return {
    ...item,
    color: source?.color ?? "#2962ff",
    width: source?.width,
    lineStyle: source?.lineStyle,
    positionEdit: source?.positionEdit,
    customized: Boolean(source?.customized),
    hidden: Boolean(source?.hidden),
    locked: source?.locked !== false,
  };
}
function rebuildIndicatorObjects({ preserveOverrides = false, resetOverrides = false } = {}) {
  const output = [];
  if (!state.indicator.results) {
    state.indicator.objects = output;
    state.indicator.objectMap = new Map();
    renderObjectTree();
    return;
  }
  const priorObjects = resetOverrides ? new Map() : state.indicator.objectMap;
  const previous = preserveOverrides ? priorObjects : new Map();
  const storedOverrides = resetOverrides ? {} : readIndicatorOverrides();
  const add = (item) => {
    if (isIndicatorPosition(item)) {
      item.copyLabel = item.name;

      output.push(withPositionOverrides(item, priorObjects.get(item.id) ?? storedOverrides[item.id]));
      return;
    }
    const stable = item.type === "indicator-liquidity";
    const old = (stable ? priorObjects : previous).get(item.id);
    const stored = preserveOverrides || stable ? storedOverrides[item.id] : null;
    // A provisional result may shift array positions. Carry an override only
    // when the same object still occupies that position.
    const sameObject = old?.type === item.type && old?.time === item.time;
    const source = sameObject && (old.customized || old.hidden || old.locked === false)
      ? old : (!old || sameObject ? stored : null);
    const preserved = source ? {
      liquidityEdit: source.liquidityEdit,
      offsetTime: source.offsetTime,
      offsetPrice: source.offsetPrice,
      color: source.color,
      fill: source.fill,
      width: source.width,
      lineStyle: source.lineStyle,
      opacity: source.opacity,
      text: source.text,
      size: source.size,
      weight: source.weight,
      customized: Boolean(source.customized || source.offsetTime || source.offsetPrice),
      hidden: Boolean(source.hidden),
      locked: source.locked == null ? true : Boolean(source.locked),
    } : {};
    // A fresh calculation never receives prior UI state. Explicit context
    // restoration may restore the user's edits for that same cached result.
    output.push({ locked: true, hidden: false, ...item, ...preserved });
  };
  for (const [direction, group] of Object.entries(state.indicator.results.directions)) {
    primaryVisualObjects(group, direction, state.indicator.settings).forEach(add);
    indicatorPositionObjects(group, direction).forEach(add);
    liquidityVisualObjects(group, direction).forEach(add);
    const behaviorOrders = [
      ...(group.sZones || []),
      ...(group.eZones || []),
      ...(group.stopAlls || []),
    ].filter((item) => item.calculationValid !== false);
    const representedOrderKeys = new Set(
      behaviorOrders
        .filter((item) => item.orderFirstIndex != null && item.orderBreakIndex != null)
        .map((item) => `${item.orderFirstIndex}:${item.orderBreakIndex}`),
    );
    (group.reactions || []).forEach((item, index) => add({ id: `indicator:${direction}:reaction:${index}`, type: "indicator-reaction", name: `${direction} Reaction ${index + 1}`, copyLabel: `${direction} Reaction`, time: item.firstTime, price: item.boxTop, color: direction === "bullish" ? state.indicator.settings.bullBorder : state.indicator.settings.bearBorder }));
    (group.blueLines || []).forEach((item, index) => add({ id: `indicator:${direction}:blue:${index}`, type: "indicator-blue", name: `Blue Line ${index + 1}`, copyLabel: "Blue Line", time: item.sourceTime, price: item.linePrice, color: state.indicator.settings.blueColor }));
    (group.aZones || []).forEach((item, index) => add({ id: `indicator:${direction}:a:${index}`, type: "indicator-label", name: `A ${index + 1}`, copyLabel: "A", text: "A", size: state.indicator.settings.aSize ?? INDICATOR_MARKER_DEFAULTS.aSize, weight: 500, time: item.sourceTime, price: item.price, color: state.indicator.settings.aColor || "#7c3aed" }));
    (group.sZones || []).forEach((item, index) => {
      add({ id: `indicator:${direction}:s:${index}`, type: "indicator-label", name: `S ${index + 1}`, copyLabel: behaviorCopyLabel("S", item.color, item.trueFalse), text: "S", size: INDICATOR_MARKER_DEFAULTS.sSize, weight: 500, time: item.sourceTime, price: item.price, color: item.color === "red" ? "#f23645" : "#2563eb" });
      if (item.calculationValid !== false && item.orderFirstTime != null)
        add({ id: `indicator:${direction}:s-order:${index}`, type: "indicator-order", name: `S order ${index + 1}`, copyLabel: "S order", time: item.orderFirstTime, price: item.orderStopLevel, color: state.indicator.settings.orderColor });
    });
    (group.eZones || []).forEach((item, index) => {
      const family = item.family === "red" ? "red" : "blue";
      const eName = `E${item.number}`;
      const eColor = family === "red" ? "#7f1d1d" : "#1e3a8a";
      add({ id: `indicator:${direction}:e:${index}`, type: "indicator-label", name: eName, copyLabel: behaviorCopyLabel(eName, family, item.trueFalse), text: eName, size: INDICATOR_MARKER_DEFAULTS.eSize, weight: 600, time: item.sourceTime, price: item.price, color: eColor });
      if (item.orderFirstTime != null) {
        add({ id: `indicator:${direction}:e-order:${index}`, type: "indicator-order", name: `${eName} order`, time: item.orderFirstTime, price: item.orderStopLevel, color: state.indicator.settings.orderColor });
      }
      if (
        String(item.parentType).toUpperCase() === "E" &&
        Number(item.parentStopIndex) - Number(item.parentSourceIndex) > 350
      )
        add({ id: `indicator:${direction}:e-stop:${index}`, type: "indicator-stop", name: `E${Math.max(1, Number(item.number) - 1)} stop`, time: item.parentSourceTime, price: item.parentPrice, color: state.indicator.settings.eStopColor });
    });
    (group.stopAlls || []).forEach((item, index) => {
      const name = `StopAll${item.number}`;
      add({ id: `indicator:${direction}:stopall:${index}`, type: "indicator-label", name, copyLabel: stopAllReportLabel(item, group), text: String(item.number), size: INDICATOR_MARKER_DEFAULTS.stopAllSize, weight: 600, time: item.sourceTime, price: item.price, color: "#ff9800" });
      if (item.orderFirstTime != null) {
        add({ id: `indicator:${direction}:stopall-order:${index}`, type: "indicator-order", name: `${name} order`, time: item.orderFirstTime, price: item.orderStopLevel, color: state.indicator.settings.orderColor });
      }
    });
    (group.orderAudit || []).forEach((item, index) => {
      const key = `${item.firstIndex}:${item.breakIndex}`;
      if (representedOrderKeys.has(key)) return;
      if (item.boxTop == null || item.boxBottom == null || item.boxTopSourceTime == null || item.boxBottomSourceTime == null) return;
      add({ id: `indicator:${direction}:audit-order:${item.firstIndex}:${item.breakIndex}`, type: "indicator-order", name: `Order audit ${index + 1}`, copyLabel: "Order audit", time: item.firstTime, price: item.stopLevel, color: state.indicator.settings.orderColor });
    });
    const seenStops = new Set();
    behaviorOrders.forEach((item) => {
      if (item.orderStopSourceIndex == null || item.orderStopLevel == null) return;
      const key = [item.orderDirection, item.orderFirstIndex, item.orderStopSourceIndex].join(":");
      if (seenStops.has(key)) return;
      seenStops.add(key);
      add({ id: `indicator:${direction}:stop:${key}`, type: "indicator-stop", name: `Order stop ${seenStops.size}`, copyLabel: "Order stop", time: item.orderStopSourceTime, price: item.orderStopLevel, color: state.indicator.settings.orderStopColor });
    });
  }
  for (const { direction, group, objectOffsets } of indicatorCalculationSegments(state.indicator.results)) {
    indicatorDecorationObjects(group, direction, state.indicator.settings, objectOffsets).forEach(add);
    trendVisualObjects(group, state.indicator.settings).forEach(add);
    if (group.positionBreakout) add(positionBreakoutObject(group.positionBreakout, direction, state.indicator.settings));
  }
  const extensions = extendedPrimaryVisualObjects(state.indicator.results.extendedPrimary, state.indicator.settings);
  extensions.forEach(add);
  extendedPrimaryOrderObjects(extensions, state.indicator.settings).forEach(add);
  state.indicator.objects = output;
  state.indicator.objectMap = new Map(output.map((item) => [item.id, item]));
  const oldSelected = priorObjects.get(state.indicator.selectedObjectId);
  const newSelected = state.indicator.objectMap.get(state.indicator.selectedObjectId);
  const sameSelected = oldSelected && newSelected && (isIndicatorPosition(newSelected)
    || (preserveOverrides && oldSelected.time === newSelected.time && oldSelected.type === newSelected.type));
  if (!sameSelected) state.indicator.selectedObjectId = null;
  saveIndicatorObjectOverrides();
  updateToolbar();
  renderObjectTree();
}
function indicatorOffset(item) {
  return {
    time: Number.isFinite(Number(item?.offsetTime)) ? Number(item.offsetTime) : 0,
    price: Number.isFinite(Number(item?.offsetPrice)) ? Number(item.offsetPrice) : 0,
  };
}
const noIndicatorOffset = { x: 0, y: 0 };
function indicatorOffsetPixels(item) {
  if (!item) return noIndicatorOffset;
  const offset = indicatorOffset(item);
  if ((!offset.time && !offset.price) || !Number.isFinite(Number(item?.time)) || !Number.isFinite(Number(item?.price))) {
    return noIndicatorOffset;
  }
  const baseX = indicatorTimeToCoordinate(Number(item.time));
  const nextX = indicatorTimeToCoordinate(Number(item.time) + offset.time);
  const baseY = overlayPriceCoordinate(Number(item.price));
  const nextY = overlayPriceCoordinate(Number(item.price) + offset.price);
  return {
    x: Number.isFinite(baseX) && Number.isFinite(nextX) ? nextX - baseX : 0,
    y: Number.isFinite(baseY) && Number.isFinite(nextY) ? nextY - baseY : 0,
  };
}
function offsetIndicatorPoint(item, x, y) {
  const offset = indicatorOffsetPixels(item);
  return { x: x + offset.x, y: y + offset.y };
}
function offsetIndicatorRect(item, x1, y1, x2, y2) {
  const offset = indicatorOffsetPixels(item);
  return { x1: x1 + offset.x, y1: y1 + offset.y, x2: x2 + offset.x, y2: y2 + offset.y };
}
function nearestRangeCandle(clientX) {
  if (!state.data.length) return null;
  const rect = chartElement.getBoundingClientRect();
  const x = Math.max(0, Math.min(chartElement.clientWidth, (clientX - rect.left) / interfaceScale()));
  const target = canonicalTimeAtCoordinate(x);
  if (target == null) return state.data[Math.max(0, Math.min(state.data.length - 1, Math.round((x / Math.max(1, rect.width)) * (state.data.length - 1))))];
  let low = 0, high = state.data.length - 1;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (Number(state.data[mid].time) < Number(target)) low = mid + 1;
    else high = mid;
  }
  const next = state.data[low], previous = state.data[low - 1];
  return previous && Math.abs(Number(previous.time) - target) <= Math.abs(Number(next.time) - target) ? previous : next;
}
const rangeHandleLabels = new WeakMap();
function syncIndicatorRangeHandles() {
  const root = $("#indicatorRangeHandles");
  if (!root) return;
  const active = chartWorkspaceActive() && state.data.length > 0;
  root.classList.toggle("hidden", !active);
  if (root.getAttribute("aria-hidden") !== String(!active)) root.setAttribute("aria-hidden", String(!active));
  if (!active) return;
  const first = Number(state.data[0].time), last = Number(state.data.at(-1).time);
  const normalized = normalizeIndicatorRange(
    Number.isFinite(state.indicatorRange.from) ? state.indicatorRange.from : parseTehranInput($("#indicatorFrom")?.value || "") || first,
    Number.isFinite(state.indicatorRange.to) ? state.indicatorRange.to : parseTehranInput($("#indicatorTo")?.value || "") || last,
    state.data,
  );
  if (!normalized) return;
  state.indicatorRange.from = normalized.from;
  state.indicatorRange.to = normalized.to;
  state.indicatorRange.fromIndex = normalized.fromIndex;
  state.indicatorRange.toIndex = normalized.toIndex;
  const handleInset = 14;
  const maxX = Math.max(handleInset, (overlayFrame?.width ?? chartElement.clientWidth) - handleInset);
  for (const side of ["from", "to"]) {
    const time = Number(state.indicatorRange[side]);
    const rawX = canonicalCoordinateAtTime(time);
    const calculatedX = Number.isFinite(rawX) ? Math.max(handleInset, Math.min(maxX, rawX)) : null;
    // Range grips stay attached to their selected candle time. A cached screen
    // coordinate becomes stale after pan or zoom and detaches the grip.
    const x = calculatedX;
    const handle = $(`#range${side === "from" ? "From" : "To"}Handle`);
    const guide = $(`#range${side === "from" ? "From" : "To"}Guide`);
    if (!Number.isFinite(x) || !handle || !guide) continue;
    const left = `${x}px`;
    if (handle.style.left !== left) handle.style.left = left;
    if (guide.style.left !== left) guide.style.left = left;
    if (rangeHandleLabels.get(handle) === time) continue;
    rangeHandleLabels.set(handle, time);
    const label = `${side.toUpperCase()}  ${formatTehran(time, false)}`;
    handle.querySelector(".range-handle-tip").textContent = label;
    handle.setAttribute("aria-label", label);
    const guideLabel = guide.querySelector("span");
    if (guideLabel) guideLabel.textContent = label;
  }
}
function commitIndicatorRangeInputs() {
  if (!Number.isFinite(state.indicatorRange.from) || !Number.isFinite(state.indicatorRange.to)) return;
  setDateTimeValue("#indicatorFrom", inputFromTehran(state.indicatorRange.from));
  setDateTimeValue("#indicatorTo", inputFromTehran(state.indicatorRange.to));
}
for (const target of ["#indicatorFrom", "#indicatorTo"]) {
  $(target)?.addEventListener("change", () => {
    syncIndicatorRangeHandles();
    commitIndicatorRangeInputs();
  });
}
for (const side of ["from", "to"]) {
  const handle = $(`#range${side === "from" ? "From" : "To"}Handle`);
  if (!handle) continue;
  const finishRangeDrag = () => {
    if (state.indicatorRange.dragging !== side) return;
    commitIndicatorRangeInputs();
    state.indicatorRange.dragging = null;
    state.indicatorRange.preview = false;
    handle.classList.remove("is-dragging");
    $("#indicatorRangeHandles").classList.remove("is-preview");
    syncIndicatorRangeHandles();
  };
  handle.addEventListener("pointerdown", (event) => {
    if (!chartWorkspaceActive()) return;
    event.preventDefault();
    event.stopPropagation();
    state.indicatorRange.dragging = side;
    state.indicatorRange.preview = true;
    handle.classList.add("is-dragging");
    handle.setPointerCapture?.(event.pointerId);
    $("#indicatorRangeHandles").classList.add("is-preview");
    syncIndicatorRangeHandles();
  });
  handle.addEventListener("pointermove", (event) => {
    if (state.indicatorRange.dragging !== side) return;
    event.preventDefault();
    const candle = nearestRangeCandle(event.clientX);
    if (!candle) return;
    const time = Number(candle.time);
    const index = lowerBoundTime(state.data, time);
    if (Number(state.data[index]?.time) !== time) return;
    const moved = moveIndicatorRange(state.indicatorRange, side, index, state.data);
    if (!moved) return;
    state.indicatorRange.fromIndex = moved.fromIndex;
    state.indicatorRange.toIndex = moved.toIndex;
    state.indicatorRange.from = Number(state.data[moved.fromIndex].time);
    state.indicatorRange.to = Number(state.data[moved.toIndex].time);
    syncIndicatorRangeHandles();
  });
  handle.addEventListener("keydown", (event) => {
    if (!chartWorkspaceActive() || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    const currentIndex = side === "from" ? state.indicatorRange.fromIndex : state.indicatorRange.toIndex;
    const target = currentIndex + (event.key === "ArrowLeft" ? -1 : 1);
    const moved = moveIndicatorRange(state.indicatorRange, side, target, state.data);
    if (!moved) return;
    state.indicatorRange.fromIndex = moved.fromIndex;
    state.indicatorRange.toIndex = moved.toIndex;
    state.indicatorRange.from = Number(state.data[moved.fromIndex].time);
    state.indicatorRange.to = Number(state.data[moved.toIndex].time);
    commitIndicatorRangeInputs();
    syncIndicatorRangeHandles();
  });
  handle.addEventListener("pointerup", finishRangeDrag);
  handle.addEventListener("pointercancel", finishRangeDrag);
}
$("#applyIndicatorRangeBtn").onclick = () => {
  if (!chartWorkspaceActive()) return;
  commitIndicatorRangeInputs();
  void calculateIndicator();
};
function selectedIndicatorRange() {
  const from = Number(state.indicatorRange.from), to = Number(state.indicatorRange.to);
  const normalized = normalizeIndicatorRange(from, to, state.data);
  if (!normalized) return null;
  state.indicatorRange.from = normalized.from;
  state.indicatorRange.to = normalized.to;
  state.indicatorRange.fromIndex = normalized.fromIndex;
  state.indicatorRange.toIndex = normalized.toIndex;
  commitIndicatorRangeInputs();
  return { from: normalized.from, to: normalized.to };
}
function closeCutCandlesModal() {
  $("#cutCandlesModal")?.classList.add("hidden");
  $("#cutCandlesBtn")?.focus();
}
function openCutCandlesModal() {
  if (!chartWorkspaceActive() || !state.file) return;
  if (!selectedIndicatorRange()) {
    toast("Select an indicator range before cutting candles", "error");
    return;
  }
  $("#cutCandlesModal")?.classList.remove("hidden");
  $("#confirmCutCandles")?.focus();
}
async function cutCurrentFile(mode) {
  const range = selectedIndicatorRange();
  if (!state.file || !range) return;
  if (realtimeUpdateOwner) {
    toast("A real-time update is in progress. Try again when it finishes.", "info");
    return;
  }
  realtimeChart?.stop();
  const button = $("#confirmCutCandles");
  button.disabled = true;
  try {
    const response = await fetch("/api/candle-files/cut", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: state.file.id, ...range, mode }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || `Cut failed with HTTP ${response.status}.`);
    closeCutCandlesModal();
    await refreshSymbolInventory();
    let next = state.inventory.find((item) => item.id === result.newId);
    if (!next) {
      // A background inventory poll may have completed against the old snapshot
      // while the cut request was writing. Force one authoritative read before
      // reporting a false "created but unavailable" error.
      const latestResponse = await fetch(`/api/symbols?refresh=${Date.now()}`, { cache: "no-store" });
      if (latestResponse.ok) {
        const latestInventory = await latestResponse.json();
        state.inventory = latestInventory;
        renderSymbolList();
        candleExportController?.syncRawInventory(latestInventory);
        next = latestInventory.find((item) => item.id === result.newId)
          || latestInventory.find((item) => item.chartId === result.chartId);
      }
    }
    if (!next) throw new Error("The cut RAW file was created but is not available in inventory.");
    await loadFile(next);
    toast(mode === "replace" ? "The current RAW file was cut" : "A new cut RAW file was created", "success");
  } catch (error) {
    log.chart.error("CANDLE_CUT_FAILED", error, { mode, from: range.from, to: range.to });
    toast(error.message, "error");
  } finally {
    button.disabled = false;
  }
}
$("#cutCandlesBtn").onclick = openCutCandlesModal;
$("#closeCutCandles").onclick = closeCutCandlesModal;
$("#cancelCutCandles").onclick = closeCutCandlesModal;
$("#cutCandlesModal").addEventListener("click", event => {
  if (event.target === $("#cutCandlesModal") && !$("#confirmCutCandles").disabled) closeCutCandlesModal();
});
$("#confirmCutCandles").onclick = () => cutCurrentFile($("input[name='cutCandlesMode']:checked")?.value || "replace");
function indicatorTimeToCoordinate(time) {
  const target = Number(time);
  if (!Number.isFinite(target)) return null;
  const direct = canonicalCoordinateAtTime(target);
  if (direct != null) return direct;

  // Indicator events can originate from a lower timeframe and therefore fall
  // between two displayed chart bars. Lightweight Charts returns null for
  // those valid times; interpolate the same time scale instead of dropping
  // the label/shape as the viewport is zoomed.
  const candles = state.data;
  if (!candles.length) return null;
  let low = 0, high = candles.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (Number(candles[middle].time) < target) low = middle + 1;
    else high = middle;
  }
  const after = candles[low] || null;
  const before = candles[low - 1] || null;
  if (before && after) {
    const beforeTime = Number(before.time), afterTime = Number(after.time),
      beforeX = chart.timeScale().timeToCoordinate(beforeTime),
      afterX = chart.timeScale().timeToCoordinate(afterTime);
    if (Number.isFinite(beforeX) && Number.isFinite(afterX) && afterTime > beforeTime)
      return beforeX + ((target - beforeTime) / (afterTime - beforeTime)) * (afterX - beforeX);
  }
  const anchor = after || before;
  const anchorX = anchor ? chart.timeScale().timeToCoordinate(Number(anchor.time)) : null;
  if (!Number.isFinite(anchorX)) return null;
  const spacing = rawCandleSpacing();
  const timeframe = Math.max(1, Number(state.tf) || 1);
  return anchorX + ((target - Number(anchor.time)) / timeframe) * spacing;
}
function indicatorCopyCoordinate(point) {
  const x = indicatorTimeToCoordinate(point.time), y = overlayPriceCoordinate(point.price);
  return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null;
}
function drawIndicator(canvasWidth, canvasHeight, targetCtx = ctx, targetState = state) {
  paintIndicator(canvasWidth, canvasHeight, {
    ctx: targetCtx, state: targetState, indicatorTimeToCoordinate, overlayPriceCoordinate,
    positionTimeToCoordinate: positionCoordinateAtTime,
    plotHeight: canvasHeight - chart.timeScale().height(),
    plotWidth: canvasWidth - series.priceScale().width(),
    priceToY: price => series.priceToCoordinate(price),
    indicatorObject, indicatorOffsetPixels, offsetIndicatorPoint, offsetIndicatorRect,
    rgba, dash,
  });
}
function drawOverlaySelection(hit) {
  if (hit.shape === "rect") {
    ctx.strokeRect(hit.left - 3, hit.top - 3, hit.right - hit.left + 6, hit.bottom - hit.top + 6);
  } else {
    ctx.beginPath();
    if (hit.shape === "line") {
      ctx.moveTo(hit.x1, hit.y1);
      ctx.lineTo(hit.x2, hit.y2);
    } else ctx.arc(hit.x, hit.y, (hit.radius || 12) + 3, 0, Math.PI * 2);
    ctx.stroke();
  }
}
function drawIndicatorSelection() {
  if (!state.indicator.selectedObjectId) return;
  const hit = state.indicator.hitBoxes.find(
    (item) => item.objectId === state.indicator.selectedObjectId,
  );
  if (!hit) return;
  ctx.save();
  if (Number.isFinite(hit.clipRight)) {
    ctx.beginPath();
    ctx.rect(0, 0, Math.max(0, hit.clipRight), canvas.clientHeight);
    ctx.clip();
  }
  ctx.strokeStyle = "#3157d5";
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 3]);
  drawOverlaySelection(hit);
  if (!selectedIndicatorObject()?.locked) hit.handles?.forEach(handle);
  ctx.restore();
}
function drawAll() {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  const plotWidth = chart.timeScale().width(), plotHeight = height - chart.timeScale().height();
  measureLabelHits.clear();
  syncIndicatorRangeHandles();
  ctx.clearRect(0, 0, width, height);
  overlayFrame = { anchors: chartViewAnchors(), spacing: measureRawCandleSpacing(), prices: new Map(), width: plotWidth };
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, plotWidth, plotHeight);
  ctx.clip();
  try {
    drawOverlay(width, height, plotWidth, plotHeight);
  } finally {
    ctx.restore();
    overlayFrame = null;
  }
}
function candleBodyColor(candle) {
  return candle.close >= candle.open ? chartSettings.upColor : chartSettings.downColor;
}
function syncLastPriceLabel() {
  const candle = state.data.at(-1);
  const label = lastPriceLabel.options();
  if (!candle) {
    if (label.axisLabelVisible) lastPriceLabel.applyOptions({ axisLabelVisible: false });
    return;
  }
  const color = candleBodyColor(candle);
  if (!label.axisLabelVisible || label.price !== candle.close || label.color !== color) {
    lastPriceLabel.applyOptions({ axisLabelVisible: true, price: candle.close, color });
  }
}
function drawLastPrice(width, height) {
  const candle = state.data.at(-1);
  const render = state.chartRender;
  if (!candle || render?.end !== state.data.length) return;
  const x = chart.timeScale().logicalToCoordinate(render.displayCount - 1);
  const y = overlayPriceCoordinate(candle.close);
  if (!Number.isFinite(x) || !Number.isFinite(y) || x >= width || y < 0 || y >= height) return;
  ctx.save();
  ctx.strokeStyle = candleBodyColor(candle);
  ctx.lineWidth = 1;
  ctx.setLineDash([1, 3]);
  ctx.beginPath();
  ctx.moveTo(Math.max(0, x), y);
  ctx.lineTo(width, y);
  ctx.stroke();
  ctx.restore();
}
function drawOverlay(width, height, plotWidth, plotHeight) {
  drawIndicator(width, height);
  for (const hitBox of state.indicator.hitBoxes) hitBox.viewRevision = state.chartViewRevision;
  drawIndicatorSelection();
  const selectedIds = state.selectedIds.length ? new Set(state.selectedIds) : null;
  const measureCards = [];
  for (const d of state.drawings)
    if (!d.hidden) drawOne(d, d.id === state.selected || selectedIds?.has(d.id), plotWidth, plotHeight, measureCards);
  if (state.draft) drawOne(state.draft, false, plotWidth, plotHeight, measureCards);
  if (state.interaction?.preview && drawingCopyIsCurrent(state.interaction)) {
    drawOne(state.interaction.preview, false, plotWidth, plotHeight, measureCards);
  }
  if (state.selectionBox) {
    const { a, b } = state.selectionBox;
    ctx.save();
    ctx.fillStyle = "rgba(41,98,255,.08)";
    ctx.strokeStyle = "#2962ff";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
    ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
    ctx.restore();
  }
  const lastPrice = state.data.at(-1)?.close;
  priceAlerts.paint(plotWidth, plotHeight, overlayPriceCoordinate,
    index => rawIndexToCoordinate(index, overlayFrame.anchors), {
      visible: state.drawingsVisible && chartWorkspaceActive(),
      lastPriceY: lastPrice == null ? null : overlayPriceCoordinate(lastPrice),
      pixelRatio: (window.devicePixelRatio || 1) * interfaceScale(),
    });
  drawLastPrice(plotWidth, plotHeight);
  if (measureCards.length) {
    const pipSize = symbolPipSize(state.file?.symbol);
    for (const { drawing, area } of measureCards) {
      const stats = calculateMeasureStats(drawing.a, drawing.b || drawing.a, state.data, pipSize);
      const bounds = paintMeasureLabel(ctx, stats, area, plotWidth, plotHeight, chartSettings.priceDecimals,
        time => formatChartAxisTime(time, chartSettings.labelTimeFormat), compactChartLayout.matches);
      if (bounds && drawing !== state.draft && drawing !== state.interaction?.preview) measureLabelHits.set(drawing, bounds);
    }
  }
  if (state.selected || state.indicator.selectedObjectId)
    scheduleDrawingToolbarPosition();
}
let paintIndicator = initialPaintIndicator;
let primaryVisualObjects = initialPrimaryVisualObjects;
let drawFrame = 0;
function scheduleDraw() {
  if (drawFrame) return;
  drawFrame = requestAnimationFrame(() => {
    drawFrame = 0;
    drawAll();
  });
}
chart
  .timeScale()
  .subscribeVisibleLogicalRangeChange(() => {
    clearTimeout(viewportSaveTimer);
    viewportSaveTimer = setTimeout(saveViewportZoom, 350);
    viewAnchorCache.invalidate();
    scheduleDraw();
    scheduleChartViewport();
  });
chart.timeScale().subscribeSizeChange(() => {
  viewAnchorCache.invalidate();
  scheduleDraw();
  scheduleChartViewport(0);
});
shell.addEventListener("pointermove", (event) => {
  if (event.buttons) scheduleDraw();
}, { passive: true });
shell.addEventListener("pointerdown", (event) => {
  if (event.button === 0 && !chartControl(event.target)) state.pointerIsPanning = true;
}, { passive: true });
shell.addEventListener("pointerup", () => {
  state.pointerIsPanning = false;
  scheduleDraw();
  scheduleChartViewport(90);
}, { passive: true });
shell.addEventListener("pointercancel", () => {
  state.pointerIsPanning = false;
  scheduleChartViewport(90);
}, { passive: true });
function distSeg(p, a, b) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    t = Math.max(
      0,
      Math.min(
        1,
        ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1),
      ),
    );
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
function hitTest(p, touch = false) {
  for (const drawing of [...measureLabelHits.keys()].reverse()) {
    if (!drawing.hidden && measureLabelContains(drawing, p)) return drawing;
  }
  for (let i = state.drawings.length - 1; i >= 0; i--) {
    const d = state.drawings[i];
    if (d.hidden) continue;
    if (d.type === INDICATOR_COPY) {
      if (indicatorCopyHits(d, indicatorCopyCoordinate).some(hit => overlayHitContains(hit, p))) return d;
      continue;
    }
    if (isPosition(d)) {
      const g = positionGeometry(d);
      if (g && p.x >= g.left - 9 && p.x <= g.right + 9 &&
          p.y >= Math.min(g.target, g.stop) - 9 && p.y <= Math.max(g.target, g.stop) + 9) return d;
      continue;
    }
    const a = xy(d.a),
      b = xy(d.b || d.a);
    if (!valid(a) || !valid(b)) continue;
    let hit = false;
    if (d.type === "hline") hit = Math.abs(p.y - a.y) < 8;
    else if (d.type === "hray") hit = p.x >= a.x - 8 && Math.abs(p.y - a.y) < 8;
    else if (d.type === "vline") hit = Math.abs(p.x - a.x) < 8;
    else if (["rect", "measure"].includes(d.type)) {
      const reach = touch && d.id === state.selected && !d.locked ? 14 : 7;
      hit =
        p.x >= Math.min(a.x, b.x) - reach &&
        p.x <= Math.max(a.x, b.x) + reach &&
        p.y >= Math.min(a.y, b.y) - reach &&
        p.y <= Math.max(a.y, b.y) + reach;
    } else if (d.type === "circle") {
      const rx = Math.abs(b.x - a.x) / 2 || 1,
        ry = Math.abs(b.y - a.y) / 2 || 1,
        cx = (a.x + b.x) / 2,
        cy = (a.y + b.y) / 2;
      hit =
        Math.abs(((p.x - cx) / rx) ** 2 + ((p.y - cy) / ry) ** 2 - 1) < 0.25;
    } else if (d.type === "text") hit = Math.hypot(p.x - a.x, p.y - a.y) < 30;
    else if (["brush", "path"].includes(d.type)) {
      const pts = (d.points || []).map(xy).filter(valid);
      hit = pts.some((q, j) =>
        Math.hypot(p.x - q.x, p.y - q.y) < 9 ||
        (j && distSeg(p, pts[j - 1], q) < 8),
      );
    } else if (d.type === "rr") {
      hit = p.x >= Math.min(a.x, b.x) - 6 && p.x <= Math.max(a.x, b.x) + 6 &&
        riskRewardLevels(d).some(({ price }) => {
          const y = overlayPriceCoordinate(price);
          return Number.isFinite(y) && Math.abs(p.y - y) < 7;
        });
    } else if (["long", "short"].includes(d.type))
      hit =
        p.x >= Math.min(a.x, b.x) - 7 &&
        p.x <= Math.max(a.x, b.x) + 7 &&
        p.y >= Math.min(a.y, b.y) - 7 &&
        p.y <= Math.max(a.y, b.y) + 7;
    else if (d.type === "channel") {
      const offset = 34;
      hit =
        distSeg(p, a, b) < 8 ||
        distSeg(p, { x: a.x, y: a.y + offset }, { x: b.x, y: b.y + offset }) < 8;
    } else
      hit =
        distSeg(
          p,
          a,
          d.type === "ray"
            ? {
                x: canvas.clientWidth,
                y:
                  a.y +
                  ((canvas.clientWidth - a.x) * (b.y - a.y)) / (b.x - a.x || 1),
              }
            : b,
        ) < 8;
    if (hit) return d;
  }
  return null;
}
function positionHandleAt(handles = [], p) {
  return handles.map(handle => ({ ...handle, distance: Math.hypot(p.x - handle.x, p.y - handle.y) }))
    .filter(handle => handle.distance <= 10).sort((a, b) => a.distance - b.distance)[0];
}
function selectedIndicatorPositionHandle(p) {
  const item = selectedIndicatorObject();
  if (!isIndicatorPosition(item) || item.locked) return null;
  const hit = state.indicator.hitBoxes.find(hit => hit.objectId === item.id && hit.viewRevision === state.chartViewRevision);
  if (!hit || p.x > hit.clipRight) return null;
  return positionHandleAt(hit.handles, p);
}
function selectedLiquidityHandle(p) {
  const item = selectedIndicatorObject();
  if (item?.type !== "indicator-liquidity" || item.locked) return null;
  return state.indicator.hitBoxes.find(hit => hit.objectId === item.id
    && hit.viewRevision === state.chartViewRevision)?.handles?.find(handle =>
      Math.hypot(handle.x - p.x, handle.y - p.y) <= 10);
}
function overlayHitContains(hit, p) {
  if (hit.clipRight != null && p.x > hit.clipRight) return false;
  if (hit.shape === "point") return Math.hypot(p.x - hit.x, p.y - hit.y) <= (hit.radius || 12);
  if (hit.shape === "line") return distSeg(p, { x: hit.x1, y: hit.y1 }, { x: hit.x2, y: hit.y2 }) <= 7;
  const padding = hit.padding ?? 7;
  const withinX = p.x >= hit.left - padding && p.x <= hit.right + padding,
    withinY = p.y >= hit.top - padding && p.y <= hit.bottom + padding,
    onBorder = Math.abs(p.x - hit.left) <= padding || Math.abs(p.x - hit.right) <= padding ||
      Math.abs(p.y - hit.top) <= padding || Math.abs(p.y - hit.bottom) <= padding;
  return hit.shape === "rect" && withinX && withinY && (onBorder || hit.area);
}
function indicatorHitTest(p) {
  for (let index = state.indicator.hitBoxes.length - 1; index >= 0; index--) {
    const hit = state.indicator.hitBoxes[index],
      item = indicatorObject(hit.objectId);
    if (hit.viewRevision !== state.chartViewRevision) continue;
    if (item && !item.hidden && overlayHitContains(hit, p)) return item;
  }
  return null;
}
function selected() {
  return state.drawings.find((d) => d.id === state.selected);
}
function selectedIndicatorObject() {
  return indicatorObject(state.indicator.selectedObjectId);
}
function selectedPositionItem() {
  const item = selected() || selectedIndicatorObject();
  return isPosition(item) || isIndicatorPosition(item) ? item : null;
}
function positionDrawingFor(item) {
  return isIndicatorPosition(item) ? indicatorPositionDrawing(item, state.data, state.tf) : item;
}
let toolbarPositionFrame = 0;
let manualToolbarPosition = null;
function clampToolbarPosition(left, top, chartRect, width, height) {
  return {
    left: Math.max(chartRect.left + 8, Math.min(chartRect.right - width - 8, left)),
    top: Math.max(chartRect.top + 8, Math.min(chartRect.bottom - height - 8, top)),
  };
}
function scheduleDrawingToolbarPosition() {
  if (toolbarPositionFrame) return;
  toolbarPositionFrame = requestAnimationFrame(() => {
    toolbarPositionFrame = 0;
    const bar = $("#drawingToolbar");
    if (!bar || bar.classList.contains("hidden")) return;
    const chartRect = chartElement.getBoundingClientRect();
    const { width, height } = bar.getBoundingClientRect();
    const tree = $("#objectTree:not(.hidden):not(.is-pinned)");
    const treeLeft = tree?.getBoundingClientRect().left;
    const right = treeLeft > chartRect.left + width + 16 ? Math.min(treeLeft, chartRect.right) : chartRect.right;
    const visibleChart = { left: chartRect.left, top: chartRect.top, right, bottom: chartRect.bottom };
    const automaticPosition = clampToolbarPosition(
      visibleChart.left + (right - visibleChart.left - width) / 2,
      visibleChart.top + 12,
      visibleChart,
      width,
      height,
    );
    const position = manualToolbarPosition
      ? clampToolbarPosition(manualToolbarPosition.left, manualToolbarPosition.top, visibleChart, width, height)
      : automaticPosition;
    bar.style.left = `${Math.round(position.left / interfaceScale())}px`;
    bar.style.top = `${Math.round(position.top / interfaceScale())}px`;
  });
}
const toolbarGrip = $(".toolbar-grip");
let toolbarDrag = null;
toolbarGrip.addEventListener("pointerdown", (event) => {
  const bar = $("#drawingToolbar");
  if (bar.classList.contains("hidden")) return;
  const rect = bar.getBoundingClientRect();
  event.preventDefault();
  event.stopPropagation();
  manualToolbarPosition = { left: rect.left, top: rect.top };
  toolbarDrag = { offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top };
  toolbarGrip.classList.add("is-dragging");
  toolbarGrip.setPointerCapture(event.pointerId);
});
toolbarGrip.addEventListener("pointermove", (event) => {
  if (!toolbarDrag) return;
  const rect = chartElement.getBoundingClientRect();
  const bar = $("#drawingToolbar");
  const { width, height } = bar.getBoundingClientRect();
  manualToolbarPosition = clampToolbarPosition(
    event.clientX - toolbarDrag.offsetX,
    event.clientY - toolbarDrag.offsetY,
    rect,
    width,
    height,
  );
  bar.style.left = `${Math.round(manualToolbarPosition.left / interfaceScale())}px`;
  bar.style.top = `${Math.round(manualToolbarPosition.top / interfaceScale())}px`;
});
function finishToolbarDrag(event) {
  if (!toolbarDrag) return;
  toolbarDrag = null;
  workspacePreferences.set("drawing-toolbar-position", manualToolbarPosition);
  toolbarGrip.classList.remove("is-dragging");
  if (toolbarGrip.hasPointerCapture(event.pointerId)) toolbarGrip.releasePointerCapture(event.pointerId);
}
toolbarGrip.addEventListener("pointerup", finishToolbarDrag);
toolbarGrip.addEventListener("pointercancel", finishToolbarDrag);
function updateToolbar() {
  updateHistoryButtons();
  const d = selected(),
    indicatorItem = selectedIndicatorObject(),
    target = d || indicatorItem,
    bar = $("#drawingToolbar");
  const visible = Boolean(target && chartWorkspaceActive());
  bar.classList.toggle("hidden", !visible);
  if (!visible) return;
  const riskReward = d?.type === "rr";
  const rrCount = d?.rrLevels ?? DEFAULT_RISK_REWARD_LEVELS;
  $("#rrLevelControls").classList.toggle("hidden", !riskReward);
  $("#rrLevelCount").textContent = `${rrCount} R`;
  $("#rrAddLevels").disabled = Boolean(d?.locked);
  $("#rrRemoveLevels").disabled = Boolean(d?.locked) || rrCount <= 0;
  $("#liquidityLengthControls").classList.toggle("hidden", indicatorItem?.type !== "indicator-liquidity");
  const s = d ? styleOf(d) : null;
  const positionDrawing = positionDrawingFor(selectedPositionItem());
  const position = positionDrawing ? positionLevels(positionDrawing) : null;
  $("#positionLevels").classList.toggle("hidden", !position);
  if (position) {
    $("#positionTarget").value = String(position.target);
    $("#positionStop").value = String(position.stop);
    $("#positionBars").value = String(Number(positionWidthBars(state.data, positionDrawing.a.time, positionRightTime(positionDrawing, state.data, state.tf), state.tf).toFixed(4)));
    $("#positionTarget").disabled = $("#positionStop").disabled = $("#positionBars").disabled = Boolean(positionDrawing.locked);
  }
  $("#strokeColor").value = s?.stroke || indicatorItem.color || "#2962ff";
  $("#fillColor").value = s?.fill || indicatorItem.fill || indicatorItem.color || "#2962ff";
  syncColorControl($("#strokeColor"));
  syncColorControl($("#fillColor"));
  $("#lineWidth").value = String(s?.width || indicatorItem.width || 0.5);
  $("#lineStyle").value = s?.style || indicatorItem.lineStyle || (isIndicatorPosition(indicatorItem) ? "dash" : "solid");
  $("#fillOpacity").value = s?.opacity ?? indicatorItem.opacity ?? 0.1;
  const isLabel = indicatorItem?.type === "indicator-label",
    hasIndicatorText = isLabel || indicatorItem?.primaryKind === "MBL" || indicatorItem?.type === "indicator-liquidity",
    isIcon = indicatorItem?.type === "indicator-icon",
    isLine = ["indicator-blue", "indicator-stop"].includes(indicatorItem?.type),
    isBox = ["indicator-reaction", "indicator-order"].includes(indicatorItem?.type);
  const drawingText = d?.type === "text";
  const drawingHasFill = ["rect", "circle", "channel", "measure"].includes(d?.type);
  $("#objectText").classList.toggle("hidden", !hasIndicatorText && !drawingText);
  $("#objectText").value = indicatorItem?.text || d?.text || "";
  const sizeControl = $("#objectSize");
  sizeControl.classList.toggle("hidden", !hasIndicatorText && !isIcon && !drawingText);
  sizeControl.setAttribute("aria-label", isIcon ? "Icon size" : "Text size");
  const currentSize = String(indicatorItem?.size || d?.textSize || 13);
  const sizeOptions = isIcon ? [12, 16, 20, 24, 28, 32, 36, 40, 44, 48] : [9, 11, 13, 14, 16];
  if (!sizeOptions.includes(Number(currentSize))) sizeOptions.push(Number(currentSize));
  sizeOptions.sort((a, b) => a - b);
  if (sizeControl.dataset.options !== String(sizeOptions)) {
    sizeControl.replaceChildren(...sizeOptions.map(size => new Option(size, size)));
    sizeControl.dataset.options = String(sizeOptions);
  }
  sizeControl.value = currentSize;
  const copiedAppearance = d?.type === INDICATOR_COPY;
  $("#copyDrawing").classList.toggle("with-label", !d && Boolean(indicatorItem));
  $("#fillColor").classList.toggle("hidden", indicatorItem ? !isBox : !drawingHasFill);
  $("#fillOpacity").closest(".opacity-control").classList.add("hidden");
  $("#strokeColor").classList.toggle("hidden", riskReward || copiedAppearance);
  $("#lineWidth").classList.toggle("hidden", isLabel || isIcon || drawingText || riskReward || copiedAppearance);
  $("#lineStyle").classList.toggle("hidden", isLabel || isIcon || drawingText || riskReward || copiedAppearance);
  for (const id of ["strokeColor", "fillColor", "lineWidth", "lineStyle", "fillOpacity", "objectText", "objectSize"])
    $("#" + id).disabled = Boolean(indicatorItem?.locked);
  $("#lockDrawing").classList.toggle("active", !!target.locked);
  $("#lockDrawing").innerHTML = icon(target.locked ? "lock" : "unlock", 18);
  scheduleDrawingToolbarPosition();
}
function renderObjectTree() {
  if (!$("#objectList")) return;
  const names = {
    line: "Line",
    trend: "Trend Line",
    ray: "Ray",
    hline: "Horizontal Line",
    hray: "Horizontal Ray",
    vline: "Vertical Line",
    brush: "Brush",
    rect: "Rectangle",
    circle: "Circle",
    fib: "Fibonacci",
    text: "Text",
    arrow: "Arrow",
    channel: "Parallel Channel",
    path: "Path",
    measure: "Measure",
    long: "Long Position",
    short: "Short Position",
    rr: "R:R",
    [INDICATOR_COPY]: "Indicator copy",
  };
  const total = state.drawings.length + state.indicator.objects.length;
  $("#objectCount").textContent = `${total} object${total === 1 ? "" : "s"}`;
  if ($("#objectTree").classList.contains("hidden")) {
    $("#objectList").replaceChildren();
    return;
  }
  const query = ($("#objectSearch")?.value || "").trim().toLowerCase();
  const treeSelected = (id) => state.treeSelectedIds.includes(id);
  const folderCollapsed = (id) => !query && state.collapsedObjectFolders.includes(id);
  const folderHeader = (id, label, count, locked = false, nested = false, removable = false) =>
    `<div class="tree-folder-heading"><button class="tree-folder-row ${nested ? "nested" : ""}" type="button" data-folder-toggle="${id}" aria-expanded="${!folderCollapsed(id)}"><span class="tree-chevron">${icon("chevron", 14)}</span>${icon("folder", 16)}<strong>${label}</strong><small>${count}</small>${locked ? icon("lock", 13) : ""}</button>${removable ? `<button class="tree-folder-delete" type="button" data-folder-delete="${id}" title="Delete folder" aria-label="Delete folder">${icon("trash", 14)}</button>` : ""}</div>`;
  const rowActions = (item, deleteTitle) => `<button class="object-quick-action" data-action="visibility" title="${item.hidden ? "Show" : "Hide"}" aria-label="${item.hidden ? "Show object" : "Hide object"}">${icon("eye", 15)}</button><button class="object-quick-action" data-action="lock" title="${item.locked ? "Unlock" : "Lock"}" aria-label="${item.locked ? "Unlock object" : "Lock object"}">${icon(item.locked ? "lock" : "unlock", 15)}</button><div class="object-context"><button class="object-more" data-action="menu" title="More actions" aria-label="More object actions" aria-haspopup="menu" aria-expanded="false">${materialIcon("more_vert")}</button><div class="object-context-menu" role="menu"><button data-action="focus" role="menuitem">${icon("target", 15)}<span>Focus on chart</span></button><button class="object-context-mobile" data-action="visibility" role="menuitem">${icon("eye", 15)}<span>${item.hidden ? "Show" : "Hide"}</span></button><button class="object-context-mobile" data-action="lock" role="menuitem">${icon(item.locked ? "lock" : "unlock", 15)}<span>${item.locked ? "Unlock" : "Lock"}</span></button><button data-action="delete" class="danger" role="menuitem">${icon("trash", 15)}<span>${deleteTitle}</span></button></div></div>`;
  const drawingName = drawing => drawing.type === INDICATOR_COPY && drawing.name
    ? `${names[INDICATOR_COPY]} — ${drawing.name}` : names[drawing.type] || drawing.type;
  const drawingRow = (drawing, index) =>
    `<div class="object-row ${treeSelected(drawing.id) ? "selected" : ""} ${drawing.hidden ? "muted" : ""}" draggable="true" data-object="${drawing.id}"><span class="object-color" style="background:${styleOf(drawing).stroke}"></span><div class="object-name"><strong>${escapeHtml(drawingName(drawing))} ${index + 1}</strong><small>${formatTehran(drawing.a.time, false)} • ${Number(drawing.a.price).toFixed(3)}</small></div>${rowActions(drawing, "Delete")}</div>`;
  const indicatorRow = (item) =>
    `<div class="object-row indicator-object ${treeSelected(item.id) ? "selected" : ""} ${item.hidden ? "muted" : ""}" data-indicator-object="${item.id}"><span class="object-color" style="background:${item.color}"></span><div class="object-name"><strong>${item.name}</strong><small>Indicator • ${formatTehran(item.time, false)} • ${Number(item.price).toFixed(3)}</small></div>${rowActions(item, "Hide object")}</div>`;
  const manualFolders = [{ id: "manual-unfiled", name: "Drawings" }, ...state.objectFolders];
  const manualTree = manualFolders.map((folder) => {
    const items = state.drawings.filter((drawing) =>
      (drawing.folderId || "manual-unfiled") === folder.id &&
      (!query || drawingName(drawing).toLowerCase().includes(query)),
    );
    if (!items.length && query) return "";
    return `<section class="tree-folder" data-folder-drop="${folder.id}">${folderHeader(folder.id, folder.name, items.length, false, false, folder.id !== "manual-unfiled")}${folderCollapsed(folder.id) ? "" : `<div class="tree-folder-items">${items.map(drawingRow).join("") || '<div class="folder-empty">Drop drawings here</div>'}</div>`}</section>`;
  }).join("");
  const visibleIndicators = state.indicator.objects.filter((item) =>
    !query || `${item.name} ${item.type}`.toLowerCase().includes(query),
  );
  const indicatorTree = visibleIndicators.length ? ["bullish", "bearish"].map((direction) => {
    const id = `indicator-${direction}`;
    const items = visibleIndicators.filter((item) => item.id.includes(`:${direction}:`));
    if (!items.length) return "";
    return `${folderHeader(id, direction[0].toUpperCase() + direction.slice(1), items.length, true, true)}${folderCollapsed(id) ? "" : `<div class="tree-folder-items nested-items">${items.map(indicatorRow).join("")}</div>`}`;
  }).join("") : "";
  $("#objectList").innerHTML = `${manualTree}${indicatorTree ? `<section class="tree-folder indicator-folder">${folderHeader("indicator-output", "Indicator output", visibleIndicators.length, true)}${folderCollapsed("indicator-output") ? "" : `<div class="tree-folder-items">${indicatorTree}</div>`}</section>` : ""}` || '<div class="object-empty">Drawings and indicator output will appear here.</div>';
  const lockButton = $("#lockAllObjects");
  if (lockButton) {
    const targets = selectedTreeObjects();
    const allLocked = targets.length > 0 && targets.every((item) => item.locked);
    lockButton.innerHTML = `${icon(allLocked ? "unlock" : "lock", 15)}<span>${allLocked ? "Unlock all" : "Lock all"}</span>`;
    lockButton.title = allLocked ? "Unlock selected, or all when no objects are selected" : "Lock selected, or all when no objects are selected";
  }
}
function selectDrawing(id) {
  if (state.selected !== id || state.indicator.selectedObjectId) manualToolbarPosition = null;
  state.indicator.selectedObjectId = null;
  state.selected = id;
  state.selectedIds = id ? [id] : [];
  state.treeSelectedIds = id ? [id] : [];
  updateToolbar();
  renderObjectTree();
  drawAll();
}
function selectIndicatorObject(id) {
  if (state.indicator.selectedObjectId !== id || state.selected) manualToolbarPosition = null;
  state.selected = null;
  state.selectedIds = [];
  state.indicator.selectedObjectId = id;
  state.treeSelectedIds = id ? [id] : [];
  updateToolbar();
  renderObjectTree();
  drawAll();
}
function newDrawing(type, p) {
  const drawing = {
    id: createUniqueId(),
    type,
    a: p,
    b: p,
    points: [p],
    style: clone(state.defaults),
    locked: false,
  };
  if (isPosition(drawing)) updatePositionDraft(drawing, p);
  return drawing;
}
const DEFAULT_MANUAL_POSITION_BARS = 200;
function updatePositionDraft(drawing, p) {
  if (p.price == null || !Number.isFinite(Number(p.price))) return;
  const levels = initialPositionLevels(drawing.type, drawing.a.price, p.price);
  if (!levels) return;
  drawing.b = { time: positionEndTime(state.data, drawing.a.time, state.tf, DEFAULT_MANUAL_POSITION_BARS), price: levels.target };
  drawing.stopPrice = levels.stop;
}
const twoClickTools = new Set([
  "line",
  "arrow",
  "rect",
  "circle",
  "fib",
  "long",
  "short",
  "rr",
  "measure",
]);
let measureShortcutPress = null;
let drawingTouchPress = null;
function constrainLinePoint(anchor, next, shiftKey) {
  if (!shiftKey || anchor?.price == null || !Number.isFinite(Number(anchor.price))) return next;
  return { ...next, price: anchor.price };
}
function validMeasureEnd(draft, point) {
  return validDrawingPoint(point) && Number(point.time) > Number(draft.a.time);
}
function finishDraft() {
  if (!state.draft) return;
  measureShortcutPress = null;
  checkpoint();
  const completed = state.draft;
  delete completed.preview;
  state.drawings.push(completed);
  const id = completed.id;
  state.draft = null;
  // Brush remains armed for consecutive strokes; all other tools return to Cursor.
  state.tool = completed.type === "brush" ? "brush" : "cursor";
  $$("[data-tool]").forEach((item) => {
    const active = item.dataset.tool === state.tool;
    item.classList.toggle("active", active);
    item.setAttribute("aria-pressed", String(active));
  });
  canvas.classList.toggle("draw-mode", state.tool !== "cursor");
  selectDrawing(id);
  saveDrawings();
  log.chart.info("DRAWING_CREATED", {
    id,
    type: state.drawings.at(-1)?.type,
    totalDrawings: state.drawings.length,
  });
}
function shiftPoint(p, dt, dp) {
  const time = Number(p.time) + Number(dt);
  const price = Number(p.price) + Number(dp);
  if (!Number.isFinite(time) || time <= 0 || !Number.isFinite(price)) return false;
  p.time = time;
  p.price = price;
  return true;
}
function moveDrawing(d, dt, dp, deltaBars) {
  if (!Number.isFinite(Number(dt)) || !Number.isFinite(Number(dp))) return false;
  if (isPosition(d)) {
    const moved = translatePosition(d, state.data, state.tf, deltaBars ?? Number(dt) / state.tf, dp);
    if (!moved) return false;
    Object.assign(d, moved);
    return true;
  }
  const candidate = clone(d);
  if (["brush", "path"].includes(candidate.type)) {
    if (!(candidate.points || []).every((p) => shiftPoint(p, dt, dp))) return false;
    if (candidate.points?.length) {
      candidate.a = clone(candidate.points[0]);
      candidate.b = clone(candidate.points.at(-1));
    }
  } else {
    if (!shiftPoint(candidate.a, dt, dp)) return false;
    if (candidate.b && candidate.b !== candidate.a && !shiftPoint(candidate.b, dt, dp)) return false;
  }
  Object.assign(d, candidate);
  return true;
}
function drawingCopyIsCurrent(interaction) {
  return interaction.chartIdentity === (state.file?.chartId || state.file?.id)
    && interaction.timeframe === state.tf && state.drawings.includes(interaction.source)
    && !interaction.source.locked && !interaction.source.hidden;
}
function clearDrawingCopy(interaction) {
  state.interaction = null;
  canvas.classList.remove("selection-active");
  if (shell.hasPointerCapture(interaction.pointerId)) shell.releasePointerCapture(interaction.pointerId);
}
function cancelDrawingCopy(event) {
  const interaction = state.interaction;
  if (interaction?.mode !== "copy" || (event && event.pointerId !== interaction.pointerId)) return;
  clearDrawingCopy(interaction);
  drawAll();
}
function selectDrawingTool(tool) {
  if (tool !== "cursor" && !chartWorkspaceActive()) return;
  if (tool !== "cursor") cancelDrawingCopy();
  if (state.tool !== tool) state.draft = null;
  state.tool = tool;
  if (tool === "cursor") concealDrawingCrosshair();
  $$("[data-tool]").forEach((item) => {
    const active = item.dataset.tool === tool;
    item.classList.toggle("active", active);
    item.setAttribute("aria-pressed", String(active));
  });
  canvas.classList.toggle("draw-mode", state.tool !== "cursor");
  if (state.tool !== "cursor") selectDrawing(null);
  log.chart.info("DRAWING_TOOL_SELECTED", { tool: state.tool });
}
function setDrawingToolsActive(active) {
  const toolbar = $(".top-drawing-tools");
  if (!toolbar) return;
  toolbar.classList.toggle("hidden", !active);
  toolbar.setAttribute("aria-hidden", String(!active));
  updateHistoryButtons(active);
  $("#hideAllBtn").disabled = !active;
  if (!active) $("#drawingToolbar")?.classList.add("hidden");
  else updateToolbar();
  if (!active) cancelDrawingCopy();
  if (!active && (state.tool !== "cursor" || state.draft)) {
    state.draft = null;
    state.interaction = null;
    selectDrawingTool("cursor");
    drawAll();
  }
}
function cancelDrawingTool(reason, { preservePath = false } = {}) {
  cancelDrawingCopy();
  measureShortcutPress = null;
  drawingTouchPress = null;
  if (preservePath && state.draft?.type === "path" && state.draft.points.length > 1) {
    const id = state.draft.id;
    finishDraft();
    log.chart.info("PATH_DRAFT_PRESERVED", { id, reason });
    return;
  }
  const wasActive = state.tool !== "cursor" || state.draft;
  state.draft = null;
  state.interaction = null;
  selectDrawingTool("cursor");
  drawAll();
  if (wasActive) {
    log.chart.info("DRAWING_TOOL_CANCELLED", { reason });
  }
}
$(".top-drawing-tools").onclick = (event) => {
  if (!chartWorkspaceActive()) return;
  const button = event.target.closest("[data-drawing-tool]");
  if (button) selectDrawingTool(button.dataset.drawingTool);
};
function moveDrawingTool(id, direction) {
  const from = drawingTools.indexOf(id);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= drawingTools.length) return;
  [drawingTools[from], drawingTools[to]] = [drawingTools[to], drawingTools[from]];
  workspacePreferences.set("drawing-order", drawingTools);
  renderDrawingToolbar(id);
}
const drawingToolbar = $(".top-drawing-tools");
// Let the browser pan the outer mobile header, including gestures starting on
// a tool. A completed drag must never activate the tool underneath the finger.
let toolbarTouch = null;
let suppressToolbarClick = false;
drawingToolbar.addEventListener("pointerdown", (event) => {
  suppressToolbarClick = false;
  const tool = event.target.closest("[data-drawing-tool]");
  toolbarTouch = tool && event.isPrimary && event.pointerType !== "mouse" && compactChartLayout.matches
    ? { id: event.pointerId, x: event.clientX, y: event.clientY, tool } : null;
}, { passive: true });
drawingToolbar.addEventListener("pointermove", (event) => {
  if (toolbarTouch?.id === event.pointerId &&
      Math.hypot(event.clientX - toolbarTouch.x, event.clientY - toolbarTouch.y) > 8)
    suppressToolbarClick = true;
}, { passive: true });
drawingToolbar.addEventListener("pointercancel", () => {
  if (toolbarTouch) suppressToolbarClick = true;
  toolbarTouch = null;
}, { passive: true });
drawingToolbar.addEventListener("pointerup", (event) => {
  const press = toolbarTouch;
  if (press?.id !== event.pointerId) return;
  toolbarTouch = null;
  const target = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-drawing-tool]");
  if (!suppressToolbarClick && target === press.tool && chartWorkspaceActive()) {
    // A compact toolbar tap can follow a captured plot gesture without a
    // synthesized click. Resolve it once here and keep keyboard clicks intact.
    suppressToolbarClick = true;
    selectDrawingTool(target.dataset.drawingTool);
  }
}, { passive: true });
drawingToolbar.addEventListener("click", (event) => {
  if (suppressToolbarClick && event.detail !== 0) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
  suppressToolbarClick = false;
}, true);
compactChartLayout.addEventListener("change", () => {
  renderDrawingToolbar();
  drawAll();
});
let draggedDrawingTool = null;
drawingToolbar.addEventListener("dragstart", (event) => {
  if (window.matchMedia(compactWorkstationQuery).matches) return;
  const button = event.target.closest("[data-drawing-tool]");
  if (!button) return;
  draggedDrawingTool = button.dataset.drawingTool;
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("text/plain", draggedDrawingTool);
  button.classList.add("is-dragging");
});
drawingToolbar.addEventListener("dragend", (event) => {
  event.target.closest("[data-drawing-tool]")?.classList.remove("is-dragging");
  draggedDrawingTool = null;
});
drawingToolbar.addEventListener("dragover", (event) => {
  if (!window.matchMedia(compactWorkstationQuery).matches) event.preventDefault();
});
drawingToolbar.addEventListener("drop", (event) => {
  if (window.matchMedia(compactWorkstationQuery).matches) return;
  event.preventDefault();
  const target = event.target.closest("[data-drawing-tool]");
  const source = draggedDrawingTool || event.dataTransfer.getData("text/plain");
  if (!target || !source || target.dataset.drawingTool === source) return;
  const from = drawingTools.indexOf(source);
  const to = drawingTools.indexOf(target.dataset.drawingTool);
  drawingTools.splice(from, 1);
  drawingTools.splice(to, 0, source);
  workspacePreferences.set("drawing-order", drawingTools);
  renderDrawingToolbar(source);
});
drawingToolbar.addEventListener("keydown", (event) => {
  const button = event.target.closest("[data-drawing-tool]");
  if (window.matchMedia(compactWorkstationQuery).matches || !button || !event.altKey || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
  event.preventDefault();
  moveDrawingTool(button.dataset.drawingTool, event.key === "ArrowLeft" ? -1 : 1);
});
function startGroupSelection(event) {
  const p = point(event);
  if (p.time == null || p.price == null) return false;
  event.preventDefault();
  event.stopPropagation();
  state.selected = null;
  state.selectedIds = [];
  state.selectionBox = { a: p, b: p };
  state.interaction = { mode: "select" };
  shell.setPointerCapture(event.pointerId);
  drawAll();
  return true;
}
canvas.onpointerdown = (e) => {
  if (!chartWorkspaceActive()) return;
  if (e.button === 2) {
    return;
  }
  if (!isDrawingSurface(point(e))) return;
  if (state.tool === "cursor") {
    if (e.ctrlKey || e.metaKey) startGroupSelection(e);
    return;
  }
  let p = point(e);
  if (p.time == null || p.price == null) return;
  if (state.tool === "zoom") {
    const scale = chart.timeScale();
    const current = scale.options().barSpacing || 8;
    scale.applyOptions({ barSpacing: Math.min(80, current * 1.55) });
    state.tool = "cursor";
    $$('[data-tool]').forEach((x) =>
      x.classList.toggle("active", x.dataset.tool === "cursor"),
    );
    canvas.classList.remove("draw-mode");
    return;
  }
  if (state.tool === "erase") {
    const d = hitTest(p);
    if (d) {
      checkpoint();
      state.drawings = state.drawings.filter((x) => x.id !== d.id);
      saveDrawings();
      drawAll();
    }
    return;
  }
  if (state.tool === "text") {
    const text = prompt("Text note");
    if (text) {
      const d = newDrawing("text", p);
      d.text = text;
      const size = workspacePreferences.get("drawing-text-size");
      if (size) d.textSize = size;
      state.draft = d;
      finishDraft();
    }
    return;
  }
  if (state.tool === "path") {
    if (!state.draft) {
      state.draft = newDrawing("path", p);
      state.draft.preview = p;
    } else {
      state.draft.points.push(p);
      state.draft.b = clone(p);
      state.draft.preview = p;
    }
    drawAll();
    return;
  }
  if (state.draft && twoClickTools.has(state.tool)) {
    if (state.draft.type === "measure" && !validMeasureEnd(state.draft, p)) return;
    p = constrainLinePoint(state.draft.a, p, e.shiftKey && state.draft.type === "line");
    if (isPosition(state.draft)) updatePositionDraft(state.draft, p);
    else state.draft.b = p;
    finishDraft();
    return;
  }
  state.draft = newDrawing(state.tool, p);
  if (!twoClickTools.has(state.tool)) canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove = (e) => {
  if (!state.draft) return;
  const p = constrainLinePoint(state.draft.a, point(e), e.shiftKey && state.draft.type === "line");
  if (state.draft.type === "measure" && !validMeasureEnd(state.draft, p)) {
    state.draft.b = state.draft.a;
    drawAll();
    return;
  }
  if (state.draft.type === "path") {
    state.draft.preview = p;
    drawAll();
    return;
  }
  if (isPosition(state.draft)) updatePositionDraft(state.draft, p);
  else state.draft.b = p;
  if (state.tool === "brush") state.draft.points.push(p);
  drawAll();
};
canvas.onpointerup = () => {
  if (!state.draft) return;
  if (twoClickTools.has(state.tool) || state.draft.type === "path") return;
  finishDraft();
};
// Lightweight Charts does not receive the drawing layer's captured movement.
const drawingCrosshair = document.createElement("div");
drawingCrosshair.className = "drawing-crosshair";
drawingCrosshair.hidden = true;
drawingCrosshair.setAttribute("aria-hidden", "true");
const drawingCrosshairTime = document.createElement("time");
const drawingCrosshairPrice = document.createElement("output");
drawingCrosshair.append(drawingCrosshairTime, drawingCrosshairPrice);
shell.append(drawingCrosshair);
function updateDrawingCrosshair(event) {
  const bounds = chartElement.getBoundingClientRect();
  const x = (event.clientX - bounds.left) / interfaceScale();
  const y = (event.clientY - bounds.top) / interfaceScale();
  const { width, height } = chart.paneSize();
  const capturedByShell = event.target === shell && shell.hasPointerCapture(event.pointerId);
  const overPlot = chartWorkspaceActive() && !chartControl(event.target)
    && (capturedByShell || chartElement.contains(event.target) || event.target === canvas)
    && x >= 0 && y >= 0 && x < width && y < height;
  const drawing = state.tool !== "cursor" || Boolean(state.interaction);
  shell.classList.toggle("is-crosshair-pointer", overPlot && (chartSettings.crosshair || drawing));
  if (!overPlot || !drawing) {
    drawingCrosshair.hidden = true;
    return;
  }
  const { time, price } = point(event);
  if (time == null || price == null) {
    drawingCrosshair.hidden = true;
    return;
  }
  if (drawingCrosshair.hidden) chart.clearCrosshairPosition();
  const shellBounds = shell.getBoundingClientRect();
  drawingCrosshair.style.left = `${(bounds.left - shellBounds.left) / interfaceScale()}px`;
  drawingCrosshair.style.top = `${(bounds.top - shellBounds.top) / interfaceScale()}px`;
  drawingCrosshair.style.width = `${width}px`;
  drawingCrosshair.style.height = `${height}px`;
  drawingCrosshair.style.setProperty("--crosshair-x", `${x}px`);
  drawingCrosshair.style.setProperty("--crosshair-y", `${y}px`);
  drawingCrosshair.style.setProperty("--crosshair-stroke", `${chartSettings.crosshairWidth}px ${{solid: "solid", dash: "dashed", dot: "dotted"}[chartSettings.crosshairStyle]} ${chartSettings.crosshairColor}`);
  drawingCrosshair.style.setProperty("--crosshair-label", chartSettings.crosshairLabelColor);
  drawingCrosshair.style.setProperty("--crosshair-font-size", `${chartSettings.axisFontSize}px`);
  const date = formatChartAxisTime(time, chartSettings.labelTimeFormat);
  if (drawingCrosshairTime.textContent !== date) drawingCrosshairTime.textContent = date;
  drawingCrosshairPrice.textContent = series.priceFormatter().format(price);
  const dateHalf = date.length * chartSettings.axisFontSize * 0.3 + 5;
  drawingCrosshair.style.setProperty("--crosshair-label-x", `${Math.max(dateHalf, Math.min(width - dateHalf, x))}px`);
  drawingCrosshair.hidden = false;
  const candle = sourceCandleAt(time);
  if (candle) setOHLC(candle);
}
shell.addEventListener("pointermove", updateDrawingCrosshair, { capture: true, passive: true });
function concealDrawingCrosshair() {
  drawingCrosshair.hidden = true;
  shell.classList.remove("is-crosshair-pointer");
}
shell.addEventListener("pointerleave", concealDrawingCrosshair);
shell.addEventListener("pointercancel", concealDrawingCrosshair);

// Capture active drawing gestures before Lightweight Charts can consume them.
// The canvas remains the rendering surface, while the shell is the reliable input surface.
shell.addEventListener(
  "pointerdown",
  (event) => {
    if (!chartWorkspaceActive() || chartControl(event.target)) return;
    if (event.pointerType === "touch" && !event.isPrimary) return;
    if (state.tool === "cursor") {
      if (event.button !== 0 || event.pointerType !== "mouse" || !event.shiftKey ||
          event.altKey || event.ctrlKey || event.metaKey || state.interaction ||
          (!chartElement.contains(event.target) && event.target !== canvas)) return;
      const start = point(event);
      if (!isDrawingSurface(start) || !validDrawingPoint(start)) return;
      const line = hitTest(start);
      if (line && !line.locked && !line.hidden && ["line", "trend"].includes(line.type)) {
        const a = xy(line.a), b = xy(line.b || line.a);
        if ((valid(a) && Math.hypot(start.x - a.x, start.y - a.y) < 7) ||
            (valid(b) && Math.hypot(start.x - b.x, start.y - b.y) < 9)) return;
      }
      if (!line) {
        const indicator = selectedLiquidityHandle(start) ? selectedIndicatorObject() : indicatorHitTest(start);
        if (indicator?.type === "indicator-liquidity" && !indicator.locked) return;
      }
      selectDrawingTool("measure");
      measureShortcutPress = { id: event.pointerId, x: start.x, y: start.y };
      shell.setPointerCapture(event.pointerId);
    }
    if (event.button === 2) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    const previousDraft = state.draft;
    canvas.onpointerdown(event);
    if (event.pointerType === "touch") {
      const start = point(event);
      if (isDrawingSurface(start)) {
        const dragDraft = !previousDraft && twoClickTools.has(state.tool) ? state.draft : null;
        drawingTouchPress = { id: event.pointerId, start, dragDraft };
        if (dragDraft) shell.setPointerCapture(event.pointerId);
      }
    }
  },
  true,
);
shell.addEventListener(
  "pointermove",
  (event) => {
    if (!state.draft || state.tool === "cursor" || chartControl(event.target) ||
        (event.pointerType === "touch" && event.pointerId !== drawingTouchPress?.id)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    canvas.onpointermove(event);
  },
  true,
);
shell.addEventListener(
  "pointerup",
  (event) => {
    const touchPress = event.pointerId === drawingTouchPress?.id ? drawingTouchPress : null;
    if (touchPress) drawingTouchPress = null;
    if (event.pointerType === "touch" && !touchPress) return;
    if (!state.draft || state.tool === "cursor" || chartControl(event.target)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (touchPress?.dragDraft === state.draft) {
      const end = point(event);
      if (Math.hypot(end.x - touchPress.start.x, end.y - touchPress.start.y) >= 4) {
        if (!isDrawingSurface(end) || !validDrawingPoint(end) ||
            (state.draft.type === "measure" && !validMeasureEnd(state.draft, end))) {
          cancelDrawingTool("invalid_touch_drawing_range");
          return;
        }
        if (isPosition(state.draft)) updatePositionDraft(state.draft, end);
        else state.draft.b = end;
        finishDraft();
        return;
      }
    }
    if (measureShortcutPress?.id === event.pointerId) {
      const start = measureShortcutPress;
      measureShortcutPress = null;
      const end = point(event);
      if (state.draft.type === "measure" && Math.hypot(end.x - start.x, end.y - start.y) >= 3) {
        if (!isDrawingSurface(end) || !validMeasureEnd(state.draft, end)) {
          cancelDrawingTool("invalid_measure_range");
          return;
        }
        state.draft.b = end;
        finishDraft();
        return;
      }
    }
    canvas.onpointerup(event);
  },
  true,
);
shell.addEventListener("pointercancel", (event) => {
  if (measureShortcutPress?.id === event.pointerId || drawingTouchPress?.id === event.pointerId)
    cancelDrawingTool("pointercancel");
}, true);

// Lightweight Charts listens to Touch Events separately from Pointer Events. Keep
// the whole touch sequence with the drawing owner, including the final touchend.
let chartTouchOwnedByDrawing = false;
shell.addEventListener("touchstart", event => {
  if (!chartTouchOwnedByDrawing && !drawingTouchPress && !state.interaction) return;
  chartTouchOwnedByDrawing = true;
  event.stopImmediatePropagation();
}, { capture: true, passive: true });
for (const type of ["touchmove", "touchend", "touchcancel"]) {
  shell.addEventListener(type, event => {
    if (!chartTouchOwnedByDrawing) return;
    event.stopImmediatePropagation();
    if (!event.touches.length) chartTouchOwnedByDrawing = false;
  }, { capture: true, passive: true });
}
shell.addEventListener(
  "dblclick",
  (event) => {
    if (state.draft?.type !== "path" || state.draft.points.length < 2 || chartControl(event.target)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    finishDraft();
  },
  true,
);
let lockedChartGesture;
function beginLockedChartGesture(event, select) {
  const scale = series.priceScale();
  const origin = series.coordinateToPrice(0), next = series.coordinateToPrice(1);
  lockedChartGesture = {
    pointerId: event.pointerId, x: event.clientX, y: event.clientY,
    chartId: state.file?.chartId, timeframe: state.tf, select,
    priceRange: scale.options().autoScale ? scale.getVisibleRange() : null,
    pricePerPixel: Number.isFinite(origin) && Number.isFinite(next) ? origin - next : 0,
    frame: 0, moved: false,
  };
}
function applyLockedPricePan(gesture) {
  gesture.frame = 0;
  if (gesture.chartId !== state.file?.chartId || gesture.timeframe !== state.tf) return;
  const shift = gesture.dy / interfaceScale() * gesture.pricePerPixel;
  series.priceScale().setVisibleRange({ from: gesture.priceRange.from + shift, to: gesture.priceRange.to + shift });
  resetPriceRangeOnFit = true;
  scheduleDraw();
}
window.addEventListener("pointermove", event => {
  const gesture = lockedChartGesture;
  if (!gesture || event.pointerId !== gesture.pointerId) return;
  gesture.dy = event.clientY - gesture.y;
  gesture.moved ||= Math.hypot(event.clientX - gesture.x, gesture.dy) >= 3;
  if (!gesture.priceRange || !gesture.pricePerPixel || (!gesture.pricePanned && Math.abs(gesture.dy) < 3)) return;
  gesture.pricePanned = true;
  // The native chart handles horizontal movement. Apply the price shift after its input handler.
  if (!gesture.frame) gesture.frame = requestAnimationFrame(() => applyLockedPricePan(gesture));
}, { passive: true });
function endLockedChartGesture(event) {
  const gesture = lockedChartGesture;
  if (!gesture || event.pointerId !== gesture.pointerId) return;
  lockedChartGesture = null;
  if (gesture.frame) {
    cancelAnimationFrame(gesture.frame);
    if (event.type === "pointerup") applyLockedPricePan(gesture);
  }
  if (event.type === "pointerup" && !gesture.moved &&
      Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) < 3 &&
      gesture.chartId === state.file?.chartId && gesture.timeframe === state.tf) gesture.select();
  state.pointerIsPanning = false;
  scheduleChartViewport(90);
}
window.addEventListener("pointerup", endLockedChartGesture, true);
window.addEventListener("pointercancel", endLockedChartGesture, true);
shell.addEventListener(
  "pointerdown",
  (e) => {
    if (state.tool !== "cursor" || e.target === canvas || e.button !== 0 || chartControl(e.target) ||
        (e.pointerType === "touch" && !e.isPrimary)) return;
    // The floating editor lives above the chart but is still inside the shell.
    // Do not treat a click on one of its controls (including the drag grip) as
    // an empty-chart click that clears the selected drawing.
    if (e.target.closest("#drawingToolbar")) return;
    const p = point(e);
    if (!isDrawingSurface(p)) return;
    const duplicate = e.ctrlKey || e.metaKey;
    const touch = e.pointerType === "touch";
    const d = hitTest(p, touch);
    if (duplicate && !d && startGroupSelection(e)) return;
    const positionHandle = d ? null : selectedIndicatorPositionHandle(p);
    const selectedOverlay = selectedIndicatorObject();
    const liquidityHandle = d ? null : selectedLiquidityHandle(p);
    const indicatorItem = positionHandle || liquidityHandle ? selectedOverlay : d ? null : indicatorHitTest(p);
    if (indicatorItem) {
      if (indicatorItem.locked && !duplicate) {
        beginLockedChartGesture(e, () => selectIndicatorObject(indicatorItem.id));
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      selectIndicatorObject(indicatorItem.id);
      if (!indicatorItem.locked) {
        const position = isIndicatorPosition(indicatorItem);
        const start = position ? point(e, true) : p;
        state.interaction = {
          indicatorId: indicatorItem.id,
          mode: position ? `indicator-position-${positionHandle?.level ?? "move"}`
            : indicatorItem.type === "indicator-liquidity" ? `liquidity-${liquidityHandle?.level ?? "move"}` : "indicator-move",
          start, last: start, beforeEdit: historySnapshot(),
        };
        canvas.classList.add("selection-active");
        shell.setPointerCapture(e.pointerId);
      }
      return;
    }
    if (!d) {
      if (state.selected || state.indicator.selectedObjectId || state.selectedIds.length || state.treeSelectedIds.length)
        selectDrawing(null);
      return;
    }
    const onMeasureLabel = measureLabelContains(d, p) && !duplicate;
    if (onMeasureLabel && (!touch || d.locked)) {
      e.preventDefault();
      e.stopPropagation();
      selectDrawing(d.id);
      if (touch) {
        drawingTouchPress = { id: e.pointerId, start: p, dragDraft: null };
        shell.setPointerCapture(e.pointerId);
      }
      return;
    }
    if (d.locked && !duplicate) {
      beginLockedChartGesture(e, () => selectDrawing(d.id));
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    selectDrawing(d.id);
    if (d.locked) return;
    if (duplicate) {
      const start = isPosition(d) ? point(e, true) : p;
      if (!validDrawingPoint(start)) return;
      state.interaction = {
        id: d.id, mode: "copy", pointerId: e.pointerId, start, source: d,
        chartIdentity: state.file?.chartId || state.file?.id, timeframe: state.tf,
      };
      canvas.classList.add("selection-active");
      shell.setPointerCapture(e.pointerId);
      return;
    }
    const a = xy(d.a),
      b = xy(d.b || d.a);
    let mode = "move";
    const isFreeform = ["brush", "path", INDICATOR_COPY].includes(d.type);
    let vertexIndex = -1;
    if (d.type === "path") {
      const vertices = (d.points || []).map(xy);
      vertexIndex = vertices.findIndex(
        (vertex) => valid(vertex) && Math.hypot(p.x - vertex.x, p.y - vertex.y) <= 12,
      );
      if (vertexIndex >= 0) mode = "path-vertex";
    }
    if (isPosition(d)) {
      const corner = positionHandleAt(positionGeometry(d)?.handles, p);
      if (corner) mode = `position-${corner.level}`;
    } else if (!isFreeform && !onMeasureLabel) {
      const fromA = Math.hypot(p.x - a.x, p.y - a.y);
      const fromB = Math.hypot(p.x - b.x, p.y - b.y);
      const canGrabA = fromA < (touch ? 14 : 7);
      const canGrabB = fromB < (touch ? 14 : 9) && !["hline", "vline", "text"].includes(d.type);
      if (canGrabA && (!touch || !canGrabB || fromA <= fromB)) mode = "a";
      else if (canGrabB) mode = "b";
    }
    const start = isPosition(d) ? point(e, true) : p;
    state.interaction = { id: d.id, mode, start, last: start, vertexIndex, onMeasureLabel, beforeEdit: historySnapshot() };
    canvas.classList.add("selection-active");
    shell.setPointerCapture(e.pointerId);
  },
  true,
);
shell.addEventListener(
  "pointermove",
  (e) => {
    if (!state.interaction || (e.pointerType === "touch" && !e.isPrimary)) return;
    e.preventDefault();
    e.stopPropagation();
    const interaction = state.interaction;
    const p = point(e, interaction.mode.startsWith("indicator-position-"));
    if (!isDrawingSurface(p)) return;
    if (interaction.onMeasureLabel &&
        Math.hypot(p.x - interaction.start.x, p.y - interaction.start.y) < 4 &&
        interaction.last === interaction.start) return;
    if (interaction.mode === "copy") {
      if (e.pointerId !== interaction.pointerId || !drawingCopyIsCurrent(interaction) || !validDrawingPoint(p)) return;
      const { start, source } = interaction;
      interaction.preview = null;
      if (Math.hypot(p.x - start.x, p.y - start.y) >= 3 && (p.time !== start.time || p.price !== start.price)) {
        const copy = clone(source);
        const deltaBars = isPosition(source) ? positionWidthBars(state.data, start.time, p.time, state.tf) : undefined;
        if (moveDrawing(copy, Number(p.time) - Number(start.time), Number(p.price) - Number(start.price), deltaBars)) {
          interaction.preview = copy;
        }
      }
      drawAll();
      return;
    }
    if (interaction.mode === "select") {
      state.selectionBox.b = p;
      drawAll();
      return;
    }
    if (interaction.mode.startsWith("indicator-position-")) {
      const item = indicatorObject(interaction.indicatorId);
      if (!item || item.locked || p.time == null || p.price == null) return;
      const drawing = positionDrawingFor(item);
      const part = interaction.mode.slice("indicator-position-".length);
      const edited = part === "move"
        ? translatePosition(drawing, state.data, state.tf,
          positionWidthBars(state.data, interaction.last.time, p.time, state.tf),
          p.price - interaction.last.price)
        : editPositionPart(drawing, part, p, interaction);
      if (edited) storePositionEdit(item, drawing, edited);
      interaction.last = p;
      updateToolbar();
      drawAll();
      return;
    }
    if (interaction.mode.startsWith("liquidity-")) {
      const item = indicatorObject(interaction.indicatorId);
      if (!item || item.locked || !validDrawingPoint(p)) return;
      const ends = liquidityEndpoints(item);
      const part = interaction.mode.slice("liquidity-".length);
      if (part === "move") {
        if (!validDrawingPoint(interaction.last)) return;
        const dt = Number(p.time) - Number(interaction.last.time);
        const dp = Number(p.price) - Number(interaction.last.price);
        const fixed = e.shiftKey ? ends.a.price + dp : null;
        if (Math.min(ends.a.time, ends.b.time) + dt <= 0) return;
        item.liquidityEdit = {
          a: { time: ends.a.time + dt, price: ends.a.price + dp },
          b: { time: ends.b.time + dt, price: fixed ?? ends.b.price + dp },
        };
      } else {
        const next = constrainLinePoint(ends[part === "a" ? "b" : "a"], p, e.shiftKey);
        item.liquidityEdit = { ...ends, [part]: { time: Number(next.time), price: Number(next.price) } };
      }
      item.customized = true;
      interaction.last = p;
      drawAll();
      return;
    }
    if (state.interaction.mode === "indicator-move") {
      const indicatorItem = indicatorObject(state.interaction.indicatorId);
      if (!indicatorItem || indicatorItem.locked) return;
      const deltaTime = Number.isFinite(Number(p.time)) && Number.isFinite(Number(state.interaction.last.time))
        ? Number(p.time) - Number(state.interaction.last.time)
        : 0;
      const deltaPrice = Number.isFinite(Number(p.price)) && Number.isFinite(Number(state.interaction.last.price))
        ? Number(p.price) - Number(state.interaction.last.price)
        : 0;
      indicatorItem.offsetTime = (Number(indicatorItem.offsetTime) || 0) + deltaTime;
      indicatorItem.offsetPrice = (Number(indicatorItem.offsetPrice) || 0) + deltaPrice;
      delete indicatorItem.offsetX;
      delete indicatorItem.offsetY;
      indicatorItem.customized = true;
      state.interaction.last = p;
      drawAll();
      return;
    }
    const
      d = selected();
    if (!d || p.time == null || p.price == null) return;
    if (isPosition(d) && state.interaction.mode.startsWith("position-")) {
      const part = state.interaction.mode.slice(9);
      const edited = editPositionPart(d, part, p, interaction);
      if (edited) Object.assign(d, edited);
    } else if (state.interaction.mode === "path-vertex") {
      const index = state.interaction.vertexIndex;
      if (!Array.isArray(d.points) || index < 0 || index >= d.points.length) return;
      d.points[index] = clone(p);
      d.a = clone(d.points[0]);
      d.b = clone(d.points.at(-1));
    } else if (state.interaction.mode === "move") {
      moveDrawing(
        d,
        Number(p.time) - Number(state.interaction.last.time),
        Number(p.price) - Number(state.interaction.last.price),
        isPosition(d) ? positionWidthBars(state.data, state.interaction.last.time, p.time, state.tf) : undefined,
      );
    } else {
      const end = state.interaction.mode;
      if (d.type === "measure") {
        const other = d[end === "a" ? "b" : "a"];
        const left = Number(d[end].time) < Number(other.time);
        if (left ? Number(p.time) >= Number(other.time) : Number(p.time) <= Number(other.time)) return;
      }
      d[end] = constrainLinePoint(d[end === "a" ? "b" : "a"], p,
        e.shiftKey && ["line", "trend"].includes(d.type) && ["a", "b"].includes(end));
    }
    state.interaction.last = p;
    if (isPosition(d)) updateToolbar();
    drawAll();
  },
  true,
);
shell.addEventListener(
  "pointerup",
  (e) => {
    if (!state.interaction || (e.pointerType === "touch" && !e.isPrimary)) return;
    e.preventDefault();
    e.stopPropagation();
    const interaction = state.interaction;
    if (interaction.mode === "copy") {
      if (e.pointerId !== interaction.pointerId) return;
      clearDrawingCopy(interaction);
      if (interaction.preview && drawingCopyIsCurrent(interaction) && isDrawingSurface(point(e))) {
        checkpoint();
        const copy = { ...interaction.preview, id: createUniqueId() };
        state.drawings.push(copy);
        selectDrawing(copy.id);
        saveDrawings();
      } else drawAll();
      return;
    }
    if (state.interaction.mode === "select" && state.selectionBox) {
      const { a, b } = state.selectionBox,
        left = Math.min(a.x, b.x),
        right = Math.max(a.x, b.x),
        top = Math.min(a.y, b.y),
        bottom = Math.max(a.y, b.y);
      state.selectedIds = state.drawings
        .filter((drawing) => {
          if (drawing.hidden) return false;
          const points = (drawing.points?.length ? drawing.points : [drawing.a, drawing.b || drawing.a])
            .map(xy)
            .filter(valid);
          if (!points.length) return false;
          const xs = points.map((point) => point.x);
          const ys = points.map((point) => point.y);
          return Math.max(...xs) >= left && Math.min(...xs) <= right &&
            Math.max(...ys) >= top && Math.min(...ys) <= bottom;
        })
        .map((drawing) => drawing.id);
      state.selected = state.selectedIds[0] || null;
      state.selectionBox = null;
      log.chart.info("DRAWING_MULTI_SELECTION_COMPLETED", {
        selectedCount: state.selectedIds.length,
        ids: state.selectedIds,
      });
      updateToolbar();
      renderObjectTree();
    }
    recordDrawingInteraction(interaction);
    state.interaction = null;
    canvas.classList.remove("selection-active");
    if (!interaction.indicatorId) saveDrawings();
    saveIndicatorObjectOverrides();
    if (selectedPositionItem()) updateToolbar();
    drawAll();
  },
  true,
);
function recordDrawingInteraction({ beforeEdit, indicatorId, id }) {
  if (!beforeEdit) return;
  const before = indicatorId
    ? beforeEdit.indicatorObjects.find(item => item.id === indicatorId)
    : beforeEdit.drawings.find(item => item.id === id);
  const after = indicatorId ? indicatorObject(indicatorId) : state.drawings.find(item => item.id === id);
  if (before && after && JSON.stringify(before) !== JSON.stringify(after)) checkpoint(beforeEdit);
}
function editPositionPart(drawing, part, point, interaction) {
  if (part !== "start" && part !== "end") return editPositionLevel(drawing, part, point.price);
  if (!interaction.entryDragAxis) {
    const dx = Math.abs(point.x - interaction.start.x);
    const dy = Math.abs(point.y - interaction.start.y);
    if (Math.max(dx, dy) < 3) return null;
    interaction.entryDragAxis = dy > dx ? "price" : "time";
  }
  if (interaction.entryDragAxis === "price") return editPositionLevel(drawing, "entry", point.price);
  return editPositionTime(drawing, part, point.time, positionRightTime(drawing, state.data, state.tf));
}
for (const [id, level] of [["positionTarget", "target"], ["positionStop", "stop"]]) {
  $("#" + id).addEventListener("change", (event) => {
    const item = selectedPositionItem();
    if (!item || item.locked) return;
    const drawing = positionDrawingFor(item);
    const edited = event.target.value.trim() ? editPositionLevel(drawing, level, event.target.value) : null;
    if (!edited) {
      updateToolbar();
      return;
    }
    applyPositionEdit(item, drawing, edited);
  });
}
$("#positionBars").addEventListener("change", (event) => {
  const item = selectedPositionItem(), bars = Number(event.target.value);
  if (!item || item.locked) return;
  const drawing = positionDrawingFor(item);
  if (!Number.isFinite(bars) || bars <= 0) {
    updateToolbar();
    return;
  }
  const endTime = positionEndTime(state.data, drawing.a.time, state.tf, bars);
  const edited = editPositionTime(drawing, "end", endTime);
  if (edited) applyPositionEdit(item, drawing, edited);
});
shell.addEventListener("lostpointercapture", cancelDrawingCopy);
shell.addEventListener("pointercancel", (event) => {
  if (state.interaction?.mode === "copy") {
    cancelDrawingCopy(event);
    return;
  }
  const interaction = state.interaction;
  if (!interaction || (event.pointerType === "touch" && !event.isPrimary)) return;
  recordDrawingInteraction(interaction);
  state.interaction = null;
  state.selectionBox = null;
  canvas.classList.remove("selection-active");
  if (interaction.indicatorId) saveIndicatorObjectOverrides();
  else if (interaction.id) saveDrawings();
  updateToolbar();
  drawAll();
});
function changeStyle(persist = true) {
  const indicatorItem = selectedIndicatorObject();
  if (indicatorItem) {
    if (indicatorItem.locked) return;
    indicatorItem.color = $("#strokeColor").value;
    indicatorItem.fill = $("#fillColor").value;
    indicatorItem.width = +$("#lineWidth").value;
    indicatorItem.lineStyle = $("#lineStyle").value;
    indicatorItem.opacity = +$("#fillOpacity").value;
    indicatorItem.customized = true;
    const hasText = ["indicator-label", "indicator-liquidity"].includes(indicatorItem.type) || indicatorItem.primaryKind === "MBL";
    if (hasText) indicatorItem.text = $("#objectText").value;
    if (hasText || indicatorItem.type === "indicator-icon") indicatorItem.size = +$("#objectSize").value;
    saveIndicatorObjectOverrides();
    if (persist) renderObjectTree();
    drawAll();
    return;
  }
  const targets = state.drawings.filter((drawing) =>
    state.selectedIds.includes(drawing.id) && drawing.type !== INDICATOR_COPY,
  );
  if (!targets.length) return;
  const style = {
    stroke: $("#strokeColor").value,
    fill: $("#fillColor").value,
    width: +$("#lineWidth").value,
    style: $("#lineStyle").value,
    opacity: +$("#fillOpacity").value,
  };
  targets.forEach((d) => {
    d.style = { ...style };
    if (d.type === "text") {
      d.text = $("#objectText").value || d.text;
      d.textSize = +$("#objectSize").value || d.textSize || 13;
    }
  });
  if (persist) {
    state.defaults = style;
    workspacePreferences.set("drawing-style", style);
    if (targets.some((drawing) => drawing.type === "text")) {
      workspacePreferences.set("drawing-text-size", Number($("#objectSize").value));
    }
    saveDrawings();
  }
  drawAll();
}
const drawingStyleInputs = new WeakSet();
["strokeColor", "fillColor", "lineWidth", "lineStyle", "fillOpacity", "objectText", "objectSize"].forEach(
  (id) => {
    const input = $("#" + id);
    const edit = (persist) => {
      const item = selectedIndicatorObject();
      if (!colorDrawingSnapshot) {
        if (!drawingStyleInputs.has(input) && (item ? !item.locked : state.selectedIds.length > 0)) checkpoint();
        if (persist) drawingStyleInputs.delete(input);
        else drawingStyleInputs.add(input);
      }
      changeStyle(persist);
    };
    input.addEventListener("input", () => edit(false));
    input.addEventListener("change", () => edit(true));
  },
);
$("#lockDrawing").onclick = () => {
  const indicatorItem = selectedIndicatorObject();
  if (indicatorItem) {
    checkpoint();
    indicatorItem.locked = !indicatorItem.locked;
    saveIndicatorObjectOverrides();
    updateToolbar();
    renderObjectTree();
    drawAll();
    return;
  }
  const d = selected();
  if (!d) return;
  checkpoint();
  d.locked = !d.locked;
  saveDrawings();
  updateToolbar();
  drawAll();
};
function changeRiskRewardLevels(delta) {
  const d = selected();
  if (d?.type !== "rr" || d.locked) return;
  const count = d.rrLevels ?? DEFAULT_RISK_REWARD_LEVELS;
  const next = Math.max(0, count + delta);
  if (next === count) return;
  checkpoint();
  d.rrLevels = next;
  saveDrawings();
  updateToolbar();
  drawAll();
}
$("#rrAddLevels").onclick = () => changeRiskRewardLevels(5);
$("#rrRemoveLevels").onclick = () => changeRiskRewardLevels(-5);
function changeLiquidityLength(delta) {
  const item = selectedIndicatorObject();
  if (item?.type !== "indicator-liquidity") return;
  const ends = liquidityEndpoints(item);
  const right = ends.a.time > ends.b.time ? "a" : "b";
  const left = ends[right === "a" ? "b" : "a"];
  const endpoint = ends[right];
  let time = positionEndTime(state.data, endpoint.time, state.tf, delta);
  if (delta < 0) {
    const minimum = positionEndTime(state.data, left.time, state.tf, 1);
    time = Math.max(time, Math.min(minimum, endpoint.time));
  }
  if (!Number.isFinite(time) || time === endpoint.time) return;
  checkpoint();
  item.liquidityEdit = { ...ends, [right]: { ...endpoint, time } };
  item.customized = true;
  saveIndicatorObjectOverrides();
  drawAll();
}
$("#extendLiquidity").onclick = () => changeLiquidityLength(200);
$("#shortenLiquidity").onclick = () => changeLiquidityLength(-200);
function duplicateIndicatorObject(item) {
  const ids = indicatorCopyIds(item.id);
  const [rootId] = ids;
  const original = indicatorObject(rootId) ?? item;
  const scratch = document.createElement("canvas").getContext("2d");
  const snapshot = { ...state, indicator: { ...state.indicator, hitBoxes: [] } };
  const capture = recordIndicatorCopy(scratch, ids, context => {
    drawIndicator(canvas.clientWidth, canvas.clientHeight, context, snapshot);
    return snapshot.indicator.hitBoxes;
  });
  const anchors = chartViewAnchors(), spacing = rawCandleSpacing();
  const pixelLayout = ["indicator-label", "indicator-icon"].includes(original.type) && original.primaryKind !== "MBL";
  const offset = indicatorOffset(original);
  const markerPoint = { time: Number(original.time) + offset.time, price: Number(original.price) + offset.price };
  const markerPixel = pixelLayout && !original.id.endsWith(":number") && validDrawingPoint(markerPoint)
    ? indicatorCopyCoordinate(markerPoint) : null;
  const copy = createIndicatorCopy(capture, {
    name: original.name,
    pixelLayout,
    origin: markerPixel ? { point: markerPoint, pixel: markerPixel } : null,
    anchorAt(x, y) {
      const time = fractionalTimeAtCoordinate(state.data, x, anchors, state.tf, spacing);
      const price = series.coordinateToPrice(y);
      return Number.isFinite(time) && time > 0 && Number.isFinite(price) ? { time, price } : null;
    },
  });
  if (!copy) {
    toast("Show the indicator object on the chart before duplicating it", "info");
    return;
  }
  checkpoint();
  copy.id = createUniqueId();
  copy.locked = true;
  state.drawings.push(copy);
  selectDrawing(copy.id);
  saveDrawings();
}
$("#copyDrawing").onclick = () => {
  const d = selected();
  if (!d) {
    const item = selectedIndicatorObject();
    if (item) duplicateIndicatorObject(item);
    return;
  }
  checkpoint();
  const copy = clone(d);
  copy.id = createUniqueId();
  moveDrawing(copy, state.tf * 3, (state.data.at(-1)?.close || 1) * 0.001);
  state.drawings.push(copy);
  selectDrawing(copy.id);
  saveDrawings();
};
$("#deleteDrawing").onclick = () => {
  const indicatorItem = selectedIndicatorObject();
  if (indicatorItem) {
    checkpoint();
    indicatorItem.hidden = true;
    saveIndicatorObjectOverrides();
    state.indicator.selectedObjectId = null;
    updateToolbar();
    renderObjectTree();
    drawAll();
    return;
  }
  if (!state.selectedIds.length) return;
  const removedIds = [...state.selectedIds];
  checkpoint();
  state.drawings = state.drawings.filter(
    (x) => !state.selectedIds.includes(x.id),
  );
  selectDrawing(null);
  saveDrawings();
  log.chart.info("DRAWINGS_DELETED", {
    removedCount: removedIds.length,
    ids: removedIds,
    remaining: state.drawings.length,
  });
};
let latestRightClickAt = 0;
shell.addEventListener("contextmenu", (event) => {
  if (!chartWorkspaceActive()) return;
  event.preventDefault();
  const now = performance.now();
  const isDoubleRightClick = now - latestRightClickAt <= 360;
  latestRightClickAt = now;
  if (!isDoubleRightClick || (state.tool === "cursor" && !state.draft)) return;
  cancelDrawingTool("contextmenu", { preservePath: true });
});
async function stepCalculationHistory(entry, source, destination) {
  const context = state.indicator.resultContext;
  if (restoringCalculationHistory || state.indicator.loading || !context?.cacheId || context.chartId !== entry.chartId) return;
  restoringCalculationHistory = true;
  updateHistoryButtons();
  try {
    if (!await restoreCachedIndicator(entry.cacheId, { replaceCurrent: true, stillRequested: () =>
      source.at(-1) === entry && (source === state.history || source === state.redo) })) {
      toast("The saved indicator calculation could not be restored", "error");
      return;
    }
    if (source.at(-1) !== entry) return;
    source.pop();
    destination.push({ chartId: context.chartId, cacheId: context.cacheId });
  } finally {
    restoringCalculationHistory = false;
    updateHistoryButtons();
  }
}
$("#undoBtn").onclick = () => {
  if (state.history.at(-1)?.cacheId) return stepCalculationHistory(state.history.at(-1), state.history, state.redo);
  const prev = state.history.pop();
  if (!prev) return;
  state.redo.push(historySnapshot(Boolean(prev.indicatorForm)));
  restoreHistorySnapshot(prev);
};
$("#redoBtn").onclick = () => {
  if (state.redo.at(-1)?.cacheId) return stepCalculationHistory(state.redo.at(-1), state.redo, state.history);
  const next = state.redo.pop();
  if (!next) return;
  state.history.push(historySnapshot(Boolean(next.indicatorForm)));
  if (state.history.length > 80) state.history.shift();
  restoreHistorySnapshot(next);
};
if ($("#lockAllBtn")) $("#lockAllBtn").onclick = () => {
  if (!state.drawings.length) return;
  checkpoint();
  const lock = state.drawings.some((drawing) => !drawing.locked);
  state.drawings.forEach((drawing) => (drawing.locked = lock));
  state.drawingsLocked = lock;
  $("#lockAllBtn").classList.toggle("active", lock);
  saveDrawings();
  updateToolbar();
  drawAll();
};
function syncDrawingVisibilityButton() {
  const hide = !state.drawingsVisible;
  const hideButton = $("#hideAllBtn");
  const hideLabel = hide ? "Show drawings" : "Hide drawings";
  hideButton.classList.toggle("active", hide);
  hideButton.classList.toggle("is-hidden-active", hide);
  hideButton.innerHTML = materialIcon(hide ? "visibility_off" : "visibility");
  hideButton.setAttribute("aria-pressed", String(hide));
  hideButton.setAttribute("aria-label", hideLabel);
  hideButton.title = hideLabel;
  if ($("#hideAllObjects")) $("#hideAllObjects").textContent = hide ? "Show all" : "Hide all";
}
$("#hideAllBtn").onclick = () => {
  checkpoint();
  const hide = state.drawingsVisible;
  state.drawings.forEach((drawing) => (drawing.hidden = hide));
  state.drawingsVisible = !hide;
  state.selected = null;
  syncDrawingVisibilityButton();
  saveDrawings();
  updateToolbar();
  drawAll();
};
if ($("#clearBtn")) $("#clearBtn").onclick = () => {
  if (!state.drawings.length) return;
  checkpoint();
  state.drawings = [];
  selectDrawing(null);
  saveDrawings();
};
const PANEL_MIN_WIDTH = 270;
const PANEL_MAX_WIDTH = 560;
const PANEL_DEFAULT_WIDTH = 300;
const PANEL_WIDTH_KEYS = {
  objectTree: "qg:object-tree-width:v2",
  indicatorModal: "qg:indicator-panel-width:v2",
};
let pinnedPanel = null;
const panelWidths = Object.fromEntries(
  Object.entries(PANEL_WIDTH_KEYS).map(([id, key]) => {
    const value = Number(localStorage.getItem(key));
    return [id, Number.isFinite(value) && value > 0 ? value : PANEL_DEFAULT_WIDTH];
  }),
);
function panelWidthLimit() {
  const workspaceWidth = $(".workspace").clientWidth;
  return Math.max(
    PANEL_MIN_WIDTH,
    Math.min(PANEL_MAX_WIDTH, Math.floor(workspaceWidth * 0.45), workspaceWidth - 360),
  );
}
function applyPinnedPanelWidth(panel, width, persist = false, notify = true) {
  if (!panel) return;
  const next = Math.min(panelWidthLimit(), Math.max(PANEL_MIN_WIDTH, Math.round(width)));
  panelWidths[panel.id] = next;
  if (panel === pinnedPanel)
    $(".workspace").style.setProperty("--qg-panel-width", `${next}px`);
  const handle = panel.querySelector(".panel-resize-handle");
  handle?.setAttribute("aria-valuenow", String(next));
  handle?.setAttribute("aria-valuemax", String(panelWidthLimit()));
  if (persist) {
    workspacePreferences.set("panel-widths", panelWidths);
    localStorage.setItem(PANEL_WIDTH_KEYS[panel.id], String(next));
  }
  if (notify) requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
}
function ensurePanelResizeHandle(panel) {
  if (panel.querySelector(".panel-resize-handle")) return;
  const handle = document.createElement("div");
  handle.className = "panel-resize-handle";
  handle.tabIndex = 0;
  handle.setAttribute("role", "separator");
  handle.setAttribute("aria-orientation", "vertical");
  handle.setAttribute("aria-label", "Resize pinned side panel");
  handle.setAttribute("aria-valuemin", String(PANEL_MIN_WIDTH));
  handle.setAttribute("aria-valuemax", String(PANEL_MAX_WIDTH));
  panel.prepend(handle);
  const resizeBy = (delta, persist = false) =>
    applyPinnedPanelWidth(panel, panelWidths[panel.id] + delta, persist);
  handle.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    if (event.key === "Home") applyPinnedPanelWidth(panel, PANEL_MIN_WIDTH, true);
    else if (event.key === "End") applyPinnedPanelWidth(panel, panelWidthLimit(), true);
    else resizeBy((event.key === "ArrowLeft" ? 1 : -1) * (event.shiftKey ? 32 : 12), true);
  });
  handle.addEventListener("pointerdown", (event) => {
    if (!panel.classList.contains("is-pinned") || event.button !== 0) return;
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    let previousClientX = event.clientX;
    let pendingWidth = panelWidths[panel.id];
    let resizeFrame = 0;
    const move = (moveEvent) => {
      if (moveEvent.pointerId !== event.pointerId) return;
      pendingWidth += previousClientX - moveEvent.clientX;
      previousClientX = moveEvent.clientX;
      if (!resizeFrame)
        resizeFrame = requestAnimationFrame(() => {
          resizeFrame = 0;
          applyPinnedPanelWidth(panel, pendingWidth);
        });
    };
    const stop = (stopEvent) => {
      if (stopEvent.type !== "blur" && stopEvent.pointerId !== event.pointerId) return;
      if (resizeFrame) cancelAnimationFrame(resizeFrame);
      applyPinnedPanelWidth(panel, pendingWidth, true);
      if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      window.removeEventListener("blur", stop);
    };
    // Window listeners also retain drag continuity if capture is unavailable
    // or the cursor leaves the thin handle before the next event.
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    window.addEventListener("blur", stop);
  });
}
function setPanelPinned(panel, pinned) {
  const focused = panel.contains(document.activeElement) ? document.activeElement : null;
  const scrollRegion = panel.querySelector(".indicator-body, .object-list");
  const scrollTop = scrollRegion?.scrollTop ?? 0;
  if (pinned && pinnedPanel && pinnedPanel !== panel) {
    pinnedPanel.classList.remove("is-pinned");
    const previousPin = pinnedPanel.querySelector(".panel-pin");
    if (previousPin) {
      previousPin.classList.remove("active");
      previousPin.setAttribute("aria-pressed", "false");
      previousPin.title = "Pin panel";
    }
  }
  pinnedPanel = pinned ? panel : (pinnedPanel === panel ? null : pinnedPanel);
  panel.classList.toggle("is-pinned", pinned);
  $(".workspace").classList.toggle("has-pinned-panel", Boolean(pinnedPanel));
  ensurePanelResizeHandle(panel);
  if (pinned) applyPinnedPanelWidth(panel, panelWidths[panel.id]);
  const dialog = panel.matches("#indicatorModal") ? panel.querySelector(".indicator-panel") : panel;
  dialog?.setAttribute("aria-modal", String(!pinned));
  const pin = panel.querySelector(".panel-pin");
  if (pin) {
    pin.classList.toggle("active", pinned);
    pin.setAttribute("aria-pressed", String(pinned));
    pin.title = pinned ? "Unpin panel" : "Pin panel";
  }
  requestAnimationFrame(() => {
    if (scrollRegion) scrollRegion.scrollTop = scrollTop;
    if (focused?.isConnected) focused.focus({ preventScroll: true });
    window.dispatchEvent(new Event("resize"));
  });
}
function closeSidePanel(panel) {
  setPanelPinned(panel, false);
  panel.classList.add("hidden");
}
function closeTransientPanels(event) {
  if (event?.target?.closest("#objectTree,#indicatorModal,#objectTreeBtn,#indicatorBtn")) return;
  const visiblePinnedPanel = [$("#objectTree"), $("#indicatorModal")].find(
    (panel) => panel.classList.contains("is-pinned") && !panel.classList.contains("hidden"),
  );
  if (visiblePinnedPanel) return;
  if (pinnedPanel && !pinnedPanel.classList.contains("hidden")) return;
  if (pinnedPanel?.classList.contains("hidden")) pinnedPanel = null;
  $("#objectTree").classList.add("hidden");
  $("#indicatorModal").classList.add("hidden");
}
$("#pinIndicatorPanel").onclick = () =>
  setPanelPinned($("#indicatorModal"), !$("#indicatorModal").classList.contains("is-pinned"));
$("#pinObjectTree").onclick = () =>
  setPanelPinned($("#objectTree"), !$("#objectTree").classList.contains("is-pinned"));
objectTreeBtn.onclick = () => {
  if (!chartWorkspaceActive()) return;
  if (!$("#objectTree").classList.contains("hidden")) {
    closeSidePanel($("#objectTree"));
    return;
  }
  setPanelPinned($("#indicatorModal"), false);
  $("#indicatorModal").classList.add("hidden");
  $("#objectTree").classList.remove("hidden");
  renderObjectTree();
};
$("#closeObjectTree").onclick = () => closeSidePanel($("#objectTree"));
window.addEventListener("resize", () => {
  if (pinnedPanel)
    applyPinnedPanelWidth(pinnedPanel, panelWidths[pinnedPanel.id], false, false);
});
shell.addEventListener("pointerdown", closeTransientPanels, true);
$("#objectSearch").oninput = renderObjectTree;
function objectByTreeId(id) {
  return state.drawings.find((drawing) => drawing.id === id) || indicatorObject(id);
}
function closeObjectActionMenus({ restoreFocus = false } = {}) {
  $("#objectList")?.querySelectorAll(".object-row.actions-open").forEach((row) => {
    row.classList.remove("actions-open", "actions-open-up");
    const trigger = row.querySelector(".object-more");
    trigger?.setAttribute("aria-expanded", "false");
    if (restoreFocus) trigger?.focus();
  });
}
function openObjectActionMenu(row, trigger) {
  closeObjectActionMenus();
  row.classList.add("actions-open");
  trigger.setAttribute("aria-expanded", "true");
  const menu = row.querySelector(".object-context-menu");
  const listRect = $("#objectList").getBoundingClientRect();
  const menuRect = menu.getBoundingClientRect();
  if (menuRect.bottom > listRect.bottom && row.getBoundingClientRect().top - menuRect.height >= listRect.top)
    row.classList.add("actions-open-up");
  queueMicrotask(() => menu.querySelector('[role="menuitem"]')?.focus());
}
function focusObjectOnChart(item) {
  const time = item?.a?.time ?? item?.positionEdit?.time ?? item?.time;
  if (!Number.isFinite(Number(time)) || !state.data.length) return;
  const target = Number(time);
  const first = Number(state.data[0].time);
  const last = Number(state.data.at(-1).time);
  let index;
  if (target < first) index = (target - first) / state.tf;
  else if (target > last) index = (state.data.length - 1) + (target - last) / state.tf;
  else index = lowerBoundTime(state.data, target);
  chart.timeScale().setVisibleLogicalRange({
    from: index - 35,
    to: index + 35,
  });
}
function selectTreeObject(id, append = false) {
  const item = objectByTreeId(id);
  if (!item) return;
  const current = append ? [...state.treeSelectedIds] : [];
  const exists = current.includes(id);
  state.treeSelectedIds = append
    ? (exists ? current.filter((selectedId) => selectedId !== id) : [...current, id])
    : [id];
  const manualIds = state.treeSelectedIds.filter((selectedId) => state.drawings.some((drawing) => drawing.id === selectedId));
  const indicatorIds = state.treeSelectedIds.filter((selectedId) => state.indicator.objectMap.has(selectedId));
  state.selectedIds = manualIds;
  state.selected = manualIds[0] || null;
  state.indicator.selectedObjectId = indicatorIds[0] || null;
  updateToolbar();
  renderObjectTree();
  drawAll();
}
function selectedTreeObjects({ fallbackToAll = true } = {}) {
  const selected = state.treeSelectedIds.map(objectByTreeId).filter(Boolean);
  return selected.length || !fallbackToAll
    ? selected
    : [...state.drawings, ...state.indicator.objects];
}
$("#newObjectFolder").onclick = () => {
  const name = prompt("Folder name");
  if (!name?.trim()) return;
  checkpoint();
  state.objectFolders.push({ id: createUniqueId(), name: name.trim().slice(0, 36) });
  saveObjectTreePreferences();
  renderObjectTree();
};
$("#objectList").addEventListener("click", (event) => {
  const folderDelete = event.target.closest("[data-folder-delete]");
  if (folderDelete) {
    event.preventDefault();
    event.stopImmediatePropagation();
    checkpoint();
    const id = folderDelete.dataset.folderDelete;
    state.drawings.forEach((drawing) => {
      if (drawing.folderId === id) delete drawing.folderId;
    });
    state.objectFolders = state.objectFolders.filter((folder) => folder.id !== id);
    state.collapsedObjectFolders = state.collapsedObjectFolders.filter((folderId) => folderId !== id);
    saveObjectTreePreferences();
    saveDrawings();
    renderObjectTree();
    return;
  }
  const folderToggle = event.target.closest("[data-folder-toggle]");
  if (folderToggle) {
    event.preventDefault();
    event.stopImmediatePropagation();
    const id = folderToggle.dataset.folderToggle;
    state.collapsedObjectFolders = state.collapsedObjectFolders.includes(id)
      ? state.collapsedObjectFolders.filter((folderId) => folderId !== id)
      : [...state.collapsedObjectFolders, id];
    saveObjectTreePreferences();
    renderObjectTree();
    return;
  }
  const row = event.target.closest("[data-object],[data-indicator-object]");
  if (!row) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const id = row.dataset.object || row.dataset.indicatorObject;
  const item = objectByTreeId(id);
  const action = event.target.closest("[data-action]")?.dataset.action;
  if (!item) return;
  if (action === "menu") {
    const trigger = event.target.closest(".object-more");
    if (row.classList.contains("actions-open")) closeObjectActionMenus({ restoreFocus: true });
    else openObjectActionMenu(row, trigger);
    return;
  }
  if (action === "focus") {
    closeObjectActionMenus();
    return focusObjectOnChart(item);
  }
  if (["visibility", "lock", "delete"].includes(action)) checkpoint();
  if (action === "visibility") item.hidden = !item.hidden;
  else if (action === "lock") item.locked = !item.locked;
  else if (action === "delete") {
    if (state.drawings.includes(item)) {
      state.drawings = state.drawings.filter((drawing) => drawing !== item);
      state.treeSelectedIds = state.treeSelectedIds.filter((selectedId) => selectedId !== item.id);
    } else item.hidden = true;
  } else {
    selectTreeObject(id, event.shiftKey);
    return;
  }
  saveDrawings();
  if (state.indicator.objects.includes(item)) saveIndicatorObjectOverrides();
  updateToolbar();
  renderObjectTree();
  drawAll();
}, true);
$("#objectList").addEventListener("keydown", (event) => {
  const row = event.target.closest(".object-row.actions-open");
  if (!row || event.key !== "Escape") return;
  event.preventDefault();
  event.stopPropagation();
  closeObjectActionMenus({ restoreFocus: true });
});
$("#objectList").addEventListener("focusout", (event) => {
  const row = event.target.closest(".object-row.actions-open");
  if (!row) return;
  queueMicrotask(() => {
    if (!row.contains(document.activeElement)) closeObjectActionMenus();
  });
});
document.addEventListener("pointerdown", (event) => {
  if (!event.target.closest("#objectList .object-context")) closeObjectActionMenus();
}, true);
$("#objectList").addEventListener("dragstart", (event) => {
  const row = event.target.closest("[data-object]");
  if (!row) return;
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("text/plain", row.dataset.object);
  row.classList.add("is-dragging");
});
$("#objectList").addEventListener("dragend", (event) => event.target.closest("[data-object]")?.classList.remove("is-dragging"));
$("#objectList").addEventListener("dragover", (event) => {
  if (event.target.closest("[data-folder-drop]")) event.preventDefault();
});
$("#objectList").addEventListener("drop", (event) => {
  const folder = event.target.closest("[data-folder-drop]");
  const id = event.dataTransfer.getData("text/plain");
  const drawing = state.drawings.find((item) => item.id === id);
  if (!folder || !drawing) return;
  event.preventDefault();
  const folderId = folder.dataset.folderDrop === "manual-unfiled" ? undefined : folder.dataset.folderDrop;
  if (drawing.folderId === folderId) return;
  checkpoint();
  drawing.folderId = folderId;
  saveDrawings();
  renderObjectTree();
});
$("#lockAllObjects").onclick = () => {
  const targets = selectedTreeObjects();
  if (!targets.length) return;
  checkpoint();
  const lock = targets.some((item) => !item.locked);
  targets.forEach((item) => { item.locked = lock; });
  saveDrawings();
  saveIndicatorObjectOverrides();
  updateToolbar();
  renderObjectTree();
  drawAll();
};
$("#deleteAllObjects").addEventListener("click", (event) => {
  event.preventDefault();
  event.stopImmediatePropagation();
  const targets = selectedTreeObjects();
  if (!targets.length) return;
  const manualIds = new Set(targets.filter((item) => state.drawings.includes(item)).map((item) => item.id));
  checkpoint();
  if (manualIds.size) {
    state.drawings = state.drawings.filter((item) => !manualIds.has(item.id));
  }
  targets.filter((item) => !state.drawings.includes(item) && state.indicator.objectMap.has(item.id)).forEach((item) => { item.hidden = true; });
  state.treeSelectedIds = [];
  state.selectedIds = [];
  state.selected = null;
  state.indicator.selectedObjectId = null;
  saveDrawings();
  saveIndicatorObjectOverrides();
  updateToolbar();
  renderObjectTree();
  drawAll();
}, true);
function indicatorSettings() {
  const selectedDirection = $("[data-direction].active")?.dataset.direction || null;
  return {
    direction: selectedDirection,
    timeframe: $("#indicatorTf").value,
    bullFill: $("#bullFill").value,
    bullBorder: $("#bullBorder").value,
    bullOpacity: +$("#bullOpacity").value,
    bullWidth: +$("#bullWidth").value,
    bullLineStyle: $("#bullLineStyle").value,
    bearFill: $("#bearFill").value,
    bearBorder: $("#bearBorder").value,
    bearOpacity: +$("#bearOpacity").value,
    bearWidth: +$("#bearWidth").value,
    bearLineStyle: $("#bearLineStyle").value,
    blueColor: $("#blueColor").value,
    blueOpacity: +$("#blueOpacity").value,
    blueWidth: +$("#blueWidth").value,
    blueLineStyle: $("#blueLineStyle").value,
    aColor: $("#aColor").value,
    aSize: +$("#aSize").value,
    aGap: +$("#aGap").value,
    sBullColor: $("#sBullColor").value,
    sBearColor: $("#sBearColor").value,
    sSize: +$("#sSize").value,
    sGap: +$("#sGap").value,
    eBlueColor: $("#eBlueColor").value,
    eRedColor: $("#eRedColor").value,
    eSize: +$("#eSize").value,
    eGap: +$("#eGap").value,
    stopAllFill: $("#stopAllFill").value,
    stopAllBorder: $("#stopAllBorder").value,
    stopAllOpacity: +$("#stopAllOpacity").value,
    stopAllWidth: +$("#stopAllWidth").value,
    stopAllSize: +$("#stopAllSize").value,
    stopAllRadius: +$("#stopAllRadius").value,
    stopAllGap: +$("#stopAllGap").value,
    orderFill: $("#orderFill").value,
    orderOpacity: +$("#orderOpacity").value,
    orderColor: $("#orderColor").value,
    orderWidth: +$("#orderWidth").value,
    orderLineStyle: $("#orderLineStyle").value,
    orderStopColor: $("#orderStopColor").value,
    orderStopWidth: +$("#orderStopWidth").value,
    orderStopLineStyle: $("#orderStopLineStyle").value,
    orderStopCap: Math.min(200, Math.max(1, +$("#orderStopCap").value || 200)),
    eStopColor: $("#eStopColor").value,
    eStopWidth: +$("#eStopWidth").value,
    eStopLineStyle: $("#eStopLineStyle").value,
    ...Object.fromEntries(Object.entries(indicatorDisplayDefaults).map(([id, fallback]) => {
      const control = $("#" + id);
      return [id, typeof fallback === "boolean" ? control.checked
        : typeof fallback === "number" ? Number(control.value) : control.value];
    })),
    numberEnabled: false,
    numberMode: "off",
  };
}
function indicatorStatus(text, type = "idle") {
  const root = $("#indicatorStatus");
  root.className = type;
  root.querySelector("span").textContent = text;
}
function calculationKey(settings, from, to, timeframe, chartTimeframe) {
  return JSON.stringify({
    id: state.file?.id,
    chartId: state.file?.chartId || null,
    direction: settings.direction,
    timeframe,
    chartTimeframe,
    from,
    to,
  });
}
function applyVisualSettings(settings = indicatorSettings()) {
  state.indicator.settings = settings;
  if (state.indicator.results) {
    if (typeof saveChartIndicatorContext === "function") saveChartIndicatorContext();
    drawAll();
  }
}
function setCalculationProgress(percent, stage) {
  $("#calculationPercent").textContent = `${percent}%`;
  $("#calculationBar").style.width = `${percent}%`;
  $(".calculation-track").setAttribute("aria-valuenow", String(percent));
  $("#calculationStage").textContent = stage;
}
const calculationStageDescriptions = Object.freeze({
  "Validate request": "Checks the calculation request, range, direction, and required settings.",
  "Read source file": "Reads the selected raw candle file from local storage.",
  "Parse source JSON": "Converts the raw JSON text into candle records.",
  "Filter raw range": "Keeps only raw records inside the requested time range.",
  "Load Reaction engine": "Loads the maintained Reaction calculation module.",
  "Load Blue Line engine": "Loads the maintained Blue Line calculation module.",
  "Load A engine": "Loads the maintained A calculation module.",
  "Load S engine": "Loads the maintained S calculation module.",
  "Load E engine": "Loads the maintained E calculation module.",
  "Load Lifecycle engine": "Loads the maintained StopAll and order lifecycle module.",
  "Build live market chronology": "Prepares the RAW chronology used by the Live worker.",
  "Order_B reset legs": "Checks whether finalized Order_B reset legs require a new lifecycle pass.",
  "Normalize raw candles": "Converts OHLC values to exact Decimal values and builds time buckets.",
  "Build lower candle views": "Creates chronological lower-timeframe candle objects for rule evaluation.",
  "Build timeframe candle views": "Creates the selected-timeframe candle objects for chart calculations.",
  "Select candle range": "Finds the inclusive candle indexes used for the requested range.",
  "Reaction": "Detects reaction and reset events for the specified direction.",
  "Reaction geometry": "Builds full-history reaction geometry required by downstream E logic.",
  "Blue Line": "Derives Blue Line structures from detected reactions and resets.",
  "A": "Derives A structures from the applicable Blue Line structures.",
  "S": "Derives S structures and their eligible order evidence.",
  "E": "Builds E structures and reconciles their lifecycle evidence.",
  "StopAll": "Detects StopAll events and reconciles their reset boundaries with E.",
  "Apply visibility filters": "Applies deterministic ownership and reset visibility rules to output objects.",
  "Serialize Reaction": "Converts reaction and reset objects to the stable response schema.",
  "Serialize output": "Converts all calculated objects to the stable response schema.",
  "Evaluate T/F": "Applies final verdicts and repair evidence to one direction.",
  "Evaluate positions": "Calculates Foundation, StopAll, and primary Buy/Sell positions for one direction.",
  "Evaluate liquidity": "Calculates Foundation F liquidity and its chart visibility for one direction.",
  "PH/PL": "Calculates accepted directional primary structures.",
  "Verify RAW input": "Checks the selected RAW file and its identity.",
  "Verify calculation inputs": "Confirms that the RAW file and calculation source have not changed.",
  "Save calculation result": "Validates and saves the finalized result.",
  "Encode response JSON": "Encodes the completed calculation payload for transport to the browser.",
  "Calculation pipeline": "Marks completion of the deterministic Python calculation pipeline.",
  "Start Python calculation": "Starts the isolated Python calculation process.",
  "Response ready": "The local server has prepared the calculation response.",
  "Cached result": "Returns an unchanged calculation payload from the validated cache.",
  "HTTP request and server": "Sends the calculation request and waits for the local server response.",
  "Server cache read": "Reads a validated result from memory or the local cache file.",
  "Response parsing": "Reads and parses the returned calculation response in the browser.",
  "Prepare chart objects": "Builds browser drawing objects from the returned calculation payload.",
  "Canvas render": "Draws the chart and indicator objects on the canvas.",
});
function calculationStageDescription(label) {
  const normalized = String(label || "").replace(/^(Python|Browser)\s•\s/, "");
  const match = Object.keys(calculationStageDescriptions)
    .sort((a, b) => b.length - a.length)
    .find((stage) => normalized === stage || normalized.startsWith(`${stage} •`) || normalized.startsWith(`${stage} -`));
  return calculationStageDescriptions[match] || "Reports a calculation, transport, cache, or rendering event.";
}
function calculationStageTitle(label) {
  return ` title="${escapeHtml(calculationStageDescription(label))}"`;
}
let calculationProgressCloseTimer;
function startCalculationProgress(requestId, direction) {
  clearTimeout(calculationProgressCloseTimer);
  $("#indicatorLoading").classList.remove("hidden");
  $(".calculation-scroll-region").scrollTop = 0;
  const list = $("#calculationSteps");
  const cancel = $("#cancelIndicatorCalculation");
  cancel.disabled = false;
  cancel.title = "Cancel calculation";
  $(".calculation-scroll-region").focus({ preventScroll: true });
  list.replaceChildren();
  const stageAggregates = new Map(), rows = new Map(), startedStages = new Map();
  const started = performance.now(), events = [];
  const source = new EventSource(`/api/reactions/progress?requestId=${encodeURIComponent(requestId)}`);
  let finishStream;
  const streamFinished = new Promise(resolve => { finishStream = resolve; });
  let stopped = false, lastLabel = "Connecting to local Python pipeline";

  function addRow(label) {
    list.insertAdjacentHTML("beforeend", `<li data-stage="${escapeHtml(label)}"><i aria-hidden="true">${rows.size + 1}</i><span class="calculation-stage-copy"${calculationStageTitle(label)}><b>${escapeHtml(label)}</b><small></small></span><span class="calculation-stage-result"><span>Pending</span><time></time></span></li>`);
    rows.set(label, list.lastElementChild);
  }
  for (const stage of plannedCalculationStages(direction)) {
    const { label } = stage;
    stageAggregates.set(label, { ...stage, runs: 0, totalDurationMs: 0, status: "pending", active: false });
    addRow(label);
  }

  function paintStage(key) {
    const stage = stageAggregates.get(key);
    const row = rows.get(key);
    row.className = { started: "active", completed: "done", finished: "done", failed: "failed",
      skipped: "skipped", unreported: "unreported" }[stage.status] || "pending";
    row.classList.toggle("bottleneck", stage.totalDurationMs >= 60_000);
    row.querySelector("small").textContent = stage.runs > 1 ? `${stage.runs}×` : "";
    row.querySelector(".calculation-stage-result > span").textContent = {
      started: "Running", completed: "Done", finished: "Done", failed: "Failed",
      skipped: "Not needed", unreported: "Not reported",
    }[stage.status] || "Pending";
    row.querySelector("time").textContent = stage.active
      ? formatDuration(stage.totalDurationMs + performance.now() - startedStages.get(key))
      : stage.timedRuns ? formatDuration(stage.totalDurationMs) : "";
  }
  function settle(scope, observed) {
    for (const [key, stage] of stageAggregates) {
      if ((scope && stage.scope !== scope) || !["pending", "started"].includes(stage.status)) continue;
      stage.active = false;
      stage.status = observed && stage.optional && !startedStages.has(key) ? "skipped" : "unreported";
      startedStages.delete(key);
      paintStage(key);
    }
  }
  const update = (complete = false) => {
    const active = [...startedStages.keys()].at(-1);
    const { percent, completed, total, skipped, unreported } = calculationStageProgress(stageAggregates.values(), complete);
    setCalculationProgress(percent, complete ? "Calculation complete" : active || lastLabel);
    const notes = [skipped && `${skipped} not needed`, unreported && `${unreported} not reported`].filter(Boolean);
    $("#calculationStageCount").textContent = `${rows.size} stages`;
    const progressSummary = complete && unreported ? `${completed} stages confirmed` : `${completed} of ${total} stages completed`;
    $("#calculationRemaining").textContent = [progressSummary, ...notes].join(" · ");
    $("#calculationElapsed").textContent = `${complete ? "Completed in" : "Elapsed"} ${formatDuration(performance.now() - started)}`;
  };
  const recordEvent = (event, scope = "chart") => {
    if (stopped || !["started", "completed", "finished", "failed"].includes(event.status)) return;

    const key = calculationStageKey(event.label);
    const durationMs = typeof event.durationMs === "number" && Number.isFinite(event.durationMs) ? event.durationMs : null;
    events.push({ status: event.status, label: event.label || key, durationMs,
      at: Date.now(), elapsedMs: performance.now() - started, scope });
    const { created } = updateStageAggregate(stageAggregates, key, key, { ...event, durationMs });
    if (created) addRow(key);
    if (event.status === "started") {
      startedStages.delete(key);
      startedStages.set(key, performance.now());
    } else {
      startedStages.delete(key);
    }
    paintStage(key);
    if (key === "Save calculation result" || key === "Response ready") lockCancellation();
    if (key === "Start Python calculation") {
      settle("input-range", true);
      if (event.status === "completed") settle("engine", true);
    }
    if (event.status === "finished" && key === "Response ready") {
      settle("engine", true);
      finishStream();
      // HTTP can still be receiving the body while SSE reports that the result is ready.
      if (!startedStages.has("HTTP request and server")) settle("server", true);
    }
    lastLabel = event.status === "failed" ? "Calculation failed" : key;
    update();
  };
  source.onmessage = ({ data }) => {
    try { recordEvent(JSON.parse(data), "server"); } catch { /* Ignore malformed progress events. */ }
  };
  source.onerror = () => {
    if (!stopped) {
      source.close();
      finishStream();
      pushIndicatorActivity("WARNING", "Progress stream disconnected; the calculation request is still being verified.");
    }
  };
  function lockCancellation() {
    cancel.disabled = true;
    cancel.title = "The result is being finalized";
  }
  update();
  const timer = setInterval(() => {
    $("#calculationElapsed").textContent = `Elapsed ${formatDuration(performance.now() - started)}`;
    for (const key of startedStages.keys()) paintStage(key);
  }, 250);
  return { events, recordEvent, lockCancellation, complete() {
    lockCancellation();
    settle("server", stageAggregates.get("Response ready").runs > 0);
    settle(null, false);
    update(true);
  }, async waitForServer() {
    let deadline;
    try {
      await Promise.race([streamFinished, new Promise(resolve => { deadline = setTimeout(resolve, 400); })]);
    } finally { clearTimeout(deadline); }
  }, close() {
    stopped = true;
    clearInterval(timer);
    source.close();
    finishStream();
  } };
}
function stopCalculationProgress(progressState, success = true) {
  progressState.close();
  if (success) {
    progressState.complete();
    calculationProgressCloseTimer = setTimeout(() => $("#indicatorLoading").classList.add("hidden"), 550);
  } else $("#indicatorLoading").classList.add("hidden");
}
function cancelIndicatorCalculation() {
  if (!indicatorCalculationOwner || $("#cancelIndicatorCalculation").disabled) return;
  invalidateIndicatorCalculation();
  indicatorStatus("Calculation cancelled");
  pushIndicatorActivity("INFO", "Calculation cancelled");
  const indicatorOpen = !$("#indicatorModal").classList.contains("hidden");
  (indicatorOpen ? $("#applyIndicator") : $("#applyIndicatorRangeBtn")).focus();
}
$("#cancelIndicatorCalculation").onclick = cancelIndicatorCalculation;
$("#indicatorLoading").onkeydown = event => {
  if (event.key !== "Escape") return;
  event.preventDefault();
  event.stopPropagation();
  cancelIndicatorCalculation();
};
function eventDetails(direction, group, type) {
  const events = group[type];
  return (events || [])
    .map((event, index) => {
      if (type === "liquidity") {
        const time = value => value == null ? null : formatTehran(value, false);
        const visibleFrom = liquidityLineVisibleFrom(event);
        const details = [
          event.collectedTime == null ? "Active" : `Collected ${time(event.collectedTime)}`,
          visibleFrom == null ? "Awaiting line eligibility" : `Line confirmed ${time(visibleFrom)}`,
          event.repeatGroupSourceTime != null && `Repeated group ${time(event.repeatGroupSourceTime)}`,
          event.directSweepTime != null && `Direct sweep ${time(event.directSweepTime)}`,
          visibleFrom != null && event.lineEndTime != null && `Line end ${time(event.lineEndTime)}`,
        ];
        return `<li><b>${time(event.sourceTime)} • ${escapeHtml(event.price)}</b><span>${details.filter(Boolean).join(" • ")}</span></li>`;
      }
      if (["orderAudit", "primaryHighs", "primaryLows", "matchingBehaviorLegs", "trendTransitions"].includes(type)) {
        const source = event.sourceTime ?? event.firstTime;
        const decision = event.decisionEventTime ?? event.decisionTime ?? event.breakTime ?? event.eventTime;
        const details = [event.number, event.price ?? event.level ?? event.stopLevel, event.trueFalse,
          event.direction ?? event.orderDirection, event.status, decision != null && formatTehran(decision, false)];
        return `<li><b>${source == null ? "—" : formatTehran(source, false)}</b><span>${escapeHtml(details.filter(value => value != null && value !== false).join(" • "))}</span></li>`;
      }
      if (type === "blueLines") {
        const detail = event.kind === "reset"
          ? `Reset after reaction ${event.reactionNumber} • broken ${event.brokenLevel} • one-fifth line ${event.linePrice}`
          : `Reaction ${event.reactionNumber} • strikes ${event.previousStrikeCount} → ${event.strikeCount} • Fib 0.618 ${event.fibonacciLevel} • one-third line ${event.linePrice}`;
        return `<li><b>${index + 1}. ${formatTehran(event.sourceTime, false)}</b><span>${detail}</span></li>`;
      }
      if (type === "aZones")
        return `<li><b>${index + 1}. A ${formatTehran(event.sourceTime, false)} • ${event.price}</b><span>Blue ${event.blue1Ordinal} → ${event.blue2Ordinal} • trigger ${formatTehran(event.triggerEventTime, false)} • reaction ${event.reactionNumber} at ${formatTehran(event.reactionFirstTime, false)}</span></li>`;
      if (type === "sZones") {
        const detail = event.formationType === "type3"
          ? `Type 3 • A ${event.aOrdinal} stopped ${formatTehran(event.aStopEventTime, false)} • reset reaction ${event.resetReactionNumber} at ${formatTehran(event.resetTime, false)} • decision ${formatTehran(event.decisionEventTime, false)}`
          : `${event.formationType || "simple"} • A ${event.aOrdinal} stopped ${formatTehran(event.aStopEventTime, false)} • ${event.orderDirection} order reaction ${event.orderReactionNumber} • stop ${event.orderStopLevel} • decision ${formatTehran(event.decisionEventTime, false)}`;
        return `<li><b>${index + 1}. S ${formatTehran(event.sourceTime, false)} • ${event.price}</b><span>${detail}</span></li>`;
      }
      if (type === "eZones")
        return `<li><b>${index + 1}. E${event.number} ${formatTehran(event.sourceTime, false)} • ${event.price}</b><span>${event.parentType} stopped ${formatTehran(event.parentStopEventTime, false)} • ${event.orderDirection} order reaction ${event.orderReactionNumber} • cause ${(event.orderCauses || ["legacy-unknown"]).join(" + ")} • stop ${event.orderStopLevel}</span></li>`;
      if (type === "stopAlls")
        return `<li><b>${index + 1}. ${stopAllReportLabel(event, group)} ${formatTehran(event.sourceTime, false)} • ${event.price}</b><span>${event.stoppedBehaviorType} group ${event.stoppedBehaviorKey} × ${event.stoppedBehaviorCount} • gate ${formatTehran(event.gateEventTime, false)} • ${event.orderDirection} order reaction ${event.orderReactionNumber} • stop ${event.orderStopLevel}</span></li>`;
      if (type === "resets")
        return `<li><b>${index + 1}. ${formatTehran(event.time, false)}</b><span>Index ${event.index} • broken ${event.brokenLevel}${event.secondTime ? ` • exact ${event.secondTime}` : ""}</span></li>`;
      return `<li><b>${index + 1}. ${direction === "bullish" ? "FirstRed" : "FirstGreen"} ${formatTehran(event.firstTime, false)}</b><span>${direction === "bullish" ? "Breakout" : "Breakdown"} ${formatTehran(event.breakTime, false)} • Top ${event.boxTop} • Bottom ${event.boxBottom} • ${event.mode === "A" ? "Leg-Start" : "Normal Search"}</span></li>`;
    })
    .join("");
}
function setIndicatorVisibility(enabled, { persist = true, redraw = true } = {}) {
  state.indicator.enabled = Boolean(enabled && state.indicator.results);
  if (!state.indicator.enabled) releaseActiveLiveIndicator();
  if (persist) saveChartIndicatorContext();
  $("#indicatorBtn").classList.toggle("active", state.indicator.enabled);
  const footer = $("#indicatorStatusFooter");
  if (footer) {
    footer.dataset.state = state.indicator.enabled ? "active" : "inactive";
    footer.title = state.indicator.enabled ? "Indicator is active" : "Indicator is inactive";
    footer.setAttribute("aria-label", footer.title);
  }
  if (!state.indicator.enabled) {
    state.indicator.hitBoxes = [];
    state.indicator.selectedObjectId = null;
    updateToolbar();
  }
  // This switch changes presentation only. Keep the calculation payload,
  // request identity, and manual drawings intact for an immediate restore.
  try {
    const saved = persist && localStorage.getItem("market-canvas:reaction-indicator");
    if (saved) {
      localStorage.setItem("market-canvas:reaction-indicator",
        JSON.stringify({ ...JSON.parse(saved), enabled: Boolean(enabled) }));
    }
  } catch { /* A storage failure must not block render-only visibility. */ }
  if (redraw) drawAll();
}
function setFooterCacheStatus(cache) {
  const source = String(cache || "").toLowerCase();
  const footer = $("#cacheStatusFooter");
  if (!footer) return;
  const fromCache = source === "file" || source === "memory" || source === "hit";
  const cold = source === "miss" || source === "cold" || source === "bypass";
  const failed = source === "error";
  footer.dataset.state = failed ? "error" : fromCache ? "cache" : cold ? "cold" : "idle";
  const status = failed ? "Project cache error" : fromCache ? "Indicator result loaded from cache"
    : cold ? "Indicator result calculated without a cache hit" : "Calculation source is not available";
  footer.title = `Project cache · ${status}`;
  footer.setAttribute("aria-label", footer.title);
  cacheManager.updateActive();
}
function formatDuration(durationMs) {
  const milliseconds = Math.max(0, Number(durationMs) || 0);
  if (milliseconds < 1000) return `${milliseconds.toFixed(2)}ms`;
  const seconds = milliseconds / 1000;
  if (seconds < 60) return `${seconds.toFixed(3)}s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}m ${(seconds % 60).toFixed(3).padStart(6, "0")}s`;
}
function calculationTraceAggregates(events) {
  const aggregates = new Map();
  for (const event of events || []) {
    const key = calculationStageKey(event.label);
    updateStageAggregate(aggregates, key, key, event);
  }
  return [...aggregates.values()];
}
function indicatorLogTime(timestamp) {
  const date = new Date(timestamp);
  const base = tehranIndicatorLogTime.format(date);
  return `${base}.${String(date.getMilliseconds()).padStart(3, "0")}`;
}
function activityPositionRows(group) {
  const rows = group.positions?.length ? group.positions
    : (group.calculationSegments || []).flatMap(segment => segment.positions || []);
  return [...new Map(rows.filter(row => row?.id).map(row => [row.id, row])).values()]
    .sort((a, b) => Number(a.entryTime) - Number(b.entryTime));
}
function activityPositions(rows) {
  return rows.map(row => {
    const time = value => Number.isFinite(Number(value)) && value != null ? formatTehran(Number(value), false) : "—";
    const values = [
      `Entry ${row.entryPrice ?? "—"}`, `Stop ${row.stopPrice ?? "—"}`, `Target ${row.targetPrice ?? "—"}`,
      `Anchor ${time(row.anchorSourceTime)}`,
      row.stopEventTime == null ? "No strict stop recorded"
        : `${row.preEntryStop ? "Stop before confirmation close" : "Strict stop"} ${time(row.stopEventTime)}`,
    ];
    return `<li><b>${escapeHtml(row.type || "Position")} • ${escapeHtml(time(row.entryTime))}</b><span>${escapeHtml(values.join(" • "))}</span></li>`;
  }).join("");
}
function renderIndicatorActivity() {
  const root = $("#indicatorInfo");
  if (!root) return;
  const last = state.indicator.lastCalculation;
  const logs = state.indicator.activity
    .slice()
    .reverse()
    .map((entry) => `<li data-level="${escapeHtml(entry.level.toLowerCase())}"><time>${indicatorLogTime(entry.time)}</time><b>${escapeHtml(entry.level)}</b><span>${escapeHtml(entry.message)}${entry.durationMs != null ? ` • ${formatDuration(entry.durationMs)}` : ""}</span></li>`)
    .join("");
  const duration = last?.durationMs == null ? "—" : formatDuration(last.durationMs);
  root.innerHTML = `<section class="info-last-calculation"><span>Last calculation</span><strong title="Original Engine calculation time">${duration}</strong><small>${escapeHtml(last?.status || "No completed calculation")}</small></section><section class="indicator-activity"><h4>Activity, warnings & errors</h4><ol>${logs || '<li class="activity-empty"><span>Calculation events, warnings, and errors will appear here.</span></li>'}</ol></section>${state.indicator.infoDetails || ""}`;
  if ($("#infoBadge")) $("#infoBadge").textContent = String(state.indicator.activity.length);
}
function pushIndicatorActivity(level, message, details = {}) {
  const entry = {
    time: Date.now(),
    level: level.toUpperCase(),
    message,
    durationMs: details.durationMs,
  };
  state.indicator.activity.push(entry);
  indicatorCalculationOwner?.activity?.push(entry);
  if ($("#infoBadge")) $("#infoBadge").textContent = String(state.indicator.activity.length);
  if (!state.indicator.infoDetailsDirty
      && $("#indicatorModal:not(.hidden)") && $('[data-indicator-tab="info"].active'))
    renderIndicatorActivity();
}
function renderIndicatorInfo() {
  state.indicator.infoDetailsDirty = false;
  const payload = state.indicator.results;
  if (!payload) {
    state.indicator.infoDetails = "";
    renderIndicatorActivity();
    return;
  }
  let reactionTotal = 0,
    resetTotal = 0,
    blueLineTotal = 0,
    aTotal = 0,
    sTotal = 0,
    eTotal = 0,
    stopAllTotal = 0,
    phTotal = 0,
    plTotal = 0,
    mblTotal = 0,
    positionTotal = 0,
    liquidityTotal = 0;
  const groups = Object.entries(payload.directions)
    .map(([direction, group]) => {
      reactionTotal += group.reactions.length;
      const resetCount = group.resets?.length || 0;
      resetTotal += resetCount;
      blueLineTotal += (group.blueLines || []).length;
      aTotal += (group.aZones || []).length;
      sTotal += (group.sZones || []).length;
      eTotal += (group.eZones || []).length;
      stopAllTotal += (group.stopAlls || []).length;
      const primary = primaryDetectionSummary(group);
      phTotal += primary.highs;
      plTotal += primary.lows;
      mblTotal += primary.legs;
      const positions = activityPositionRows(group);
      positionTotal += positions.length;
      liquidityTotal += group.liquidity?.length || 0;
      const additional = [
        ["liquidity", "Liquidity"], ["orderAudit", "Order Audit"], ["primaryHighs", "PH"],
        ["primaryLows", "PL"], ["matchingBehaviorLegs", "MBL"], ["trendTransitions", "Trend changes"],
      ].map(([key, label]) => `<details><summary>${label} <b>${group[key]?.length || 0}</b></summary><ol>${eventDetails(direction, group, key)}</ol></details>`).join("");
      return `<section class="info-direction ${direction}"><header><strong>${direction === "bullish" ? "Bullish" : "Bearish"}</strong><span>${group.reactions.length} reactions • ${(group.blueLines || []).length} Blue Lines • ${(group.aZones || []).length} A • ${(group.sZones || []).length} S • ${(group.eZones || []).length} E • ${(group.stopAlls || []).length} StopAll • ${primary.highs} PH • ${primary.lows} PL • ${primary.legs} MBL • ${positions.length} positions</span></header><p class="info-primary-status" data-primary-status="${escapeHtml(direction)}">${escapeHtml(primary.statusLabel)}</p><details class="info-positions"><summary>Positions <b>${positions.length}</b></summary><ol>${activityPositions(positions) || "<li>No positions in this direction.</li>"}</ol></details><details><summary>Reactions <b>${group.reactions.length}</b></summary><ol>${eventDetails(direction, group, "reactions")}</ol></details><details><summary>Blue Lines <b>${(group.blueLines || []).length}</b></summary><ol>${eventDetails(direction, group, "blueLines")}</ol></details><details><summary>A <b>${(group.aZones || []).length}</b></summary><ol>${eventDetails(direction, group, "aZones")}</ol></details><details><summary>S <b>${(group.sZones || []).length}</b></summary><ol>${eventDetails(direction, group, "sZones")}</ol></details><details><summary>E <b>${(group.eZones || []).length}</b></summary><ol>${eventDetails(direction, group, "eZones")}</ol></details><details><summary>StopAll <b>${(group.stopAlls || []).length}</b></summary><ol>${eventDetails(direction, group, "stopAlls")}</ol></details><details><summary>Resets <b>${resetCount}</b></summary><ol>${eventDetails(direction, group, "resets")}</ol></details>${additional}</section>`;
    })
    .join("");
  if (!$("#infoBadge") || !$("#indicatorInfo")) {
    log.indicator.debug("INFO_PANEL_DISABLED", { reactionTotal });
    return;
  }
  const calculationTiming = state.indicator.lastCalculation?.timing || {};
  const backendPhases = Object.entries(payload.timings?.phasesMs || {});
  const frontendPhases = [
    ["HTTP request and server", calculationTiming.requestAndComputeMs],
    ["Server cache read", calculationTiming.cacheReadMs],
    ["Response parsing", calculationTiming.responseParseMs],
    ["Prepare chart objects", calculationTiming.objectPreparationMs],
    ["Canvas render", calculationTiming.canvasRenderMs],
  ].filter(([, duration]) => duration != null && Number.isFinite(Number(duration)));
  const timingRows = [
    ...backendPhases.map(([label, duration]) => ["Python • " + label, duration]),
    ...frontendPhases.map(([label, duration]) => ["Browser • " + label, duration]),
  ].map(([label, duration]) => `<div><span${calculationStageTitle(label)}>${escapeHtml(label)}</span><strong class="${Number(duration) >= 60_000 ? "bottleneck" : ""}">${formatDuration(duration)}</strong></div>`).join("") || '<p class="info-empty">Timing data will appear after the next calculation.</p>';
  const recordedTrace = calculationTiming.progressEvents || [];
  const progressTrace = recordedTrace.length ? recordedTrace : backendPhases.map(([label, durationMs]) =>
    ({ label, status: "completed", durationMs }));
  const stageTotals = calculationTraceAggregates(progressTrace);
  const stageRows = stageTotals
    .map((stage, index) => `<li data-status="${escapeHtml(stage.status)}"><i>${index + 1}</i><span${calculationStageTitle(stage.label)}>${escapeHtml(stage.label)}</span>${stage.runs > 1 ? `<small title="${stage.runs} executions; time is the total.">${stage.runs}×</small>` : ""}<b class="${stage.totalDurationMs >= 60_000 ? "bottleneck" : ""}">${stage.timedRuns ? formatDuration(stage.totalDurationMs) : stage.runs ? "Completed" : stage.status === "failed" ? "Failed" : "Pending"}</b></li>`)
    .join("") || '<li class="timeline-empty"><span>No execution stages were recorded.</span></li>';
  const progressRows = progressTrace
    .map((event) => `<li data-status="${escapeHtml(event.status)}"><time>${event.elapsedMs == null ? "—" : formatDuration(event.elapsedMs)}</time><span${calculationStageTitle(event.label)}>${escapeHtml(event.label)}</span><b>${event.durationMs != null ? formatDuration(event.durationMs) : escapeHtml(event.status)}</b></li>`)
    .join("") || '<li><span>No popup trace was captured for this calculation.</span></li>';
  const cacheSource = state.indicator.lastCalculation?.cache;
  const timingSource = { bypass: "Fresh calculation", file: "File cache", memory: "Memory cache", hit: "Cache" }[cacheSource]
    || "Unknown";
  const engineDuration = state.indicator.lastCalculation?.durationMs;
  const executionDuration = engineDuration == null ? "—" : formatDuration(engineDuration);
  state.indicator.infoDetails = `<details class="info-analysis-details" open><summary>Calculation details <b>${reactionTotal} reactions</b></summary><div class="info-metrics"><div><span>Reactions</span><strong>${reactionTotal}</strong></div><div><span>Blue Lines</span><strong>${blueLineTotal}</strong></div><div><span>A</span><strong>${aTotal}</strong></div><div><span>S</span><strong>${sTotal}</strong></div><div><span>E</span><strong>${eTotal}</strong></div><div><span>StopAll</span><strong>${stopAllTotal}</strong></div><div><span>PH</span><strong>${phTotal}</strong></div><div><span>PL</span><strong>${plTotal}</strong></div><div><span>MBL</span><strong>${mblTotal}</strong></div><div><span>Positions</span><strong>${positionTotal}</strong></div><div><span>Liquidity</span><strong>${liquidityTotal}</strong></div><div><span>Resets</span><strong>${resetTotal}</strong></div><div><span>Timeframe</span><strong>${payload.timeframe || "—"}s</strong></div></div><section class="info-timing info-stage-summary"><header><span>Original Engine timing</span><strong>${executionDuration}</strong></header><p>Result source: ${escapeHtml(timingSource)}</p><ol>${stageRows}</ol></section><section class="info-timing info-engine-timing"><header><span>Engine timing details</span><strong>${backendPhases.length} measurements</strong></header><div class="info-timing-grid">${timingRows}</div></section><section class="info-timing info-progress-trace"><header><span>Complete execution log</span><strong>${progressTrace.length} events</strong></header><ol>${progressRows}</ol></section><div class="info-meta"><span>Engines</span><b>Reaction ${payload.version || "9.2.1"} • Blue Line ${payload.blueLineVersion || "3.0.0"} • A ${payload.aVersion || "2.0.0"} • S ${payload.sVersion || "4.0.0"} • E ${payload.eVersion || "—"} • StopAll ${payload.stopAllVersion || "—"} • PH/PL ${payload.primaryVersion || "—"}</b><span>Range</span><b>${formatTehran(payload.actualFrom, false)} → ${formatTehran(payload.actualTo, false)}</b></div>${groups}</details>`;
  renderIndicatorActivity();
}
const pickerState = { target: null, trigger: null, year: 0, month: 0, day: 1, applyAfterSave: false };
const monthNames = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
function displayPickerValue(value) {
  return value ? value.replace("T", "  ") : "Select date & time";
}
function setDateTimeValue(target, value) {
  const field = $(target),
    display = $(`${target}Display`);
  if (!field) {
    log.chart.error("DATE_FIELD_NOT_FOUND", new Error("Date input is missing"), { target, value });
    return false;
  }
  if ((target === "#indicatorFrom" || target === "#indicatorTo") && field.value !== (value || ""))
    invalidateIndicatorCalculation();
  field.value = value || "";
  if (display) display.textContent = displayPickerValue(value);
  else log.chart.debug("DATE_DISPLAY_NOT_PRESENT", { target });
  if (target === "#indicatorFrom" || target === "#indicatorTo") {
    const parsed = parseTehranInput(field.value);
    if (Number.isFinite(parsed) && state.indicatorRange) {
      state.indicatorRange[target === "#indicatorFrom" ? "from" : "to"] = parsed;
    }
  }
  return true;
}
function pickerValueParts(value) {
  const match = value?.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/,
  );
  if (!match) return null;
  return match.slice(1).map(Number);
}
function renderPickerCalendar() {
  $("#pickerMonth").textContent =
    `${pickerState.month + 1}.${monthNames[pickerState.month]} ${pickerState.year}`;
  $("#pickerDateValue").textContent = `${String(pickerState.day).padStart(2, "0")} ${monthNames[pickerState.month]} ${pickerState.year}`;
  const firstWeekday = new Date(
      Date.UTC(pickerState.year, pickerState.month, 1),
    ).getUTCDay();
  const mondayFirstWeekday = (firstWeekday + 6) % 7,
    daysInMonth = new Date(
      Date.UTC(pickerState.year, pickerState.month + 1, 0),
    ).getUTCDate(),
    previousDays = new Date(
      Date.UTC(pickerState.year, pickerState.month, 0),
    ).getUTCDate();
  const cells = [];
  for (let slot = 0; slot < 42; slot++) {
    const relative = slot - mondayFirstWeekday + 1;
    let day = relative,
      offset = 0;
    if (relative < 1) {
      day = previousDays + relative;
      offset = -1;
    } else if (relative > daysInMonth) {
      day = relative - daysInMonth;
      offset = 1;
    }
    const selected = offset === 0 && day === pickerState.day;
    cells.push(
      `<button type="button" data-picker-day="${day}" data-month-offset="${offset}" class="${offset ? "outside" : ""} ${selected ? "selected" : ""}">${day}</button>`,
    );
  }
  $("#pickerDays").innerHTML = cells.join("");
}
function openDateTimePicker(target, applyAfterSave = false, title) {
  pickerState.target = target;
  pickerState.trigger = $(
    target === "#gotoInput" ? "#gotoPickerButton" : `${target}Button`,
  );
  pickerState.applyAfterSave = applyAfterSave;
  const targetField = $(target);
  if (!targetField) {
    log.chart.error("DATE_PICKER_TARGET_NOT_FOUND", new Error("Picker target is missing"), { target });
    return;
  }
  const fallback = inputFromTehran(state.raw.at(-1)?.time || Date.now() / 1000),
    parts = pickerValueParts(targetField.value || fallback) || pickerValueParts(fallback);
  if (!parts) {
    log.chart.error("DATE_PICKER_VALUE_INVALID", new Error("Unable to parse picker value"), { target, value: targetField.value, fallback });
    return;
  }
  [pickerState.year, pickerState.month, pickerState.day] = [
    parts[0],
    parts[1] - 1,
    parts[2],
  ];
  $("#pickerHour").value = String(parts[3]).padStart(2, "0");
  $("#pickerMinute").value = String(parts[4]).padStart(2, "0");
  $("#pickerSecond").value = String(parts[5]).padStart(2, "0");
  $("#pickerTitle").textContent = title || (
    target === "#indicatorFrom" || target === "#candleRangeFrom"
      ? "Select start date & time"
      : target === "#gotoInput"
        ? "Go to date & time"
        : "Select end date & time");
  $("#pickerSave").textContent = applyAfterSave ? "Go to" : "Apply";
  renderPickerCalendar();
  const picker = $("#dateTimePicker");
  const modal = targetField.closest("dialog[open]");
  if (modal) modal.append(picker);
  picker.classList.remove("hidden");
  if (modal) $("#pickerClose").focus();
  requestAnimationFrame(positionDateTimePicker);
}
function positionDateTimePicker() {
  const picker = $("#dateTimePicker");
  picker.style.left = "";
  picker.style.top = "";
}
function closeDateTimePicker(target) {
  if (typeof target === "string" && target !== pickerState.target) return;
  const picker = $("#dateTimePicker");
  picker.classList.add("hidden");
  const modal = picker.parentElement.closest("dialog");
  if (modal) {
    document.body.append(picker);
    if (modal.open) pickerState.trigger?.focus();
  }
  pickerState.target = null;
  pickerState.trigger = null;
}
function movePickerMonth(delta) {
  pickerState.month += delta;
  if (pickerState.month < 0) {
    pickerState.month = 11;
    pickerState.year--;
  } else if (pickerState.month > 11) {
    pickerState.month = 0;
    pickerState.year++;
  }
  pickerState.day = Math.min(
    pickerState.day,
    new Date(Date.UTC(pickerState.year, pickerState.month + 1, 0)).getUTCDate(),
  );
  renderPickerCalendar();
}
function openIndicator() {
  if (!chartWorkspaceActive()) return;
  setPanelPinned($("#objectTree"), false);
  $("#objectTree").classList.add("hidden");
  $("#indicatorModal").classList.add("side-panel");
  log.indicator.info("SETTINGS_OPENED", {
    symbol: state.file?.symbol,
    chartTimeframeSeconds: state.tf,
    hasResults: Boolean(state.indicator.results),
  });
  if (openIndicator.restoredFor !== state.file?.id) {
    try {
      const saved = readPersistedIndicatorState();
      const shared = workspacePreferences.get("indicator-default", saved?.form);
      if (shared) {
        applyIndicatorForm(shared);
        if (saved?.from) setDateTimeValue("#indicatorFrom", saved.from);
        if (saved?.to) setDateTimeValue("#indicatorTo", saved.to);
        $("#indicatorEnabled").checked = workspacePreferences.get("indicator-enabled", saved?.enabled === true);
      } else if (saved?.settings) {
        const savedDirection = ["bullish", "bearish"].includes(
          saved.settings.direction,
        )
          ? saved.settings.direction
          : null;
        for (const [id, value] of Object.entries({ ...indicatorDisplayDefaults, ...migrateIndicatorVisibility(saved.settings) })) {
          const element = $("#" + indicatorControlId(id));
          if (!element) continue;
          let normalizedValue = id === "orderColor" && value === "#f59e0b"
            ? "#8a8f98"
            : value;
          if (
            saved.settings.stopAllSize == null &&
            (id === "sSize" || id === "eSize")
          )
            normalizedValue = 12;
          if (element.type === "checkbox") element.checked = Boolean(normalizedValue);
          else element.value = normalizedValue;
        }
        $$("[data-direction]").forEach((button) =>
          button.classList.toggle(
            "active",
            button.dataset.direction === savedDirection,
          ),
        );
        $$("[data-direction]").forEach((button) =>
          button.setAttribute(
            "aria-pressed",
            String(button.dataset.direction === savedDirection),
          ),
        );
        if (savedDirection)
          $(".trend-segment")?.setAttribute("data-trend", savedDirection);
        else $(".trend-segment")?.removeAttribute("data-trend");
        if (saved.from) setDateTimeValue("#indicatorFrom", saved.from);
        if (saved.to) setDateTimeValue("#indicatorTo", saved.to);
        $("#indicatorEnabled").checked = false;
      }
    } catch {
      localStorage.removeItem(indicatorStateKey());
    }
    openIndicator.restoredFor = state.file?.id;
      refreshAppearancePreviews();
  }
  if (state.raw.length) {
    if (!$("#indicatorFrom").value)
      setDateTimeValue("#indicatorFrom", inputFromTehran(state.raw[0].time));
    if (!$("#indicatorTo").value)
      setDateTimeValue("#indicatorTo", inputFromTehran(state.raw.at(-1).time));
  }
  if ($('[data-indicator-tab="info"].active')) {
    if (state.indicator.infoDetailsDirty) renderIndicatorInfo();
    else renderIndicatorActivity();
  }
  $("#indicatorModal").classList.remove("hidden");
  requestAnimationFrame(() => {
    resize();
    syncIndicatorRangeHandles();
  });
}
async function calculateIndicator({ retryStaleSource = true } = {}) {
  if (state.indicator.loading || restoringCalculationHistory || indicatorCacheClearing || !state.file || symbolLoadController) return;
  if (realtimeUpdateOwner) {
    const revision = symbolLoadRevision;
    const chartId = state.file.chartId;
    const update = realtimeUpdateOwner;
    update.interrupt();
    const refreshRequired = await update.finished;
    if (revision !== symbolLoadRevision) return;
    if (refreshRequired) {
      await refreshSymbolInventory({ background: true }).catch(error => {
        log.chart.warn("SYMBOL_INVENTORY_REFRESH_FAILED", { message: error.message });
      });
    }
    if (state.file?.chartId !== chartId) return;
  }
  if (state.indicator.loading || indicatorCacheClearing || !state.file || symbolLoadController) return;
  indicatorRestoreController?.abort();
  const calculationStarted = performance.now();
  const direction = $("[data-direction].active")?.dataset.direction;
  const enabled = $("#indicatorEnabled").checked;
  const applyProblem = indicatorApplyProblem({ enabled, direction });
  if (applyProblem) {
    indicatorStatus(applyProblem, "error");
    indicatorToast(applyProblem, "error");
    if (!enabled) $("#indicatorEnabled")?.focus();
    else $("[data-direction]")?.focus();
    log.indicator.warn(!enabled ? "APPLY_WHILE_DISABLED" : "DIRECTION_REQUIRED");
    return;
  }
  const requestedFrom = parseTehranInput($("#indicatorFrom").value),
    requestedTo = parseTehranInput($("#indicatorTo").value),
    requestedRangeValid = Number.isFinite(requestedFrom) && Number.isFinite(requestedTo) && requestedFrom <= requestedTo;
  if (!requestedRangeValid) {
    indicatorStatus("Choose a valid Tehran time range", "error");
    indicatorToast("Invalid indicator time range", "error");
    log.indicator.warn("INVALID_RANGE", { from: requestedFrom, to: requestedTo });
    return;
  }
  if (requestedFrom < state.raw[0].time || requestedTo > state.raw.at(-1).time) {
    indicatorStatus("Range is outside available candles", "error");
    indicatorToast("Indicator range is outside available data", "error");
    log.indicator.warn("RANGE_OUTSIDE_SOURCE", {
      from: requestedFrom,
      to: requestedTo,
      sourceFrom: state.raw[0].time,
      sourceTo: state.raw.at(-1).time,
    });
    return;
  }
  const snappedRange = normalizeIndicatorRange(requestedFrom, requestedTo, state.data),
    from = snappedRange?.from ?? requestedFrom,
    to = snappedRange?.to ?? requestedTo;
  if (snappedRange) {
    state.indicatorRange.from = snappedRange.from;
    state.indicatorRange.to = snappedRange.to;
    state.indicatorRange.fromIndex = snappedRange.fromIndex;
    state.indicatorRange.toIndex = snappedRange.toIndex;
    commitIndicatorRangeInputs();
  }
  const settings = Object.freeze(indicatorSettings()),
    timeframe = settings.timeframe === "follow" ? state.tf : +settings.timeframe,
    nextKey = calculationKey(settings, from, to, timeframe, state.tf),
    nextContext = Object.freeze({
      fileId: state.file.id,
      chartId: state.file.chartId || null,
      symbol: state.file.symbol,
      chartTimeframe: state.tf,
      analysisTimeframe: timeframe,
      from,
      to,
      direction: settings.direction,
    });
  const calculationSource = Object.freeze(clone(state.file));
  const captureCurrentInputs = () => captureCalculationInputs({
    file: state.file, chartTimeframe: state.tf, raw: state.raw, data: state.data,
    settings: indicatorSettings(), from: $("#indicatorFrom").value, to: $("#indicatorTo").value,
    enabled: $("#indicatorEnabled").checked, results: state.indicator.results,
    resultContext: state.indicator.resultContext,
  });
  let capturedInputs = captureCurrentInputs();
  const owner = { requestAbort: new AbortController(), progress: null, activity: [] };
  indicatorCalculationOwner = owner;
  const operationIsCurrent = () => indicatorCalculationOwner === owner
    && calculationInputsMatch(capturedInputs, captureCurrentInputs());
  state.indicator.loading = true;
  $("#applyIndicator").disabled = true;
  let progressTimer = null;
  let succeeded = false;
  let synchronizeRaw = false;
  try {
  indicatorStatus("Calculation progress is open", "loading");
  const progressRequestId = createUniqueId();
  progressTimer = owner.progress = startCalculationProgress(progressRequestId, settings.direction);
  pushIndicatorActivity("INFO", "Calculation started");
  pushIndicatorActivity("DATA", `Validated ${formatTehran(from, false)} → ${formatTehran(to, false)}`);
  log.indicator.info("CALCULATION_STARTED", {
    symbol: state.file.symbol,
    timeframe,
    direction: settings.direction,
    from,
    to,
    visibility: {
      reaction: settings.reactionVisible,
      blueLine: settings.blueLineEnabled,
      a: settings.aVisible,
      s: settings.sVisible,
      e: settings.eVisible,
      stopAll: settings.stopAllVisible,
      eStops: settings.eStopVisible,
      orders: settings.orderVisible,
      orderStops: settings.orderStopVisible,
    },
  });
  try {
    const requestStarted = performance.now();
    progressTimer.recordEvent({ status: "started", label: "HTTP request and server" });
    const r = await fetch("/api/reactions", {
        method: "POST",
        cache: "no-store",
        signal: owner.requestAbort.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...buildIndicatorCalculationRequest({
          file: calculationSource,
          analysisTimeframe: timeframe,
          chartTimeframe: nextContext.chartTimeframe,
          from,
          to,
          direction: settings.direction,
          requestId: progressRequestId,
        }), manualApply: true, liveSession: true, tabId: liveIndicatorTabId,
          rawSha256: calculationSource.metadata?.dataSha256 }),
      }),
      responseReceived = performance.now();
    if (!operationIsCurrent()) return;
    if (r.ok) progressTimer.lockCancellation();
    progressTimer.recordEvent({
      status: "completed",
      label: "HTTP request and server",
      durationMs: responseReceived - requestStarted,
    });
    pushIndicatorActivity("STEP", "Python pipeline response received");
    progressTimer.recordEvent({ status: "started", label: "Response parsing" });
    const payload = await r.json(),
      responseParsed = performance.now();
    if (!operationIsCurrent()) return;
    progressTimer.recordEvent({
      status: "completed",
      label: "Response parsing",
      durationMs: responseParsed - responseReceived,
    });
    if (!r.ok) throw Object.assign(new Error(payload.error || "Calculation failed"), { code: payload.code });
    if (r.headers.has("X-QG-Server-Ms")) await progressTimer.waitForServer();
    if (!operationIsCurrent()) return;
    const previousCalculation = state.indicator.resultContext;
    const nextCacheId = r.headers.get("X-QG-Cache-Id");
    if (nextCacheId && previousCalculation?.cacheId && previousCalculation.cacheId !== nextCacheId
      && previousCalculation.chartId === nextContext.chartId) {
      checkpoint({ chartId: previousCalculation.chartId, cacheId: previousCalculation.cacheId });
    }
    state.indicator.enabled = $("#indicatorEnabled").checked;
    state.indicator.settings = settings;
    state.indicator.results = removeInvalidIndicatorCalculations(payload);
    const liveProof = JSON.parse(r.headers.get("X-QG-Live-Proof") || "null");
    const rawTo = state.raw.at(-1)?.time;
    replaceIndicatorResultContext({
      ...nextContext, source: calculationSource, calculationKey: nextKey,
      calculationId: r.headers.get("X-QG-Calculation-Id"),
      cacheId: nextCacheId,
      sourceFingerprint: r.headers.get("X-QG-Source-Fingerprint"),
      liveSessionId: r.headers.get("X-QG-Live-Session"),
      liveProof, liveContactAt: performance.now(),
      liveRawTo: resultCoversRawTail(liveProof, nextContext.chartTimeframe, rawTo, calculationSource) ? rawTo : null,
    });
    if (!state.indicator.enabled) releaseActiveLiveIndicator();
    capturedInputs = captureCurrentInputs();
    state.indicator.calculationKey = nextKey;
    progressTimer.recordEvent({ status: "started", label: "Prepare chart objects" });
    const objectPreparationStarted = performance.now();
    rebuildIndicatorObjects();
    if (typeof saveChartIndicatorContext === "function") saveChartIndicatorContext();
    const objectPreparationCompleted = performance.now();
    progressTimer.recordEvent({
      status: "completed",
      label: "Prepare chart objects",
      durationMs: objectPreparationCompleted - objectPreparationStarted,
    });
    pushIndicatorActivity("STEP", "Chart layers prepared");
    const total = Object.values(payload.directions).reduce(
      (sum, x) => sum + x.reactions.length,
      0,
    ), elapsedSeconds = (performance.now() - calculationStarted) / 1000;
    indicatorStatus("", "success");
    $("#indicatorBtn").classList.toggle("active", state.indicator.enabled);
    $("#indicatorStatusFooter").dataset.state = state.indicator.enabled ? "active" : "inactive";
    localStorage.setItem(
      "market-canvas:reaction-indicator",
      JSON.stringify({
        settings,
        from: $("#indicatorFrom").value,
        to: $("#indicatorTo").value,
        enabled: state.indicator.enabled,
      }),
    );
    progressTimer.recordEvent({ status: "started", label: "Canvas render" });
    const renderStarted = performance.now();
    drawAll();
    const renderCompleted = performance.now();
    progressTimer.recordEvent({
      status: "completed",
      label: "Canvas render",
      durationMs: renderCompleted - renderStarted,
    });
    succeeded = true;
    const counts = Object.fromEntries(
      Object.entries(payload.directions).map(([direction, group]) => [
        direction,
        {
          reactions: group.reactions?.length || 0,
          blueLines: group.blueLines?.length || 0,
          a: group.aZones?.length || 0,
          s: group.sZones?.length || 0,
          e: group.eZones?.length || 0,
        },
      ]),
    );
    const serverCache = r.headers.get("X-QG-Cache") || "unknown";
    const completedTiming = {
      durationMs: Math.round((performance.now() - calculationStarted) * 100) / 100,
      serverCache,
      timing: {
        requestAndComputeMs: Math.round((responseReceived - requestStarted) * 100) / 100,
        detectorMs: Number(r.headers.get("X-QG-Detector-Ms") || 0),
        serverMs: Number(r.headers.get("X-QG-Server-Ms") || 0),
        cacheReadMs: ["file", "memory", "hit"].includes(serverCache) && r.headers.has("X-QG-Cache-Read-Ms")
          ? Number(r.headers.get("X-QG-Cache-Read-Ms")) : null,
        responseParseMs: Math.round((responseParsed - responseReceived) * 100) / 100,
        objectPreparationMs: Math.round((objectPreparationCompleted - objectPreparationStarted) * 100) / 100,
        canvasRenderMs: Math.round((renderCompleted - renderStarted) * 100) / 100,
        progressEvents: progressTimer.events,
      },
      timeframe,
      counts,
    };
    state.indicator.lastCalculation = {
      durationMs: engineCalculationDuration(payload),
      status: "Completed successfully",
      cache: completedTiming.serverCache,
      timeframe,
      direction: settings.direction,
      timing: completedTiming.timing,
    };
    state.indicator.infoDetailsDirty = true;
    const positionCount = Object.values(payload.directions).reduce((n, group) => n + activityPositionRows(group).length, 0);
    const liquidityCount = Object.values(payload.directions).reduce((n, group) => n + (group.liquidity?.length || 0), 0);
    pushIndicatorActivity("SUCCESS", `Indicator calculation completed • ${positionCount} positions • ${liquidityCount} liquidity levels`, {
      durationMs: state.indicator.lastCalculation.durationMs,
    });
    saveCalculationChartTrace(state.indicator.resultContext.calculationId, {
      durationMs: completedTiming.durationMs,
      events: progressTimer.events.filter(event => event.scope === "chart"),
      activity: owner.activity,
    });
    window.__QG_PERF__ = {
      ...(window.__QG_PERF__ || {}),
      indicator: completedTiming,
    };
    setFooterCacheStatus(completedTiming.serverCache);
    $("#indicatorStatusFooter").title = state.indicator.enabled ? "Indicator is active" : "Indicator is inactive";
    $("#indicatorStatusFooter").setAttribute("aria-label", $("#indicatorStatusFooter").title);
    log.indicator.info("CALCULATION_COMPLETED", completedTiming);
    publishReportRevision(state.indicator.resultContext.calculationId);
  } catch (error) {
    if (!operationIsCurrent()) return;
    synchronizeRaw = retryStaleSource && error.code === "RAW_APPLY_STALE";
    if (!synchronizeRaw) {
      const failedDurationMs = Math.round((performance.now() - calculationStarted) * 100) / 100;
      pushIndicatorActivity("ERROR", error.message || "Indicator calculation failed", {
        durationMs: failedDurationMs,
      });
      indicatorStatus(error.message, "error");
      indicatorToast(error.message, "error");
      log.indicator.error("CALCULATION_FAILED", error, {
        durationMs: failedDurationMs,
        symbol: state.file?.symbol,
        direction, timeframe, from, to, stages: progressTimer?.events,
      });
      $("#indicatorStatusFooter").dataset.state = "error";
      $("#indicatorStatusFooter").title = "Indicator calculation error";
      $("#indicatorStatusFooter").setAttribute("aria-label", "Indicator calculation error. Open indicator settings.");
      setFooterCacheStatus("error");
    }
  }
  } finally {
    if (indicatorCalculationOwner === owner) {
      if (progressTimer) stopCalculationProgress(progressTimer, succeeded);
      if (succeeded && $("#indicatorModal:not(.hidden)") && $('[data-indicator-tab="info"].active'))
        renderIndicatorInfo();
      indicatorCalculationOwner = null;
      state.indicator.loading = false;
      $("#applyIndicator").disabled = false;
      if (!synchronizeRaw) realtimeChart?.requestCandleUpdate();
    } else progressTimer?.close();
  }
  if (synchronizeRaw) {
    indicatorStatus("Synchronizing the RAW before Apply…", "loading");
    await refreshSymbolInventory({ background: true }).catch(error => {
      log.chart.warn("SYMBOL_INVENTORY_REFRESH_FAILED", { message: error.message });
    });
    const current = captureCurrentInputs();
    if (state.file?.chartId !== nextContext.chartId ||
        ["chartTimeframe", "settingsIdentity", "from", "to", "enabled"].some(key => current[key] !== capturedInputs[key])) return false;
    return calculateIndicator({ retryStaleSource: false });
  }
  return succeeded;
}
$("#indicatorBtn").onclick = openIndicator;
$("#indicatorStatusFooter").onclick = openIndicator;

// ---- Update Data Button ----
let chartUpdateRunning = false;
let realtimeHistoryRevision = 0;
let realtimeIndicatorRunning = false;
let realtimeIndicatorInput = null;
let queuedRealtimeIndicator = null;
let recentVerification = null;
let realtimeIndicatorConnectionFailure = null;
const LIVE_INDICATOR_RECONNECT_DELAYS_MS = [500, 1500];
const LIVE_INDICATOR_READINESS_DELAYS_MS = [3000, 5000, 8000, 12000, 15000, 15000, 15000];
const LIVE_INDICATOR_RECONNECT_WINDOW_MS = 75_000;

function replaceIndicatorResultContext(next, { retainCheckpoint = false } = {}) {
  const previous = state.indicator.resultContext;
  state.indicator.resultContext = next;
  if (!previous?.liveSessionId || previous.liveSessionId === next?.liveSessionId ||
      !previous.chartId || !previous.cacheId) return;
  // The token owns process memory only. Saved results and recovery proof stay available.
  void fetch("/api/reactions/release", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId: previous.liveSessionId, chartId: previous.chartId,
      cacheId: previous.cacheId, tabId: liveIndicatorTabId, retainCheckpoint }),
    keepalive: true,
  }).catch(() => {}); // The server expires abandoned tokens if this tab cannot notify it.
}

function releaseActiveLiveIndicator() {
  const context = state.indicator.resultContext;
  if (context?.liveSessionId) replaceIndicatorResultContext({ ...context, liveSessionId: null }, { retainCheckpoint: true });
}

function resultCoversRawTail(proof, chartTimeframe, rawTo, file) {
  return Boolean(proof?.rawSha256 && proof.rawSha256 === file.metadata?.dataSha256 &&
    proof.to === Math.floor(rawTo / chartTimeframe) * chartTimeframe);
}

function invalidateRealtimeIndicatorHistory() {
  realtimeHistoryRevision += 1;
  const context = state.indicator.resultContext;
  if (!context || context.chartId !== state.file?.chartId) return;
  replaceIndicatorResultContext({ ...context, needsCandleRepair: true, liveSessionId: null });
  if (state.indicator.selectedObjectId) {
    state.indicator.selectedObjectId = null;
    updateToolbar();
  }
}

async function waitForRealtimeCandles(isCurrent, committedLatest = null) {
  while (isCurrent() && realtimeUpdateOwner && realtimeUpdateOwner !== committedLatest) {
    if (await realtimeUpdateOwner.finished) return false;
  }
  return isCurrent();
}

async function drainRealtimeIndicatorQueue() {
  realtimeIndicatorRunning = true;
  try {
    while (queuedRealtimeIndicator) {
      const { run, resolve, reject } = queuedRealtimeIndicator;
      queuedRealtimeIndicator = null;
      try { resolve(await run()); }
      catch (error) { reject(error); }
    }
  } finally {
    realtimeIndicatorRunning = false;
  }
}

async function waitForLiveIndicatorService(isCurrent, signal, deadline) {
  for (const delay of LIVE_INDICATOR_READINESS_DELAYS_MS) {
    const remaining = deadline - performance.now();
    if (remaining <= 0 || !isCurrent()) return false;
    await waitForRealtimeRetry(Math.min(remaining, delay), signal);
    if (!isCurrent()) return false;
    try {
      const response = await fetch("/api/reactions/source", {
        cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(2000)]),
      });
      if (response.ok) return true;
    } catch (error) {
      if (!isCurrent()) return false;
      if (!["TypeError", "TimeoutError"].includes(error?.name)) throw error;
    }
  }
  return false;
}

function setLiveIndicatorEnd(to) {
  const next = inputFromTehran(to);
  if ($("#indicatorTo").value === next) return;
  setDateTimeValue("#indicatorTo", next);
  saveChartIndicatorContext();
  scheduleDraw();
}

function syncLiveIndicatorEnd(context, to, activationToInput) {
  const toInput = $("#indicatorTo").value;
  const followsResult = parseTehranInput($("#indicatorFrom").value) === context.from
    && parseTehranInput(toInput) === context.to;
  if (state.indicatorRange.dragging || (!followsResult && toInput !== activationToInput)) return;
  setLiveIndicatorEnd(to);
}

async function continueRealtimeIndicator(context, file, signal, operationIsCurrent, repairOnly, reportProgress, indicatorActivation) {
  const rawTo = state.raw.at(-1).time;
  const activationToInput = indicatorActivation ? $("#indicatorTo").value : undefined;
  const isCurrent = () => !signal.aborted && operationIsCurrent() && state.indicator.resultContext === context;
  const keepAlive = !repairOnly && !context.needsCandleRepair && !context.needsSourceRefresh
    && Boolean(context.liveSessionId) && context.liveRawTo === rawTo
    && context.source?.metadata?.dataSha256 === file.metadata?.dataSha256;
  const restoredAtTail = !context.liveSessionId && !context.needsCandleRepair && !context.needsSourceRefresh
    && resultCoversRawTail(context.liveProof, context.chartTimeframe, rawTo, file);
  if (!isCurrent()) return false;
  if (restoredAtTail || (keepAlive && performance.now() - context.liveContactAt < 10 * 60_000)) {
    if (indicatorActivation) syncLiveIndicatorEnd(context, context.to, activationToInput);
    return false;
  }
  let reconnectDeadline = null;
  for (let attempt = 0; isCurrent(); attempt += 1) {
    const progress = !keepAlive && reportProgress && startLiveIndicatorProgress({
      operationId: createUniqueId(), signal, report: reportProgress,
    });
    let outcome = "idle";
    let connectionError;
    try {
      const applied = await fetchAndApplyRealtimeIndicator({ context, file, signal, isCurrent, keepAlive, repairOnly, rawTo,
        requestId: progress?.operationId, activationToInput });
      if (applied) outcome = "applied";
      return applied;
    } catch (error) {
      if (!isCurrent()) return false;
      if (error.code !== "LIVE_INDICATOR_CONNECTION_LOST" || attempt > LIVE_INDICATOR_RECONNECT_DELAYS_MS.length) {
        outcome = "deferred";
        throw error;
      }
      connectionError = error;
      reconnectDeadline ??= performance.now() + LIVE_INDICATOR_RECONNECT_WINDOW_MS;
    } finally {
      progress?.finish(outcome);
    }
    if (attempt < LIVE_INDICATOR_RECONNECT_DELAYS_MS.length) {
      await waitForRealtimeRetry(LIVE_INDICATOR_RECONNECT_DELAYS_MS[attempt], signal);
    } else if (!(await waitForLiveIndicatorService(isCurrent, signal, reconnectDeadline))) {
      if (!isCurrent()) return false;
      throw connectionError;
    }
  }
  return false;
}

async function fetchAndApplyRealtimeIndicator({ context, file, signal, isCurrent, keepAlive, repairOnly, rawTo, requestId, activationToInput }) {
  const rebuild = repairOnly || context.needsCandleRepair;
  const proof = context.liveProof || { chartId: file.chartId, tabId: liveIndicatorTabId, to: context.to,
    request: { from: context.from, to: context.to, direction: context.direction,
      timeframe: context.analysisTimeframe, chartTimeframe: context.chartTimeframe, blueLines: true, bridgeOutput: true } };
  const request = rebuild ? {
    ...proof.request, id: file.id, chartId: file.chartId, tabId: liveIndicatorTabId,
    to: repairOnly ? context.to : Math.floor(rawTo / context.chartTimeframe) * context.chartTimeframe,
    liveSession: true, rebuildCached: proof.cached === true, cacheId: context.cacheId,
  } : { id: file.id, chartId: file.chartId, tabId: liveIndicatorTabId, sessionId: context.liveSessionId, proof,
    ...(keepAlive ? { keepAlive: true } : {}) };
  const endpoint = rebuild ? "/api/reactions" : "/api/reactions/continue";
  const options = {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-QG-Realtime-Sync": "1" },
    body: JSON.stringify({ ...request, requestId, rawSha256: file.metadata?.dataSha256 }),
    signal,
  };
  let response, payload;
  try {
    response = await fetch(endpoint, options);
    if (!isCurrent()) return false;
    if (response.status !== 204 || rebuild) payload = await response.json();
  } catch (error) {
    if (error?.name !== "TypeError" || signal.aborted) throw error;
    throw Object.assign(new Error("Connection to the local indicator service was interrupted.", { cause: error }), {
      code: "LIVE_INDICATOR_CONNECTION_LOST", endpoint, requestId,
    });
  }
  if (!isCurrent()) return false;
  realtimeIndicatorConnectionFailure = null;
  if (response.status === 204 && !rebuild) {
    if (!(await waitForRealtimeCandles(isCurrent)) || !isCurrent()) return false;
    state.indicator.resultContext = { ...context, liveRawTo: rawTo, liveContactAt: performance.now() };
    if (activationToInput !== undefined) syncLiveIndicatorEnd(context, context.to, activationToInput);
    return false;
  }
  if (!(await waitForRealtimeCandles(isCurrent)) || !isCurrent()) return false;
  if (!response.ok || response.headers?.get("X-QG-Realtime-Sync") === "1") {
    if (payload.code === "CALCULATION_CACHE_CLEARED") clearDisplayedCalculationCache();
    const problem = payload.error || "Could not continue the indicator.";
    throw Object.assign(new Error(problem), { code: payload.code });
  }
  const sourceFingerprint = response.headers.get("X-QG-Source-Fingerprint");
  const liveProof = JSON.parse(response.headers.get("X-QG-Live-Proof") || "null");
  const range = liveProof && { ...liveProof.request, to: liveProof.to };
  if (!sourceFingerprint || liveProof?.chartId !== file.chartId || liveProof.tabId !== liveIndicatorTabId
    || !payload.directions || !range || payload.timeframe !== range.timeframe
    || !["bullish", "bearish"].includes(range.direction) || !Number.isSafeInteger(range.from)
    || !Number.isSafeInteger(range.to) || range.from > range.to || range.to > rawTo
    || !Number.isSafeInteger(range.chartTimeframe) || range.chartTimeframe < 1)
    throw new Error("The indicator returned an invalid continuation.");

  const { from, to, direction, timeframe: analysisTimeframe, chartTimeframe } = range;
  const nextKey = calculationKey(range, from, to, analysisTimeframe, chartTimeframe);
  state.indicator.results = removeInvalidIndicatorCalculations(payload);
  replaceIndicatorResultContext({
    fileId: file.id, chartId: file.chartId, symbol: file.symbol, source: Object.freeze(clone(file)),
    from, to, direction, analysisTimeframe, chartTimeframe,
    calculationKey: nextKey, calculationId: response.headers.get("X-QG-Calculation-Id"),
    cacheId: response.headers.get("X-QG-Cache-Id") || context.cacheId,
    liveSessionId: response.headers.get("X-QG-Live-Session") || (rebuild ? null : context.liveSessionId),
    liveProof,
    sourceFingerprint, liveRawTo: repairOnly ? null : rawTo, liveContactAt: performance.now(),
  });
  if (!state.indicator.enabled) releaseActiveLiveIndicator();
  state.indicator.calculationKey = nextKey;
  state.indicator.lastCalculation = {
    status: "Live calculation completed", cache: "bypass", timeframe: analysisTimeframe, direction,
    durationMs: engineCalculationDuration(payload),
  };
  state.indicator.infoDetailsDirty = true;
  const liquidityCount = Object.values(payload.directions).reduce((count, group) => count + (group.liquidity?.length || 0), 0);
  const elapsedMs = response.headers.get("X-QG-Live-Elapsed-Ms");
  pushIndicatorActivity("SUCCESS", `Live calculation completed • ${liquidityCount} liquidity levels`, {
    durationMs: elapsedMs === null ? state.indicator.lastCalculation.durationMs : Number(elapsedMs),
  });
  setFooterCacheStatus("bypass");
  syncLiveIndicatorEnd(context, to, activationToInput);
  rebuildIndicatorObjects({ preserveOverrides: true });
  state.indicator.infoDetailsDirty = true;
  if ($("#indicatorModal:not(.hidden)") && $('[data-indicator-tab="info"].active'))
    renderIndicatorInfo();
  scheduleDraw();
  publishReportRevision(state.indicator.resultContext.calculationId);
  return true;
}

function moveRealtimeIndicatorPreferences(oldId, newId) {
  if (oldId === newId) return;
  if (openIndicator.restoredFor === oldId) openIndicator.restoredFor = newId;
  try {
    for (const suffix of ["indicator-runtime:v1", "indicator-overrides:v1"]) {
      const previous = `market-canvas:${oldId}:${suffix}`;
      const next = `market-canvas:${newId}:${suffix}`;
      const value = localStorage.getItem(previous);
      if (value == null) continue;
      if (localStorage.getItem(next) == null) localStorage.setItem(next, value);
      if (localStorage.getItem(next) === value) localStorage.removeItem(previous);
    }
    localStorage.setItem("qg:last-symbol", newId);
    persistWorkspaceRefresh();
  } catch (error) {
    log.chart.warn("REALTIME_CHART_PREFERENCES_FAILED", { message: error.message });
  }
}

function applyRealtimeCandles(file, candles, corrections = [], gapCandles = []) {
  const scale = chart.timeScale();
  const range = scale.getVisibleRange();
  const previousLength = state.data.length;
  const followsLatest = state.chartRender?.end === previousLength && scale.scrollPosition() >= -1;
  const previousFile = state.file;
  const projection = state.chartRender;
  const logical = gapCandles.length && projection ? scale.getVisibleLogicalRange() : null;
  const anchorIndex = logical ? Math.max(0, Math.min(previousLength - 1,
    Math.round(projection.start + (logical.from + logical.to) / 2 * projection.stride))) : null;
  const anchorTime = anchorIndex === null ? null : state.data[anchorIndex]?.time;
  const byTime = new Map(corrections.map(row => [row.time, row]));
  if (byTime.size) state.raw = state.raw.map(row => byTime.get(row.time) || row);
  if (gapCandles.length) state.raw = mergeChronologicalCandles(state.raw, gapCandles);
  if (candles.length) state.raw = state.raw.concat(candles);
  const native = state.tf === sourceTimeframeSeconds(previousFile);
  const repairs = corrections.length || gapCandles.length;
  const display = native ? { data: state.raw, changed: candles }
    : repairs ? { data: aggregate(state.raw, state.tf) } : appendCandleBuckets(state.data, candles, state.tf);
  state.data = display.data;
  // An append can also extend the previous candle in an aggregated timeframe.
  priceAlerts.setDisplayCandles(state.data, repairs ? 0 : Math.max(0, previousLength - (native ? 0 : 1)));
  state.file = { ...previousFile, ...file };
  realtimePublicationRevision += 1;
  state.inventory = state.inventory.map(item => item.chartId === file.chartId ? state.file : item);
  if (!repairs && state.chartRender?.fullData && state.data.length <= CHART_LOD_STABLE_DATA_LIMIT && display.changed.length <= 64) {
    for (const candle of display.changed) series.update(candle);
    state.chartViewRevision += 1;
    state.chartRender = { ...state.chartRender, end: state.data.length, displayCount: state.data.length,
      display: state.data, revision: state.chartViewRevision };
  } else {
    const addedBuckets = state.data.length - previousLength;
    renderChartViewport(range, {
      force: true, preserveRange: true,
      followAppended: followsLatest && !gapCandles.length ? addedBuckets : 0,
      viewportShift: followsLatest ? addedBuckets : anchorTime == null ? 0 : lowerBoundTime(state.data, anchorTime) - anchorIndex,
    });
  }
  $("#candleCount").textContent = `${state.data.length.toLocaleString("en-US")} candles`;
  $("#chartTo").textContent = formatSystemDateTime(state.data.at(-1).time * 1000);
  setOHLC(state.data.at(-1));
  syncLastPriceLabel();
  moveRealtimeIndicatorPreferences(previousFile.id, file.id);
  renderChartIdentity();
  renderSymbolList();
  candleExportController?.syncRawInventory(state.inventory);
  scheduleDraw();
  priceAlerts.update(state.file, state.raw, sourceTimeframeSeconds());
}

async function runRealtimeChartUpdate({ chartId, signal, indicatorCalculation, indicatorSignal, indicatorOnly, indicatorActivation, verifyAll, manualVerification,
  catchUp, catchUpThrough, verificationBoundary, verificationWindow = {},
  finalVerificationAttempt, pollDeadline, reportProgress, reportVerification, reportIndicatorProgress, refreshIndicatorSource = false }) {
  const parallelVerification = verifyAll && !(catchUp && catchUpThrough !== undefined);
  const canWaitForRawCheck = indicatorActivation && realtimeUpdateOwner;
  if ((chartUpdateRunning && !parallelVerification && !canWaitForRawCheck) || indicatorCalculationOwner) {
    if (verifyAll) return { status: "Verify All is waiting for the current chart operation.", pausedForApply: true };
    return "Chart is busy. Retrying at the next interval.";
  }
  const file = state.file;
  const lastCandleTime = state.raw.at(-1)?.time;
  if (!file || file.chartId !== chartId || !lastCandleTime || symbolLoadController)
    throw new Error("Load a RAW candle file first.");
  const loadRevision = symbolLoadRevision;
  const viewTimeframe = state.tf;
  function appliedIndicator() {
    const { enabled, results, resultContext } = state.indicator;
    return resultContext?.chartId === chartId && ((enabled && results) || resultContext.needsCandleRepair) ? resultContext : null;
  }
  const autoContinue = () => indicatorCalculation && !indicatorSignal?.aborted;
  const needsRepair = context => refreshIndicatorSource || context?.needsSourceRefresh || context?.needsCandleRepair;
  const chartIsCurrent = () => !signal.aborted && loadRevision === symbolLoadRevision && !symbolLoadController && !indicatorCacheClearing
    && state.file?.chartId === chartId && state.tf === viewTimeframe && !indicatorCalculationOwner
    && (!chartUpdateRunning || Boolean(realtimeUpdateOwner));

  function updateIndicator(candleStatus, verification, committedLatest) {
    const indicatorContext = appliedIndicator();
    if (!chartIsCurrent() || (!autoContinue() && !needsRepair(indicatorContext)))
      return verification ? { status: candleStatus, verification } : candleStatus;
    if (!indicatorContext) return { status: candleStatus, verification,
      indicatorError: indicatorRestoreController ? "" : "Run an indicator calculation with Apply before enabling automatic continuation." };

    async function run() {
      if (!(await waitForRealtimeCandles(chartIsCurrent, committedLatest)) || !chartIsCurrent()) return;
      const context = appliedIndicator();
      const repairing = needsRepair(context);
      if (!context || (!autoContinue() && !repairing)
          || (!repairing && recentVerification?.chartId === chartId && recentVerification.deferred)
          || (context.needsSourceRefresh && state.indicatorRange.dragging)) return;
      const publishedFile = state.file;
      const historyRevision = realtimeHistoryRevision;
      const repairOnly = !autoContinue() && repairing;
      const continuationSignal = !repairOnly && !context.needsCandleRepair && indicatorSignal
        ? AbortSignal.any([signal, indicatorSignal]) : signal;
      const operationIsCurrent = () => chartIsCurrent() && (state.indicator.enabled || context.needsCandleRepair)
        && historyRevision === realtimeHistoryRevision;
      const input = { chartId, loadRevision, committedLatest, rebuilding: context.needsCandleRepair };
      realtimeIndicatorInput = input;
      try {
        if (await continueRealtimeIndicator(context, publishedFile, continuationSignal, operationIsCurrent, repairOnly,
          reportIndicatorProgress, indicatorActivation))
          return { status: "Indicator updated." };
      } catch (error) {
        if (continuationSignal.aborted || !operationIsCurrent() || state.indicator.resultContext !== context) return;
        if (error.code === "LIVE_INDICATOR_CONNECTION_LOST") {
          if (realtimeIndicatorConnectionFailure !== context) {
            realtimeIndicatorConnectionFailure = context;
            log.indicator.warn("REALTIME_INDICATOR_CONNECTION_UNAVAILABLE", { chartId, endpoint: error.endpoint,
              requestId: error.requestId, ...errorDetails(error) });
          }
          return { status: "Waiting for the local indicator service. Retrying at the next check.", indicatorError: error.message };
        }
        if (error.code === "RAW_SNAPSHOT_SUPERSEDED") {
          await refreshSymbolInventory({ background: true }).catch(error => log.chart.warn("SYMBOL_INVENTORY_REFRESH_FAILED", { message: error.message }));
          return { status: "Synchronizing the indicator with the latest RAW." };
        }
        log.indicator.warn("REALTIME_INDICATOR_CONTINUATION_DEFERRED", { chartId, code: error.code, message: error.message });
        return { status: "Indicator update deferred. Retrying at the next check.", indicatorError: error.message };
      } finally {
        if (realtimeIndicatorInput === input) realtimeIndicatorInput = null;
      }
    }

    const indicatorUpdate = new Promise((resolve, reject) => {
      queuedRealtimeIndicator?.resolve();
      queuedRealtimeIndicator = { run, resolve, reject };
      if (!realtimeIndicatorRunning) void drainRealtimeIndicatorQueue();
    });
    return { status: candleStatus, verification, indicatorUpdate };
  }
  if (indicatorOnly) return updateIndicator("");
  if (parallelVerification) {
    verificationWindow.through ??= lastCandleTime;
    const verificationThrough = verificationWindow.through;
    const synchronize = () => refreshSymbolInventory({ background: true })
      .catch(error => log.chart.warn("SYMBOL_INVENTORY_REFRESH_FAILED", { message: error.message }));
    try {
      if (verificationThrough > lastCandleTime) {
        await synchronize();
        return { status: "Synchronizing the verification boundary with the current RAW.", retryVerification: true };
      }
      const request = requestRealtimeUpdate({
        id: file.id, chartId, lastCandleTime, baseSha256: file.metadata?.dataSha256,
        verifyAll: true, verificationThrough, verificationBoundary,
      }, { signal, reportProgress });
      if (catchUp) realtimeChart?.requestCandleUpdate();
      const { status, result } = await request;
      if (status !== 200) {
        if (result.code === "RAW_APPLY_PAUSED") return { pausedForApply: true, status: "Verify All is waiting for Apply." };
        if (result.code === "RAW_PUBLICATION_BUSY") return { retryVerification: true, status: result.error };
        if (result.code === "RAW_BUSY" || result.code === "RAW_CHANGED") {
          if (result.code === "RAW_CHANGED") await synchronize();
          return { retryVerification: true, status: "Synchronizing with the latest RAW." };
        }
        throw Object.assign(new Error(result.error || "Could not verify the RAW file."), { status });
      }
      while (chartIsCurrent() && realtimeUpdateOwner) await realtimeUpdateOwner.finished;
      if (!chartIsCurrent()) return { pausedForApply: true };
      const { file: updatedFile, corrections = [], gapCandles = [], verification } = result;
      const currentSha = state.file.metadata?.dataSha256;
      const historicalChange = corrections.length || gapCandles.length;
      if (updatedFile?.chartId !== chartId) throw new Error("The verification response references a different chart.");
      if (currentSha === (result.baseSha256 ?? file.metadata?.dataSha256) && updatedFile.count === state.raw.length + gapCandles.length
          && updatedFile.to === state.raw.at(-1)?.time) {
        if (historicalChange) {
          invalidateRealtimeIndicatorHistory();
          applyRealtimeCandles(updatedFile, [], corrections, gapCandles);
        } else {
          state.file = updatedFile;
          state.inventory = state.inventory.map(item => item.chartId === chartId ? updatedFile : item);
        }
      } else if (currentSha !== updatedFile.metadata?.dataSha256) {
        await synchronize();
      }
      const candleStatus = [
        corrections.length ? `Corrected ${corrections.length.toLocaleString("en-US")} candle${corrections.length === 1 ? "" : "s"}.` : "",
        gapCandles.length ? `Filled ${gapCandles.length.toLocaleString("en-US")} missing candle${gapCandles.length === 1 ? "" : "s"}.` : "",
      ].filter(Boolean).join(" ");
      return updateIndicator(candleStatus, verification);
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof TypeError || error.name === "TimeoutError" || [401, 429, 502, 503, 504].includes(error.status)) {
        if (finalVerificationAttempt) log.chart.warn("REALTIME_CANDLE_CHECK_DEFERRED", { chartId, phase: "verify-all", ...errorDetails(error) });
        return { verification: { status: "unavailable" } };
      }
      log.chart.error("REALTIME_CHART_UPDATE_FAILED", error, { chartId });
      throw error;
    }
  }
  let finished;
  const candleAbort = new AbortController();
  const candleSignal = AbortSignal.any([signal, candleAbort.signal]);
  const owner = { finished: new Promise(resolve => { finished = resolve; }), interrupt: () => candleAbort.abort() };
  realtimeUpdateOwner = owner;
  chartUpdateRunning = true;
  let refreshRequired = false;
  let rawVerified = false;
  let earlyIndicator;
  let checkPhase;
  function finishCheck(status, verification) {
    return earlyIndicator && autoContinue()
      ? { ...earlyIndicator, status, verification }
      : updateIndicator(status, verification);
  }
  try {
    let verification;
    let supportsRecentVerification = false;
    let added = 0, corrected = 0, recovered = 0;
    if (recentVerification && (recentVerification.chartId !== chartId
      || state.raw[lowerBoundTime(state.raw, recentVerification.previousTail)]?.time !== recentVerification.previousTail
      || recentVerification.previousTail >= state.raw.at(-1).time)) recentVerification = null;
    const phases = verifyAll ? [null] : ["latest", "recent"];
    for (const phase of phases) {
      if (phase === "recent") {
        if (!recentVerification) break;
        const input = realtimeIndicatorInput;
        if (input?.chartId === chartId && input.loadRevision === loadRevision
          && (input.rebuilding || input.committedLatest !== owner)) {
          // Historical corrections can invalidate a slow calculation on every
          // poll. Keep appending candles and verify the whole pending window
          // before starting another calculation once this snapshot is done.
          recentVerification.deferred = true;
          break;
        }
        recentVerification.deferred = false;
        if (!supportsRecentVerification || verification?.status === "unavailable") break;
      }
      const base = state.file;
      const baseTail = state.raw.at(-1).time;
      rawVerified = false;
      checkPhase = phase ?? "verify-all";
      // Give the next closed-candle check priority over the optional history window.
      const recentBudget = pollDeadline === undefined ? Infinity : pollDeadline - Date.now() - 150;
      if (phase === "recent" && recentBudget <= 0) break;
      const recentDeadline = phase === "recent" && Number.isFinite(recentBudget) ? AbortSignal.timeout(recentBudget) : null;
      const requestSignal = recentDeadline ? AbortSignal.any([candleSignal, recentDeadline]) : candleSignal;
      const response = await requestRealtimeUpdate({
        id: base.id, chartId, lastCandleTime: baseTail, baseSha256: base.metadata?.dataSha256,
        ...(verifyAll ? { verifyAll: true, catchUp, catchUpThrough, verificationBoundary } : { phase }),
        ...(phase === "recent" ? { previousTail: recentVerification.previousTail } : {}),
      }, {
        signal: requestSignal, reportProgress: value => reportProgress?.(
          verifyAll ? value : phase === "latest" ? Math.floor(value * .7) : 70 + Math.floor(value * .29)),
      }).catch(error => {
        if (recentDeadline?.aborted && !candleSignal.aborted) return null;
        throw error;
      });
      if (!response) break;
      const { status, result } = response;
      if (status !== 200) {
        refreshRequired = status === 404 || result.code === "RAW_CHANGED";
        if (!manualVerification && result.code === "RAW_BUSY") return { ...earlyIndicator,
          status: "Another check is already running for this RAW.", retryVerification: verifyAll };
        if (result.code === "RAW_APPLY_PAUSED") return {
          ...earlyIndicator, verification, status: "Candle updates are paused while Apply calculates this RAW.", pausedForApply: true,
        };
        if (result.code === "RAW_PUBLICATION_BUSY") return verifyAll
          ? { retryVerification: true, status: result.error }
          : finishCheck(result.error, verification);
        if (result.code === "RAW_HISTORY_REPAIR") return {
          ...earlyIndicator, status: phase === "latest" ? "The indicator is opening its RAW snapshot. Retrying at the next check."
            : "Recent candle verification is waiting for the history repair." };
        if (!manualVerification && result.code === "RAW_CHANGED") return {
          status: "Synchronizing with the latest RAW.", retryVerification: verifyAll };
        throw Object.assign(new Error(result.error || "Could not update the RAW file."), { code: result.code, status });
      }
      if (signal.aborted || loadRevision !== symbolLoadRevision || state.file?.chartId !== chartId || state.file?.id !== base.id)
        return "The selected RAW file changed.";
      const { file: updatedFile, candles, corrections = [], gapCandles = [] } = result;
      if (updatedFile?.chartId !== chartId || !Array.isArray(candles) || !Array.isArray(corrections) || !Array.isArray(gapCandles) ||
          updatedFile.count !== state.raw.length + candles.length + gapCandles.length ||
          updatedFile.to !== (candles.at(-1)?.time ?? baseTail) ||
          candles.some((row, i) => !Number.isSafeInteger(row.time) || row.time <= (i ? candles[i - 1].time : baseTail)) ||
          corrections.some((row, i) => state.raw[lowerBoundTime(state.raw, row.time)]?.time !== row.time
            || (i > 0 && row.time <= corrections[i - 1].time)) ||
          gapCandles.some((row, i) => !Number.isSafeInteger(row.time) || row.time <= state.raw[0].time || row.time >= baseTail
            || state.raw[lowerBoundTime(state.raw, row.time)]?.time === row.time || (i > 0 && row.time <= gapCandles[i - 1].time))) {
        refreshRequired = true;
        throw new Error("The RAW file changed during the live update. Reloading its current data.");
      }
      rawVerified = true;
      verification = result.verification;
      if (phase === "latest") supportsRecentVerification = result.supportsRecentVerification === true;
      if ((phase === "recent" || verifyAll) && verification?.status !== "unavailable") recentVerification = null;
      if (corrections.length || gapCandles.length) invalidateRealtimeIndicatorHistory();
      if (candles.length || corrections.length || gapCandles.length) {
        applyRealtimeCandles(updatedFile, candles, corrections, gapCandles);
        earlyIndicator = null;
      } else if (updatedFile.metadata?.candleVerification) {
        state.file = { ...base, ...updatedFile };
        state.inventory = state.inventory.map(item => item.chartId === chartId ? state.file : item);
      }
      if (verification) reportVerification?.(verification);
      if (candles.length) {
        if (phase === "latest") recentVerification ??= { chartId, previousTail: baseTail };
        log.chart.info("REALTIME_CANDLES_APPENDED", { chartId, count: candles.length, to: updatedFile.to });
        // Fetch against the committed latest rows while history is being checked.
        // Publication still waits for the check and rejects intervening repairs.
        if (phase === "latest" && verification?.status !== "unavailable" && autoContinue()
          && !recentVerification?.deferred && !appliedIndicator()?.needsCandleRepair) {
          earlyIndicator = updateIndicator("", undefined, owner);
        }
      }
      added += candles.length;
      corrected += corrections.length;
      recovered += gapCandles.length;
    }
    const candleStatus = [
      added ? `Added ${added.toLocaleString("en-US")} closed ${state.file.timeframe} candles.` : "",
      corrected ? `Corrected ${corrected.toLocaleString("en-US")} candle${corrected === 1 ? "" : "s"}.` : "",
      recovered ? `Filled ${recovered.toLocaleString("en-US")} missing candle${recovered === 1 ? "" : "s"}.` : "",
      !verifyAll && recentVerification && !supportsRecentVerification ? "Restart TradingBot to enable recent candle verification." : "",
    ].filter(Boolean).join(" ");
    return finishCheck(candleStatus || (verifyAll || verification?.status === "unavailable" ? "" : "No new closed candles."), verification);
  } catch (error) {
    if (candleAbort.signal.aborted) return { status: "Candle updates are paused for Apply.", pausedForApply: true };
    if (!signal.aborted && !refreshRequired && !rawVerified && (error instanceof TypeError || error.name === "TimeoutError" || error.code === "RAW_BUSY"
      || [401, 429, 502, 503, 504].includes(error.status))) {
      if (!verifyAll || finalVerificationAttempt) {
        log.chart.warn("REALTIME_CANDLE_CHECK_DEFERRED", { chartId, phase: checkPhase, transport: error.transport,
          attempts: error.attempts, status: error.status, ...errorDetails(error) });
      }
      return finishCheck("", { status: "unavailable" });
    }
    if (!signal.aborted) {
      realtimeHistoryRevision += 1;
      log.chart.error("REALTIME_CHART_UPDATE_FAILED", error, { chartId });
    }
    throw error;
  } finally {
    realtimeUpdateOwner = null;
    chartUpdateRunning = false;
    finished(refreshRequired || (candleSignal.aborted && !rawVerified));
    if (refreshRequired && !signal.aborted)
      void refreshSymbolInventory({ background: true }).catch(error => log.chart.warn("SYMBOL_INVENTORY_REFRESH_FAILED", { message: error.message }));
  }
}

// ---- Screenshot Button ----
$("#screenshotBtn").onclick = async () => {
  try {
    const capturedAt = new Date();
    const chartId = state.file?.chartId;
    const w = chartElement.clientWidth;
    const h = chartElement.clientHeight;
    const ssDpr = Math.max(window.devicePixelRatio || 1, 2);
    const offscreen = document.createElement("canvas");
    offscreen.width = Math.round(w * ssDpr);
    offscreen.height = Math.round(h * ssDpr);
    const offCtx = offscreen.getContext("2d");
    offCtx.scale(ssDpr, ssDpr);
    const chartImg = chart.takeScreenshot();
    offCtx.drawImage(chartImg, 0, 0, w, h);
    // Capture the same indicator revision as the label, even before the next animation frame.
    if (drawFrame) {
      cancelAnimationFrame(drawFrame);
      drawFrame = 0;
      drawAll();
    }
    if (canvas.width && canvas.height) {
      offCtx.drawImage(canvas, 0, 0, w, h);
    }
    const { enabled, results, resultContext } = state.indicator;
    drawScreenshotOverlay(offCtx, {
      symbol: parseName(state.file || {}),
      timeframe: TF.find((item) => item.s === state.tf)?.l || "—",
      capturedAt,
      width: w,
      calculation: enabled && results && {
        from: results.actualFrom,
        to: results.actualTo,
        direction: resultContext?.direction,
      },
    });
    const png = new Promise((resolve, reject) => offscreen.toBlob(
      blob => blob ? resolve(blob) : reject(new Error("Could not capture the chart.")), "image/png",
    ));
    // Reserve the clipboard write while the capture button still has user activation.
    const copy = (async () => {
      if (!navigator.clipboard?.write || !window.ClipboardItem) throw new Error("Clipboard access is unavailable.");
      return navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
    })();
    const query = new URLSearchParams({ at: String(capturedAt.getTime()) });
    if (chartId) query.set("chartId", chartId);
    const save = png.then(async blob => {
      const response = await fetch(`/api/chart-screenshot?${query}`, { method: "POST", body: blob });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.filename) throw new Error(result.error || "Screenshot could not be saved.");
      return result.filename;
    });
    const [copied, saved] = await Promise.allSettled([copy, save]);
    if (copied.status === "fulfilled" || saved.status === "fulfilled") captureFeedback.flash(shell);
    const copiedMessage = copied.status === "fulfilled" ? "Copied to clipboard" : "Clipboard copy failed";
    const savedMessage = saved.status === "fulfilled" ? `Saved ${saved.value}` : `Save failed: ${saved.reason.message}`;
    toast(`${copiedMessage}. ${savedMessage}`, saved.status === "fulfilled" && copied.status === "fulfilled" ? "success" : "error");
  } catch (e) {
    log.chart.error("SCREENSHOT_FAILED", e);
    toast("Screenshot not available: " + e.message, "error");
  }
};
let endpointCenterFrame;
function centerChartEndpoint(last) {
  const scale = chart.timeScale();
  if (!scale.width() || !state.chartRender || !state.data.length) return;
  const index = last ? state.data.length - 1 : 0;
  const candle = state.data[index];
  const span = scale.width() / DEFAULT_CANDLE_SPACING;
  const half = (span - 1) / 2;
  const left = Math.max(0, Math.floor(index - half));
  const right = Math.min(state.data.length - 1, Math.ceil(index + half));
  renderChartViewport({
    from: state.data[left].time,
    to: state.data[right].time,
  });
  const { start, stride } = state.chartRender;
  const logical = (index - start) / stride;
  function centerTimeScale() {
    const projectedHalf = Math.max(0, scale.width() / (DEFAULT_CANDLE_SPACING * stride) - 1) / 2;
    scale.setVisibleLogicalRange({ from: logical - projectedHalf, to: logical + projectedHalf });
  }
  centerTimeScale();

  const priceScale = series.priceScale();
  const priceRange = priceScale.getVisibleRange();
  const middleY = (chartElement.clientHeight - scale.height()) / 2;
  const currentMiddle = series.coordinateToPrice(middleY);
  if (priceRange && currentMiddle != null && priceRange.to > priceRange.from) {
    const distance = priceRange.to - priceRange.from;
    let low = candle.low, high = candle.high;
    for (let i = left; i <= right; i++) {
      low = Math.min(low, state.data[i].low);
      high = Math.max(high, state.data[i].high);
    }
    const minMove = series.options().priceFormat.minMove ?? Number.EPSILON;
    const width = Math.max(high - low, minMove * 2);
    const offset = (currentMiddle - priceRange.from) / distance * width;
    const middle = (candle.high + candle.low) / 2;
    priceScale.setVisibleRange({ from: middle - offset, to: middle - offset + width });
    resetPriceRangeOnFit = true;
  }
  const projection = state.chartRender;
  cancelAnimationFrame(endpointCenterFrame);
  // Price labels can resize the plot after the scale changes.
  endpointCenterFrame = requestAnimationFrame(() => {
    if (state.chartRender === projection) centerTimeScale();
  });
  scheduleDraw();
}
for (const [selector, last] of [["#navGoFirst", false], ["#navGoLast", true]]) {
  const button = $(selector);
  let revealTimer;
  function reveal() {
    clearTimeout(revealTimer);
    button.classList.add("is-revealed");
  }
  button.addEventListener("pointerenter", reveal);
  button.addEventListener("pointerleave", () => {
    revealTimer = setTimeout(() => button.classList.remove("is-revealed"), 2_000);
  });
  button.addEventListener("click", () => centerChartEndpoint(last));
}

function clearDisplayedCalculationCache() {
  resetChartIndicatorContext();
  state.indicator.activity = [];
  indicatorStatus("Cache cleared. Use Apply to run the indicator.");
  drawAll();
}
window.addEventListener("storage", (event) => {
  if (event.key !== indicatorCacheClearEventKey || !event.newValue || !state.file) return;
  try {
    const { scope, symbol, ids, drawings } = JSON.parse(event.newValue);
    if (drawings) clearVisibleDrawings();
    if (ids ? ids.includes(state.indicator.resultContext?.cacheId) : scope === "all" || symbol === state.file.symbol)
      clearDisplayedCalculationCache();
  } catch (error) {
    log.indicator.warn("CACHE_CLEAR_NOTIFICATION_FAILED", { message: error.message });
  }
});
function clearVisibleDrawings() {
  state.drawings = [];
  state.selected = null;
  state.history = [];
  state.redo = [];
  updateHistoryButtons();
  updateToolbar();
  renderObjectTree();
  drawAll();
}

async function cacheMaintenanceRequest(url, method, body) {
  const response = await fetch(url, {
    method, cache: "no-store", signal: AbortSignal.timeout(20_000),
    ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  if (response.status === 204) return null;
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Could not clear the selected item.");
  return data;
}

function reopenWithDefaultSettings() {
  resettingAppliedSettings = true;
  clearTimeout(viewportSaveTimer);
  invalidateIndicatorCalculation();
  clearAppliedBrowserSettings(localStorage, sessionStorage);
  const url = new URL(location.href);
  url.searchParams.delete("tf");
  url.searchParams.delete("panel");
  location.replace(url.href);
}

async function clearAppCacheLayers(layers) {
  async function clearLayer(id) {
    switch (id) {
      case "calculations": {
        if (state.indicator.loading) throw new Error("Wait for the calculation in this tab to finish.");
        indicatorCacheClearing = true;
        try {
          const { filesCleared } = await cacheMaintenanceRequest("/api/reactions/cache?scope=all&layers=calculations", "DELETE");
          clearDisplayedCalculationCache();
          try { localStorage.setItem(indicatorCacheClearEventKey, JSON.stringify({ scope: "all", id: createUniqueId() })); }
          catch { /* The server clear already completed. */ }
          return filesCleared + " files cleared";
        } finally {
          indicatorCacheClearing = false;
        }
      }
      case "drawings": {
        const { drawingsCleared } = await cacheMaintenanceRequest("/api/reactions/cache?scope=all&layers=drawings", "DELETE");
        clearDrawingStorage(localStorage);
        clearVisibleDrawings();
        try { localStorage.setItem(indicatorCacheClearEventKey, JSON.stringify({ drawings: true, id: createUniqueId() })); }
        catch { /* The server clear already completed. */ }
        return drawingsCleared + " files cleared";
      }
      case "templates":
        await cacheMaintenanceRequest("/api/indicator-templates", "PUT", { templates: {} });
        templates = {};
        activeTemplateName = "";
        templatesLoaded = true;
        renderTemplates();
        return "Cleared";
      case "applied-settings":
        await workspacePreferences.clear("settings");
        resettingAppliedSettings = true;
        clearAppliedBrowserSettings(localStorage, sessionStorage);
        try { localStorage.setItem(appliedSettingsResetEventKey, createUniqueId()); } catch {}
        return "Defaults restored";
      case "preferences":
        await workspacePreferences.clear();
        return "Cleared";
      case "error-journal":
        await errorJournal.clear();
        journalUnavailable = false;
        refreshRuntimeHealth();
        return "Cleared";
      case "secret":
        await cacheMaintenanceRequest("/api/faraz/auth/logout", "POST");
        farazFooterConnection = { connected: false, status: { state: "not_connected" } };
        updateFarazFooter();
        return "Cleared";
      case "temporary":
      case "response-captures": {
        const kind = id === "temporary" ? "scratch" : "captures";
        const { deleted } = await cacheMaintenanceRequest("/api/faraz/candles/temporary?kind=" + kind, "DELETE");
        return deleted + " files cleared";
      }
      case "browser-cache":
        await clearAppCacheStorage(globalThis.caches);
        await cacheMaintenanceRequest("/api/app-cache/browser", "DELETE");
        return "Site cache cleared";
      case "browser-storage":
        return clearAppStorage(localStorage) + " entries cleared";
      case "session-storage":
        return clearAppStorage(sessionStorage) + " entries cleared";
      case "indexeddb":
        await clearAppDatabases(globalThis.indexedDB);
        return "Cleared";
      default:
        throw new Error("Unknown cache item.");
    }
  }

  const results = [];
  for (const id of layers) {
    try { results.push({ id, ok: true, message: await clearLayer(id) }); }
    catch (error) {
      log.chart.error("APP_CACHE_CLEAR_FAILED", error, { layer: id, action: "Check the selected cache layer and retry." });
      results.push({ id, ok: false, message: error.message });
    }
  }
  if (resettingAppliedSettings) reopenWithDefaultSettings();
  return results;
}
const cacheManager = mountCalculationCacheManager({
  root: $("#indicatorCacheManager"),
  icon,
  report: (event, error, context) => log.chart.warn(event, { ...context, ...errorDetails(error) }),
  onScope(scope) {
    if (scope) persistWorkspacePanel(scope === "all" ? "cache" : `cache-${scope}`);
    else if (workspacePanel(window.location.href)?.startsWith("cache")) persistWorkspacePanel(null);
  },
  getChart: () => state.file,
  getActiveId: () => state.indicator.resultContext?.cacheId,
  getBrokers: () => [...($("#candleExportSymbol")?.options || [])]
    .map(option => option.value.includes(":") ? option.value.split(":")[0] : "BINANCE"),
  async chartDetails(entry) {
    const active = state.file?.chartId === entry.chartId;
    const preferences = workspacePreferences.get(`realtime:${entry.chartId}`, workspacePreferences.get("realtime-default"));
    const enabled = active && alertLiveView?.hasChart ? alertLiveView.enabled : preferences?.enabled !== false;
    const status = enabled ? "On" : "Off";
    const query = new URLSearchParams({ id: entry.currentSourceFile, chartId: entry.chartId || "" });
    const response = await fetch(`/api/drawings?${query}`, { cache: "no-store", signal: AbortSignal.timeout(6_000) });
    const drawings = response.ok ? drawingArray(await response.json(), null) : null;
    return { realtime: status, drawings: drawings ? String(drawings.filter(validStoredDrawing).length) : "Unavailable" };
  },
  async load(entry) {
    if (state.indicator.loading) throw new Error("Wait for the current calculation in this tab to finish.");
    const inventory = await requestSymbolInventory();
    const item = inventory.find(candidate => entry.chartId ? candidate.chartId === entry.chartId : candidate.id === entry.currentSourceFile);
    if (!item) throw new Error("The chart linked to this cache is unavailable.");
    if (!Number.isSafeInteger(entry.chartTimeframe) || entry.chartTimeframe < sourceTimeframeSeconds(item)) {
      throw new Error("The saved display timeframe is unavailable for this chart.");
    }
    state.inventory = inventory;
    await loadFile(item, { cachedCalculation: entry, resumeLive: false });
    if (state.indicator.resultContext?.cacheId !== entry.cacheId) throw new Error("The calculation was not loaded.");
  },
  removed(ids) {
    if (ids.includes(state.indicator.resultContext?.cacheId)) clearDisplayedCalculationCache();
    try { localStorage.setItem(indicatorCacheClearEventKey, JSON.stringify({ ids, id: createUniqueId() })); }
    catch { /* The server deletion already succeeded. */ }
  },
  clearApp: clearAppCacheLayers,
});
$("#reloadIndicatorBtn").onclick = $("#cacheStatusFooter").onclick = event => cacheManager.open(event.currentTarget);
$("#closeIndicator").onclick = $("#cancelIndicator").onclick = () =>
  closeSidePanel($("#indicatorModal"));
$("#indicatorModal").onclick = (e) => {
  if (e.target === $("#indicatorModal") && !$("#indicatorModal").classList.contains("is-pinned"))
    closeSidePanel($("#indicatorModal"));
};
$$("[data-indicator-tab]").forEach(
  (button) =>
    (button.onclick = () => {
      activateIndicatorTab(button.dataset.indicatorTab);
    }),
);
$$("[data-direction]").forEach(
  (button) =>
    (button.onclick = () => {
      if (button.classList.contains("active")) return;
      $$("[data-direction]").forEach((x) =>
        x.classList.toggle("active", x === button),
      );
      $$("[data-direction]").forEach((x) =>
        x.setAttribute("aria-pressed", String(x === button)),
      );
      $(".trend-segment")?.setAttribute(
        "data-trend",
        button.dataset.direction,
      );
      invalidateIndicatorCalculation();
      saveIndicatorConfiguration();
      saveChartIndicatorContext();
    }),
);
$("#indicatorEnabled").onchange = () => {
  workspacePreferences.set("indicator-enabled", $("#indicatorEnabled").checked);
  const enabled = $("#indicatorEnabled").checked;
  if (!enabled) invalidateIndicatorCalculation();
  setIndicatorVisibility(enabled);
  indicatorStatus(enabled
    ? state.indicator.results ? "Cached indicator restored" : "Ready to calculate"
    : "");
};
$("#applyIndicator").onclick = async () => {
  if (await calculateIndicator() && state.indicator.enabled && !$("#indicatorModal").classList.contains("is-pinned"))
    closeSidePanel($("#indicatorModal"));
};
document.addEventListener("click", (event) => {
  const rangeCopy = event.target.closest("[data-copy-range]");
  if (rangeCopy) {
    const value = $(`#indicator${rangeCopy.dataset.copyRange}`).value;
    if (value) void copyChartLabel(value.replace("T", " "), "Date and time copied");
    return;
  }
  if (event.target.closest("#indicatorFromButton")) openDateTimePicker("#indicatorFrom");
  if (event.target.closest("#indicatorToButton")) openDateTimePicker("#indicatorTo");
});
$("#pickerClose").onclick = $("#pickerCancel").onclick = closeDateTimePicker;
$("#dateTimePicker").onclick = (event) => {
  if (event.target === $("#dateTimePicker")) closeDateTimePicker();
};
document.addEventListener("pointerdown", (event) => {
  const picker = $("#dateTimePicker");
  if (picker.classList.contains("hidden") || picker.contains(event.target) || pickerState.trigger?.contains(event.target)) return;
  closeDateTimePicker();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !$("#dateTimePicker").classList.contains("hidden")) {
    if ($("#dateTimePicker").closest("dialog")) event.preventDefault();
    closeDateTimePicker();
  }
});
window.addEventListener("resize", positionDateTimePicker);
$("#pickerPrev").onclick = () => movePickerMonth(-1);
$("#pickerNext").onclick = () => movePickerMonth(1);
$("#pickerDays").onclick = (event) => {
  const button = event.target.closest("[data-picker-day]");
  if (!button) return;
  const offset = +button.dataset.monthOffset;
  if (offset) movePickerMonth(offset);
  pickerState.day = +button.dataset.pickerDay;
  renderPickerCalendar();
};
$("#pickerToday").onclick = () => {
  const parts = pickerValueParts(inputFromTehran(Date.now() / 1000));
  [pickerState.year, pickerState.month, pickerState.day] = [
    parts[0],
    parts[1] - 1,
    parts[2],
  ];
  $("#pickerHour").value = String(parts[3]).padStart(2, "0");
  $("#pickerMinute").value = String(parts[4]).padStart(2, "0");
  $("#pickerSecond").value = String(parts[5]).padStart(2, "0");
  renderPickerCalendar();
};
$("#pickerSave").onclick = () => {
  const value = `${pickerState.year}-${String(pickerState.month + 1).padStart(2, "0")}-${String(pickerState.day).padStart(2, "0")}T${$("#pickerHour").value}:${$("#pickerMinute").value}:${$("#pickerSecond").value}`;
  setDateTimeValue(pickerState.target, value);
  const applyAfterSave = pickerState.applyAfterSave;
  closeDateTimePicker();
  if (applyAfterSave) $("#gotoApply").click();
};
const visualSettingIds = [
  ...Object.keys(indicatorDisplayDefaults),
  "bullFill",
  "bullBorder",
  "bullOpacity",
  "bullWidth",
  "bullLineStyle",
  "bearFill",
  "bearBorder",
  "bearOpacity",
  "bearWidth",
  "bearLineStyle",
  "blueColor",
  "blueOpacity",
  "blueWidth",
  "blueLineStyle",
  "aColor",
  "aSize",
  "aGap",
  "sBullColor",
  "sBearColor",
  "sSize",
  "sGap",
  "eBlueColor",
  "eRedColor",
  "eSize",
  "eGap",
  "stopAllFill",
  "stopAllBorder",
  "stopAllOpacity",
  "stopAllWidth",
  "stopAllSize",
  "stopAllRadius",
  "stopAllGap",
  "orderFill",
  "orderColor",
  "orderOpacity",
  "orderWidth",
  "orderLineStyle",
  "orderStopColor",
  "orderStopWidth",
  "orderStopLineStyle",
  "orderStopCap",
  "eStopColor",
  "eStopWidth",
  "eStopLineStyle",
];
for (const id of visualSettingIds) {
  $("#" + id).oninput = () => {
    if (!id.endsWith("TfVisible") && !id.startsWith("liquidity")) invalidateIndicatorCalculation();
    const valueLabel = $("#" + id + "Value");
    if (valueLabel)
      valueLabel.textContent =
        $("#" + id).value + (id.includes("Opacity") ? "%" : id.includes("Width") ? "" : "px");
    refreshAppearancePreviews();
    saveIndicatorConfiguration();
    if (state.indicator.results) applyVisualSettings();
    else saveChartIndicatorContext();
  };
  $("#" + id).onchange = $("#" + id).oninput;
}
let templates = {};
let templatesLoaded = false;
let activeTemplateName = null;
async function loadTemplates() {
  try {
    const response = await fetch("/api/indicator-templates", { cache: "no-store" });
    if (!response.ok) throw new Error(await response.text());
    const value = await response.json();
    templates = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch (error) {
    log.chart.warn("TEMPLATE_STORAGE_READ_FAILED", { message: error.message });
    templates = {};
  }
  templatesLoaded = true;
  renderTemplates();
}
async function persistTemplates() {
  const response = await fetch("/api/indicator-templates", {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ templates }),
  });
  if (!response.ok) throw new Error(await response.text());
}
const indicatorControlIds = [
  "indicatorTf", ...visualSettingIds,
];
function captureIndicatorForm() {
  const controls = Object.fromEntries(indicatorControlIds.map((id) => {
    const element = $("#" + id);
    return [id, element.type === "checkbox" ? element.checked : element.value];
  }));
  return {
    controls,
    direction: $("[data-direction].active")?.dataset.direction || null,
  };
}
function saveIndicatorConfiguration() {
  workspacePreferences.set("indicator-default", captureIndicatorForm());
}
const indicatorDefaults = captureIndicatorForm();
function applyIndicatorForm(snapshot) {
  if (!snapshot?.controls) return;
  const controls = { ...indicatorDisplayDefaults, ...migrateIndicatorVisibility(snapshot.controls) };
  for (const [id, value] of Object.entries(controls)) {
    const element = $("#" + id);
    if (!element) continue;
    if (element.type === "checkbox") element.checked = Boolean(value);
    else element.value = value;
    const valueLabel = $("#" + id + "Value");
    if (valueLabel)
      valueLabel.textContent =
        element.value + (id.includes("Opacity") ? "%" : "px");
  }
  const direction = ["bullish", "bearish"].includes(snapshot.direction)
    ? snapshot.direction
    : null;
  $$("[data-direction]").forEach((button) =>
    button.classList.toggle("active", button.dataset.direction === direction),
  );
  $$("[data-direction]").forEach((button) =>
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.direction === direction),
    ),
  );
  if (direction) $(".trend-segment")?.setAttribute("data-trend", direction);
  else $(".trend-segment")?.removeAttribute("data-trend");
  refreshAppearancePreviews();
  if (state.indicator.results) applyVisualSettings();
}
function readTemplates() {
  return templates;
}
function escapeTemplateText(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}
function renderTemplates() {
  const tpls = readTemplates();
  const search = $("#templateSearch")?.value.trim().toLocaleLowerCase() || "";
  const names = Object.keys(tpls).filter((name) => name.toLocaleLowerCase().includes(search));
  $("#savedTemplates").innerHTML = names.length
    ? names.map((name) => {
        const safe = escapeTemplateText(name);
        const isCurrent = name === activeTemplateName;
        return `<div class="tpl-item${isCurrent ? " is-current" : ""}"><button class="tpl-load" data-template-name="${safe}" role="menuitem"><i aria-hidden="true"></i><span>${safe}</span>${isCurrent ? '<em>Current</em>' : ""}</button><button class="tpl-item-del" data-template-delete="${safe}" title="Delete “${safe}”" aria-label="Delete template ${safe}" type="button"><span class="material-symbols-outlined" aria-hidden="true">more_vert</span></button></div>`;
      }).join("")
    : `<div class="tpl-empty">${templatesLoaded ? (search ? "No matching templates" : "No saved templates") : "Loading templates…"}</div>`;
}
$("#templateBtn").onclick = (e) => {
  e.stopPropagation();
  if (!templatesLoaded) void loadTemplates();
  renderTemplates();
  const m = $("#templateMenu");
  m.classList.toggle("hidden");
  $("#templateBtn").setAttribute("aria-expanded", String(!m.classList.contains("hidden")));
  if (!m.classList.contains("hidden")) {
    const rect = m.getBoundingClientRect();
    if (rect.bottom > window.innerHeight) m.style.top = "auto";
  }
};
$("#indicatorTf").addEventListener("change", () => {
  saveIndicatorConfiguration();
  clearActiveIndicatorCalculation();
});
$("#templateClose").onclick = () => {
  $("#templateMenu").classList.add("hidden");
  $("#templateBtn").setAttribute("aria-expanded", "false");
  $("#templateBtn").focus();
};
$("#templateSearch").oninput = () => renderTemplates();
document.addEventListener("pointerdown", (e) => {
  const m = $("#templateMenu");
  if (!m || m.classList.contains("hidden")) return;
  if (!e.target.closest("#templateMenu") && !e.target.closest("#templateBtn")) {
    m.classList.add("hidden");
    $("#templateBtn").setAttribute("aria-expanded", "false");
  }
}, true);
$("#templateMenu").onclick = async (event) => {
  const delEl = event.target.closest("[data-template-delete]");
  if (delEl) {
    event.stopPropagation();
    const dName = delEl.dataset.templateDelete;
    if (dName && window.confirm("Delete template \"" + dName + "\"?")) {
      delete templates[dName];
      try { await persistTemplates(); renderTemplates(); }
      catch (error) { indicatorToast(`Unable to delete template: ${error.message}`, "error"); void loadTemplates(); }
    }
    return;
  }
  const action = event.target.closest("[data-template-action]")?.dataset.templateAction;
  const item = event.target.closest("[data-template-name]");
  const name = item?.dataset.templateName;
  if (action === "save") {
    event.stopPropagation();
    const nextName = prompt("Template name");
    if (nextName?.trim()) {
      const savedName = nextName.trim();
      templates[savedName] = captureIndicatorForm();
      activeTemplateName = savedName;
      try { await persistTemplates(); renderTemplates(); }
      catch (error) { delete templates[nextName.trim()]; indicatorToast(`Unable to save template: ${error.message}`, "error"); }
    }
  } else if (action === "default") {
    event.stopPropagation();
    checkpoint(historySnapshot(true));
    activeTemplateName = null;
    writeIndicatorOverrides({});
    state.indicator.selectedObjectId = null;
    state.treeSelectedIds = state.treeSelectedIds.filter(id => !state.indicator.objectMap.has(id));
    applyIndicatorForm(indicatorDefaults);
    rebuildIndicatorObjects({ resetOverrides: true });
    saveIndicatorConfiguration();
    saveChartIndicatorContext();
    updateToolbar();
    renderTemplates();
    drawAll();
  } else if (name) {
    applyIndicatorForm(readTemplates()[name]);
    saveIndicatorConfiguration();
    saveChartIndicatorContext();
    activeTemplateName = name;
    $("#templateMenu").classList.add("hidden");
    $("#templateBtn").setAttribute("aria-expanded", "false");
  }
};
$$('[data-range="all"]').forEach(
  (button) =>
    (button.onclick = () => {
      setDateTimeValue("#indicatorFrom", inputFromTehran(state.raw[0].time));
      setDateTimeValue("#indicatorTo", inputFromTehran(state.raw.at(-1).time));
    }),
);
$$('[data-range="visible"]').forEach(
  (button) =>
    (button.onclick = () => {
      const range = chart.timeScale().getVisibleLogicalRange();
      if (!range || !state.data.length) return;
      const fromIndex = Math.max(0, Math.floor(range.from));
      const toIndex = Math.min(state.data.length - 1, Math.ceil(range.to));
      setDateTimeValue(
        "#indicatorFrom",
        inputFromTehran(state.data[fromIndex].time),
      );
      setDateTimeValue(
        "#indicatorTo",
        inputFromTehran(state.data[toIndex].time),
      );
    }),
);
function behaviorCopyLabel(label, family, verdict) {
  const color = family ? family[0].toUpperCase() + family.slice(1) : "";
  return [label, color, verdict && `(${verdict})`].filter(Boolean).join(" ");
}
function candleAtPlotPoint({ x, y }) {
  const scale = chart.timeScale();
  const { barSpacing } = scale.options();
  const pixelRatio = window.devicePixelRatio;
  const pixelSpacing = barSpacing * pixelRatio;
  // Skip display aggregates whose pixels cannot identify a single candle.
  if (state.chartRender?.stride !== 1 || pixelSpacing < 1) return null;

  const index = scale.coordinateToLogical(x);
  const candle = index == null ? null : series.dataByIndex(index);
  if (!candle) return null;

  // Match the candlestick renderer's pixel alignment and body width. Its
  // built-in range hit test includes the blank space beside both wicks.
  const wickWidth = Math.floor(pixelRatio);
  const widthRatio = 1 - 0.4 * Math.atan(Math.max(0, barSpacing - 4)) / Math.PI;
  let bodyWidth = Math.max(wickWidth, Math.floor(pixelSpacing * widthRatio));
  if (barSpacing >= 2.5 && barSpacing <= 4) bodyWidth = Math.floor(3 * pixelRatio);
  if (bodyWidth >= 2 && bodyWidth % 2 !== wickWidth % 2) bodyWidth--;

  const toPixelY = price => Math.round(series.priceToCoordinate(price) * pixelRatio);
  const open = toPixelY(candle.open), close = toPixelY(candle.close);
  const pixelY = Math.floor(y * pixelRatio);
  if (pixelY < toPixelY(candle.high) || pixelY > toPixelY(candle.low)) return null;
  const onBodyRow = pixelY >= Math.min(open, close) && pixelY <= Math.max(open, close);
  const width = onBodyRow ? bodyWidth : wickWidth;
  const center = Math.round(scale.logicalToCoordinate(index) * pixelRatio);
  const left = center - Math.floor(width / 2);
  const pixelX = Math.floor(x * pixelRatio);
  return pixelX >= left && pixelX < left + width ? candle : null;
}
shell.addEventListener("click", event => {
  if (event.detail !== 1 || state.tool !== "cursor" || !chartWorkspaceActive() || chartControl(event.target)) return;
  const p = point(event);
  const range = measureRangeAt(p);
  if (range && p.y < range.bounds.dateEnd) {
    void copyChartLabel(`From: ${range.start}  ->  To: ${range.end}`, "Time range copied");
  }
});
shell.addEventListener("dblclick", async (event) => {
  if (state.tool !== "cursor" || !chartWorkspaceActive() || chartControl(event.target)
    || event.target.closest("#drawingToolbar")) return;
  const p = point(event);
  const range = measureRangeAt(p);
  if (range && p.y >= range.bounds.dateEnd && p.y < range.bounds.priceEnd) {
    event.preventDefault();
    event.stopImmediatePropagation();
    await copyChartLabel(`From: ${range.startPrice}  ->  To: ${range.endPrice}`, "Price range copied");
    return;
  }
  if (!isDrawingSurface(p) || hitTest(p)) return;
  const item = state.indicator.enabled ? indicatorHitTest(p) : null;
  if (!item && (chartElement.contains(event.target) || event.target === canvas)) {
    const candle = candleAtPlotPoint(p);
    if (!candle) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const color = candle.close < candle.open ? "Red" : "Green";
    try {
      await copyTextToClipboard(`${color} ${inputFromTehran(candle.time).replace("T", " ")}`);
      toast("Candle information copied", "success");
    } catch (error) {
      log.chart.error("CANDLE_COPY_FAILED", error, { time: candle.time });
      toast("Unable to copy candle information", "error");
    }
    return;
  }
  if (!item) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const parent = indicatorObject(item.id.replace(/:(verdict|stars|x|na|number|repeat-count)$/, ""));
  const entry = parent ?? item;
  const direction = entry.direction || entry.id.split(":").find(part => part === "bullish" || part === "bearish");
  const timestamp = Number.isFinite(Number(entry.time)) && Number(entry.time) > 0
    ? formatTehran(Number(entry.time), false) : "Unknown time";
  try {
    await copyTextToClipboard(`${timestamp} |  ${direction ?? "unknown"} | ${entry.copyLabel || entry.name}`);
    toast("Indicator information copied", "success");
  } catch (error) {
    log.indicator.error("INDICATOR_COPY_FAILED", error, { objectId: item.id });
    toast("Unable to copy indicator information", "error");
  }
}, true);
document.addEventListener("keydown", (e) => {
  if (
    (e.key === "Delete" || e.key === "Backspace") &&
    (state.selected || state.indicator.selectedObjectId) &&
    !["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)
  )
    $("#deleteDrawing").click();
  if (e.key === "Escape") {
    cancelDrawingTool("escape");
  }
  if (
    e.key === "Enter" &&
    state.draft?.type === "path" &&
    state.draft.points.length > 1 &&
    !["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)
  ) {
    e.preventDefault();
    finishDraft();
  }
  const editingText = document.activeElement?.matches("input, textarea, select, [contenteditable]:not([contenteditable='false'])") || document.activeElement?.isContentEditable;
  if (!editingText && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
    e.preventDefault();
    (e.shiftKey ? $("#redoBtn") : $("#undoBtn")).click();
  }
  if (!editingText && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
    e.preventDefault();
    $("#redoBtn").click();
  }
}, true);
const marketClock = mountMarketClock({
  trigger: $("#clock"),
  getInstrument: () => state.file,
});
const forexCalendar = mountForexCalendar({
  clock: $("#clock"), shell: $(".chart-shell"), chart, icon,
  getInstrument: () => state.file,
  coordinate(time) {
    const first = state.data[0]?.time, last = state.data.at(-1)?.time;
    if (first == null || last == null) return null;
    if (time < first || time > last) return canonicalCoordinateAtTime(time);
    return rawIndexToCoordinate(drawingRawIndex(time), chartViewAnchors());
  },
  markerRetentionMs: () => chartSettings.newsMinutes * 60_000,
  getFilters: () => workspacePreferences.get("forex-news-filters", { high: true, medium: true }),
  saveFilters: filters => workspacePreferences.set("forex-news-filters", filters),
  isRuntimeAvailable: () => launcherHealth?.check() ?? true,
  report: (event, error, context) => log.chart.warn(event, { ...context, ...errorDetails(error) }),
  onDialog(open) {
    if (open || workspacePanel(window.location.href) === "news") persistWorkspacePanel(open ? "news" : null);
  },
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !$("#errorLogModal").classList.contains("hidden")) closeErrorLog();
});
realtimeChart = mountRealtimeChart({
  trigger: $("#realtimeChartBtn"),
  footerTrigger: $("#realtimeStatusFooter"),
  getChartId: () => symbolLoadController ? null : state.file?.chartId,
  getInstrument: () => state.file,
  getSourceTimeframeSeconds: () => sourceTimeframeSeconds(),
  getStoredVerification: () => state.file?.metadata?.candleVerification,
  getPreferences: (chartId) => workspacePreferences.get(`realtime:${chartId}`, workspacePreferences.get("realtime-default")),
  savePreferences(chartId, preferences, updateDefault) {
    workspacePreferences.set(`realtime:${chartId}`, preferences);
    if (updateDefault) workspacePreferences.set("realtime-default", preferences);
  },
  runUpdate: runRealtimeChartUpdate,
  onIndicatorActivation() {
    const tail = state.data.at(-1)?.time;
    if (!Number.isSafeInteger(tail) || !state.indicator.enabled || indicatorCalculationOwner || state.indicatorRange.dragging) return;
    setLiveIndicatorEnd(tail);
    syncIndicatorRangeHandles();
  },
  onStateChange(view) {
    if (alertLiveView?.enabled && !view.enabled) releaseActiveLiveIndicator();
    alertLiveView = view;
    updateLiveFooter();
  },
  onVerificationComplete({ checkedCount, correctedCount, recoveredCount }) {
    toast(`${checkedCount.toLocaleString("en-US")} candles checked · ${correctedCount.toLocaleString("en-US")} corrected · ${recoveredCount.toLocaleString("en-US")} missing candles restored`, "info");
  },
});
window.addEventListener("pagehide", releaseActiveLiveIndicator);
window.addEventListener("storage", event => {
  if (event.key === appliedSettingsResetEventKey && event.newValue) {
    reopenWithDefaultSettings();
    return;
  }
  const key = workspacePreferences.syncStorage(event.key);
  if (key === chartSettingsPreference) {
    chartSettings = normalizeChartSettings(workspacePreferences.get(key));
    syncChartSettingsForm();
    applyChartSettings(false);
  }
  if (key === "indicator-default") {
    const shared = workspacePreferences.get(key);
    if (!shared || indicatorCalculationOwner) return;
    const { controls, direction } = captureIndicatorForm();
    applyIndicatorForm(state.file ? { direction, controls: { ...shared.controls, indicatorTf: controls.indicatorTf } } : shared);
  }
  if (key === "indicator-enabled") {
    const enabled = workspacePreferences.get(key);
    $("#indicatorEnabled").checked = enabled;
    if (!enabled) invalidateIndicatorCalculation();
    setIndicatorVisibility(enabled);
  }
});
function loadVerdictFonts({ TRUE_FALSE_LABEL_WEIGHT, TRUE_FALSE_STOPALL_PRIMARY_WEIGHT }) {
  for (const weight of [TRUE_FALSE_LABEL_WEIGHT, TRUE_FALSE_STOPALL_PRIMARY_WEIGHT]) {
    document.fonts.load(`${weight} 9px Inter`, "TF").then((faces) => {
      if (faces.length && state.indicator.results) scheduleDraw();
    }, () => {});
  }
}
loadVerdictFonts(initialVerdictLabels);
if (import.meta.hot) {
  function notifyUiUpdateFailure() {
    toast("A UI update could not be applied. The chart is still open.", "error");
  }
  let engineRefreshTimer, engineRefreshAbort;
  function queueEngineSourceRefresh(chartId) {
    clearTimeout(engineRefreshTimer);
    if (!chartId || !state.indicator.enabled || state.indicator.resultContext?.chartId !== chartId) return;
    engineRefreshTimer = setTimeout(async () => {
      if (state.file?.chartId !== chartId || state.indicator.resultContext?.chartId !== chartId
          || !state.indicator.resultContext.needsSourceRefresh || !state.indicator.enabled) return;
      if (chartUpdateRunning || indicatorCalculationOwner || realtimeUpdateOwner
          || symbolLoadController || state.indicatorRange.dragging) {
        queueEngineSourceRefresh(chartId);
        return;
      }
      const controller = new AbortController();
      const indicatorSignal = realtimeChart?.getIndicatorSignal();
      engineRefreshAbort = controller;
      try {
        const result = await runRealtimeChartUpdate({
          chartId, signal: controller.signal, indicatorOnly: true, refreshIndicatorSource: true,
          indicatorCalculation: Boolean(indicatorSignal), indicatorSignal,
        });
        const completion = await result?.indicatorUpdate;
        if ((completion?.indicatorError || result?.indicatorError) && !controller.signal.aborted && state.file?.chartId === chartId) {
          toast("Engine update deferred. The last indicator result is still visible.", "info");
        }
      } catch (error) {
        if (!controller.signal.aborted && state.file?.chartId === chartId) {
          log.indicator.warn("ENGINE_SOURCE_REFRESH_DEFERRED", { message: error.message });
          toast("Engine update deferred. The last indicator result is still visible.", "info");
        }
      } finally {
        if (engineRefreshAbort === controller) engineRefreshAbort = null;
        if (indicatorSignal?.aborted) queueEngineSourceRefresh(chartId);
      }
    }, 600);
  }
  import.meta.hot.accept("./chart/indicator-renderer.js", updated => {
    if (typeof updated?.drawIndicator !== "function") {
      notifyUiUpdateFailure();
      return;
    }
    paintIndicator = updated.drawIndicator;
    scheduleDraw();
  });
  import.meta.hot.accept("./chart/primary-structure.js", updated => {
    if (typeof updated?.primaryVisualObjects !== "function") {
      notifyUiUpdateFailure();
      return;
    }
    primaryVisualObjects = updated.primaryVisualObjects;
    if (state.indicator.results) rebuildIndicatorObjects({ preserveOverrides: true });
    scheduleDraw();
  });
  import.meta.hot.accept("./chart/true-false-label.js", updated => {
    if (typeof updated?.drawTrueFalseLabel !== "function") {
      notifyUiUpdateFailure();
      return;
    }
    loadVerdictFonts(updated);
  });
  import.meta.hot.on("tradingbot:ui-update-deferred", ({ file } = {}) => {
    toast(file ? `Update deferred for ${file}. The chart is still open.`
      : "A UI update needs a reload. The chart is still open.", "info");
  });
  import.meta.hot.on("vite:error", notifyUiUpdateFailure);
  import.meta.hot.on("tradingbot:engine-source-updated", () => {
    engineRefreshAbort?.abort();
    if (state.indicator.resultContext) {
      state.indicator.resultContext = { ...state.indicator.resultContext, needsSourceRefresh: true };
    }
    queueEngineSourceRefresh(state.file?.chartId);
  });
}
async function loadChartWorkspace() {
  await workspacePreferences.load();
  const savedSettings = workspacePreferences.get(chartSettingsPreference);
  chartSettings = normalizeChartSettings(savedSettings ?? readChartSettings());
  syncChartSettingsForm();
  applyChartSettings(false);
  if (!savedSettings && localStorage.getItem(CHART_SETTINGS_KEY))
    workspacePreferences.set(chartSettingsPreference, chartSettings);
  const savedPins = workspacePreferences.get("timeframe-pins");
  if (savedPins?.length) pinnedTimeframes.splice(0, pinnedTimeframes.length, ...savedPins);
  const savedPanels = workspacePreferences.get("panel-widths");
  if (savedPanels) Object.assign(panelWidths, savedPanels);
  const savedTimeframe = workspacePreferences.get("chart-timeframe");
  if (savedTimeframe && !new URLSearchParams(location.search).has("tf")) state.tf = savedTimeframe;
  renderTimeframeControls();
  alertController.restoreRules();
  const storedOrder = workspacePreferences.get("drawing-order");
  drawingTools.splice(0, drawingTools.length, ...drawingToolOrder(drawingToolDefinitions, storedOrder ?? legacyDrawingToolOrder));
  if (!storedOrder && Array.isArray(legacyDrawingToolOrder)) {
    workspacePreferences.set("drawing-order", drawingTools);
  }
  Object.assign(state.defaults, workspacePreferences.get("drawing-style"));
  manualToolbarPosition = workspacePreferences.get("drawing-toolbar-position");
  applyIndicatorForm(workspacePreferences.get("indicator-default", indicatorDefaults));
  renderDrawingToolbar();
  await loadInventory();
}
let chartStartupFailed = false;
function initializeChartWorkspace() {
  return loadChartWorkspace().then(() => {
    chartStartupFailed = false;
    restoreWorkspaceAfterRefresh();
    const panel = workspacePanel(window.location.href);
    if (panel === "news") forexCalendar.open();
    else if (panel === "errors") openErrorLog();
    else if (panel?.startsWith("cache")) cacheManager.open($("#cacheStatusFooter"), panel === "cache" ? "all" : panel.slice(6));
  }).catch(async (err) => {
    chartStartupFailed = true;
    const message = err?.name === "TimeoutError"
      ? "Waiting for the local RAW inventory. Chart reconnects automatically."
      : (err?.message || "Unable to load local market data.");
    $("#loading").classList.remove("hidden");
    $("#progress").textContent = message;
    if (!isLocalTransportFailure(err) || await launcherHealth?.check()) log.chart.error("SYMBOL_INVENTORY_STARTUP_FAILED", err, { message });
  });
}
void initializeChartWorkspace();
launcherHealth = mountLauncherHealth({
  shell: $(".chart-shell"),
  reportOutage(error, details) {
    diagnostics.emit("CHART", "ERROR", "LAUNCHER_DISCONNECTED", { ...details, ...errorDetails(error) }, false);
  },
  onHealthy(changed, launcherSession) {
    realtimeChart?.setVerificationSession(launcherSession);
    if (changed || journalNeedsRetry) void reloadErrorJournal();
    void workspacePreferences.retryPending();
  },
  publishWarnings: diagnostics.publishNewServerDiagnostics,
  onRestored() {
    const restored = chartStartupFailed ? initializeChartWorkspace() : refreshSymbolInventory({ background: true });
    void restored.then(() => realtimeChart?.requestCandleUpdate())
      .catch(error => log.chart.error("INVENTORY_RECONNECT_FAILED", error));
    if (!chartStartupFailed) void workspacePreferences.load();
    void candleExportController?.refreshAuth();
    void forexCalendar.refresh();
  },
});
