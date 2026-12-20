import DOMPurify from "dompurify";
import { buildReviewBody, mountReview } from "./render.js";
import { calculationReportChannel, calculationReportPublication, calculationReportSubscribe,
  isCalculationReportId, isLiveReportId, liveReportLocation,
  readCalculationChartTraces, reportFollowsRevision } from "./tab.js";
import { applyInterfaceScale, chartSettingsPreference, CHART_SETTINGS_KEY, readChartSettings } from "../chart-settings.js";
import { createWorkspacePreferences } from "../workspace-preferences.js";
import { appliedSettingsResetEventKey } from "../applied-settings.js";
import { reviewView } from "./view.js";
import { createErrorJournalClient } from "../error-journal.js";
import { errorDetails, scrubDiagnostic } from "../diagnostic-details.js";
import { installRuntimeDiagnostics, isLocalTransportFailure } from "../runtime-diagnostics.js";
import { mountLauncherHealth } from "../launcher-health.js";
import { dismissDialogOnBackdrop } from "../../ui/popover.js";

const loading = document.getElementById("review-loading");
const app = document.getElementById("app");
mountLauncherHealth();
const journal = createErrorJournalClient({ storage: localStorage, changed: entries => diagnostics.publishNewServerDiagnostics(entries) });
let journalFailed = false;
const diagnostics = installRuntimeDiagnostics(entry => {
  const id = `report-${globalThis.crypto.getRandomValues(new Uint32Array(4)).join("-")}`;
  void journal.record({ ...entry, id, recordedAt: Date.now(), path: location.pathname }).catch(reportJournalFailure);
}, { handlesRoute: route => route.startsWith("/api/info/") });
function reportJournalFailure(error) {
  if (isLocalTransportFailure(error)) return;
  if (journalFailed) return;
  journalFailed = true;
  const entry = scrubDiagnostic({ scope: "ERROR LOG", level: "ERROR", event: "JOURNAL_UNAVAILABLE",
    id: `report-${globalThis.crypto.getRandomValues(new Uint32Array(4)).join("-")}`, recordedAt: Date.now(),
    route: "/api/error-journal", ...errorDetails(error) });
  diagnostics.print(entry);
  void journal.record(entry, { flushNow: false });
}
function reloadJournal() {
  void journal.reload().then(() => { journalFailed = false; }, reportJournalFailure);
}
function recordReportError(event, error) {
  diagnostics.emit("CALCULATION REPORT", "ERROR", event, errorDetails(error));
}
reloadJournal();
window.addEventListener("online", reloadJournal);
window.addEventListener("focus", reloadJournal);

function fail(message) {
  const paragraph = document.createElement("p");
  paragraph.textContent = message;
  loading.replaceChildren(paragraph);
}

let renderedId;
let listeners;
let archivePending = false;
let archiveMessage = "";
let followsLive = false;
let currentReport;
let filterMarkup;
const eventMarkup = new WeakMap();
applyInterfaceScale(readChartSettings().zoom);
const workspacePreferences = createWorkspacePreferences({ storage: localStorage });
async function restoreReportScale() {
  await workspacePreferences.load();
  applyInterfaceScale(workspacePreferences.get(chartSettingsPreference, readChartSettings()).zoom ?? 100);
}
void restoreReportScale();
window.addEventListener("storage", event => {
  if (event.key === appliedSettingsResetEventKey) void restoreReportScale();
  else if (workspacePreferences.syncStorage(event.key) === chartSettingsPreference || event.key === CHART_SETTINGS_KEY)
    applyInterfaceScale(workspacePreferences.get(chartSettingsPreference, readChartSettings()).zoom ?? 100);
});

function reconcileChildren(parent, wanted, identify, reconcile) {
  const existing = new Map([...parent.children].map(node => [identify(node), node]));
  let cursor = parent.firstElementChild;
  for (const incoming of [...wanted.children]) {
    const key = identify(incoming);
    const previous = existing.get(key);
    const node = reconcile(previous, incoming);
    existing.delete(key);
    if (previous && node !== previous) {
      previous.replaceWith(node);
      if (previous === cursor) cursor = node;
    }
    if (node !== cursor) parent.insertBefore(node, cursor);
    cursor = node.nextElementSibling;
  }
  for (const node of existing.values()) node.remove();
}

function patchActivity(fragment) {
  const scroll = app.querySelector("#execution-scroll");
  const list = scroll.querySelector("#execution-live-list");
  const original = scroll.querySelector("#execution-full");
  const incoming = fragment.querySelector("#execution-live-list");
  const anchor = scroll.scrollTop > 0 ? list.firstElementChild || original.querySelector("li") : null;
  const before = anchor?.offsetTop;
  reconcileChildren(list, incoming, row => row.dataset.liveRevision, (row, next) => row || next);
  list.hidden = incoming.hidden;
  const nextOriginal = fragment.querySelector("#execution-full");
  if (original.innerHTML !== nextOriginal.innerHTML) original.replaceChildren(...nextOriginal.children);
  scroll.querySelector("#execution-empty").hidden = fragment.querySelector("#execution-empty").hidden;
  if (anchor?.isConnected) scroll.scrollTop += anchor.offsetTop - before;
}

function patchBehavior(fragment, previousBridge, nextBridge) {
  const patchText = (selector) => {
    const previous = [...app.querySelectorAll(selector)];
    [...fragment.querySelectorAll(selector)].forEach((value, i) => {
      if (previous[i] && previous[i].textContent !== value.textContent) previous[i].textContent = value.textContent;
    });
  };
  patchText(".calculation-meta dd");
  patchText(".filter-total-count");
  patchText(".filter-all-count");
  const filters = fragment.querySelector("#filter-groups");
  if (filters.innerHTML !== filterMarkup) {
    filterMarkup = filters.innerHTML;
    app.querySelector("#filter-groups").replaceChildren(...filters.children);
  }
  reconcileChildren(app.querySelector("#review-days"), fragment.querySelector("#review-days"),
    day => day.dataset.timeGroup, (day, incoming) => {
      if (!day || !incoming.dataset.timeGroup) {
        incoming.querySelectorAll(".event").forEach(event => eventMarkup.set(event, event.outerHTML));
        return incoming;
      }
      reconcileChildren(day.querySelector(".events"), incoming.querySelector(".events"),
        event => event.dataset.id, (event, replacement) => {
          const markup = replacement.outerHTML;
          if (!event || eventMarkup.get(event) !== markup) {
            eventMarkup.set(replacement, markup);
            return replacement;
          }
          const detail = event.querySelector("[data-bridge-id]");
          const output = detail?.querySelector(".bridge-placeholder");
          if (output?.childNodes.length && JSON.stringify(previousBridge[event.dataset.id]) !== JSON.stringify(nextBridge[event.dataset.id]))
            output.replaceChildren();
          return event;
        });
      return day;
    });
}

function updateArchiveControls() {
  app.querySelector("#export-zip").disabled = archivePending;
  app.querySelector("#export-status").textContent = archiveMessage;
}

function stylesheetText(sheet) {
  return Array.from(sheet.cssRules, rule => rule instanceof CSSImportRule
    ? stylesheetText(rule.styleSheet) : rule.cssText).join("\n");
}

function wireArchive() {
  const trigger = app.querySelector("#export-zip");
  const dialog = app.querySelector("#export-dialog");
  const form = app.querySelector("#export-form");
  const bridge = app.querySelector("#include-bridge");
  const submit = app.querySelector("#download-zip");
  const selectionStatus = app.querySelector("#export-selection-status");
  const selectedFormats = () => new FormData(form).getAll("format");
  function updateSelection() {
    const formats = selectedFormats();
    bridge.disabled = !formats.some(format => format !== "html");
    submit.disabled = formats.length === 0;
    selectionStatus.textContent = submit.disabled ? "Select at least one format." : "";
  }
  function openDialog() {
    updateSelection();
    dialog.showModal();
  }

  updateArchiveControls();
  trigger.addEventListener("click", openDialog);
  app.querySelector("#cancel-export").addEventListener("click", () => dialog.close());
  dismissDialogOnBackdrop(dialog);
  dialog.addEventListener("close", () => trigger.focus({ preventScroll: true }));
  form.addEventListener("change", updateSelection);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const formats = selectedFormats();
    if (archivePending || !formats.length || !currentReport) return;
    const { payload, snapshot, review } = currentReport;
    const exportedAt = new Date();
    dialog.close();
    const view = reviewView(app);
    archivePending = true;
    archiveMessage = "Preparing ZIP…";
    updateArchiveControls();
    try {
      const { createCalculationArchive } = await import("./archive.js");
      const css = formats.includes("html") ? Array.from(document.styleSheets, stylesheetText).join("\n") : "";
      const { name, bytes } = await createCalculationArchive({
        payload, snapshot, review, css, view, formats, exportedAt, includeBridgeOutput: view.includeBridge,
      });
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/zip" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      archiveMessage = "ZIP download started.";
    } catch (error) {
      recordReportError("REPORT_EXPORT_FAILED", error);
      archiveMessage = `Could not create ZIP. ${error.message}`;
    } finally {
      archivePending = false;
      updateArchiveControls();
      if (document.activeElement === document.body) app.querySelector("#export-zip").focus({ preventScroll: true });
    }
  });
}

async function renderReview({ payload, snapshot }, isCurrent) {
  const calculationId = snapshot?.calculation?.calculationId;
  if (calculationId && calculationId === renderedId) return;
  const baselineId = snapshot.reportTiming?.full?.id || calculationId;
  const reportSnapshot = { ...snapshot, chartExecution: readCalculationChartTraces()[baselineId] };
  const review = await buildReviewBody(payload, reportSnapshot);
  if (!isCurrent()) return;
  const fragment = DOMPurify.sanitize(review.body, {
    RETURN_DOM_FRAGMENT: true,
    USE_PROFILES: { html: true, svg: true },
  });
  const previous = currentReport;
  const view = previous && reviewView(app);
  const active = document.activeElement;
  const focusFilter = active?.classList.contains("category-filter") ? active.value : null;
  const focusParent = active?.dataset.filterParent;
  listeners?.abort();
  listeners = new AbortController();
  currentReport = { payload, snapshot: reportSnapshot, review };
  if (previous) {
    patchActivity(fragment);
    patchBehavior(fragment, previous.review.bridgeData, review.bridgeData);
    reviewView(app, view);
    if (!active?.isConnected && (focusFilter || focusParent)) {
      [...app.querySelectorAll(".category-filter, [data-filter-parent]")]
        .find(node => focusFilter ? node.value === focusFilter : node.dataset.filterParent === focusParent)
        ?.focus({ preventScroll: true });
    }
  } else {
    filterMarkup = fragment.querySelector("#filter-groups").innerHTML;
    fragment.querySelectorAll(".event").forEach(event => eventMarkup.set(event, event.outerHTML));
    app.append(fragment);
    if (followsLive) app.querySelector("#execution-status").textContent = "Following live calculation";
    wireArchive();
    document.title = "Calculation Report · TradingBot";
    loading.remove();
  }
  mountReview(review.bridgeData, { signal: listeners.signal });
  document.body.dataset.payloadHash = review.hash;
  document.body.dataset.reviewId = review.reviewId;
  renderedId = calculationId;
}

async function fetchReport(url, options, isCurrent = () => true) {
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(12_000), ...options });
  if (response.status === 304) return response;
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(`Calculation Report request failed with HTTP ${response.status}.`);
    error.displayMessage = typeof result?.error === "string" && result.error ? result.error : error.message;
    error.waitingForCalculation = result?.code === "NO_SAVED_CALCULATION";
    throw error;
  }
  if (isCurrent()) await renderReview(result, isCurrent);
  return response;
}

async function loadCalculationReport() {
  let identity = location.pathname.replace(/^\/info\/?/, "");
  if (!isCalculationReportId(identity)) { fail("This report has no calculation identity."); return; }
  followsLive = new URLSearchParams(location.search).get("follow") === "1";
  if (!followsLive) {
    try {
      await fetchReport(`/api/info/${identity}`, { method: isLiveReportId(identity) ? "POST" : "GET" });
    } catch (error) {
      recordReportError("REPORT_LOAD_FAILED", error);
      fail(`Could not load this calculation report: ${error.displayMessage ?? error.message}`);
    }
    return;
  }

  let tag, loadedIdentity, lastFailure, notifiedRevision;
  let inFlight = false, pendingRefresh = false;
  let timer;
  function subscribeToChart() {
    window.opener?.postMessage({ type: calculationReportSubscribe }, location.origin);
  }
  function notifyRevision(revision) {
    if (revision === renderedId || revision === notifiedRevision) return;
    notifiedRevision = revision;
    void refresh(true);
  }
  async function refresh(force = false) {
    if (inFlight) {
      pendingRefresh ||= force === true;
      return;
    }
    clearTimeout(timer);
    if (document.hidden && force !== true) return;
    inFlight = true;
    const target = identity;
    const isCurrent = () => target === identity;
    const url = `/api/info/${target}`;
    try {
      if (target !== loadedIdentity) {
        try {
          await fetchReport(url, { method: isLiveReportId(target) ? "POST" : "GET" }, isCurrent);
          if (isCurrent()) loadedIdentity = target;
        } catch (error) {
          if (!liveReportLocation(target)) throw error;
          // A past revision can expire while its calculation still has a published head.
        }
      }
      if (!isCurrent()) return;
      if (liveReportLocation(target)) {
        const response = await fetchReport(`${url}?latest=1`, {
          headers: tag ? { "If-None-Match": tag } : undefined,
        }, isCurrent);
        if (!isCurrent()) return;
        tag = response.headers.get("ETag") || tag;
        loadedIdentity = target;
      }
      if (location.pathname !== `/info/${target}`) {
        const address = new URL(location.href);
        address.pathname = `/info/${target}`;
        history.replaceState(null, "", address);
      }
      lastFailure = undefined;
    } catch (error) {
      if (!isCurrent()) return;
      if (!error.waitingForCalculation && lastFailure !== error.message) recordReportError("REPORT_REFRESH_FAILED", error);
      lastFailure = error.message;
      if (!renderedId) fail(`Waiting for the chart calculation. ${error.displayMessage ?? error.message}`);
    } finally {
      inFlight = false;
      if (pendingRefresh) {
        pendingRefresh = false;
        void refresh(true);
      } else if (!document.hidden) timer = setTimeout(() => {
        subscribeToChart();
        void refresh();
      }, 3_000);
    }
  }
  window.addEventListener("message", ({ origin, source, data }) => {
    if (origin !== location.origin || !source || source !== window.opener || data?.type !== calculationReportPublication
      || !isCalculationReportId(data.revision)) return;
    if (data.revision !== identity && !reportFollowsRevision(identity, data.revision)) {
      identity = data.revision;
      tag = undefined;
      notifiedRevision = undefined;
    }
    notifyRevision(data.revision);
  });
  if (typeof BroadcastChannel === "function") {
    const channel = new BroadcastChannel(calculationReportChannel);
    channel.onmessage = ({ data }) => {
      if (!isCalculationReportId(data?.revision)) return;
      if (reportFollowsRevision(identity, data.revision)) notifyRevision(data.revision);
      else subscribeToChart();
    };
  }
  function reconnect() {
    subscribeToChart();
    void refresh();
  }
  document.addEventListener("visibilitychange", reconnect);
  window.addEventListener("online", reconnect);
  subscribeToChart();
  void refresh(true);
}

loadCalculationReport();
