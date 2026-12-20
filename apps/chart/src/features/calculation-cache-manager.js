import { cacheSize, collectProjectCacheUsage } from "./project-cache-usage.js";
import { shortChartId } from "../ui/symbol-format.js";

const appCacheGroups = [
  ["Browser", "web", [
    ["browser-cache", "Browser cache", "Cached requests and responses for this site"],
    ["browser-storage", "Local storage", "Browser-only settings, alerts, and workspace state"],
    ["session-storage", "Session storage", "Temporary settings for this browser tab"],
    ["indexeddb", "IndexedDB", "Databases stored by this site"],
  ]],
  ["Project state", "server", [
    ["calculations", "Calculation cache", "Saved indicator results and calculation reports"],
    ["drawings", "Saved drawings", "Chart drawings and browser backups"],
    ["templates", "Indicator templates", "Saved indicator presets"],
    ["applied-settings", "Applied settings", "Restore Chart, indicator, drawing tool, news, notification and Real-time defaults"],
    ["preferences", "Workstation preferences", "Synced settings and dataset bookmarks"],
    ["error-journal", "Error log", "Recorded errors and queued diagnostics"],
    ["temporary", "Temporary FARAZ exports", "Scratch files from inactive export and update jobs"],
    ["response-captures", "FARAZ response captures", "Saved diagnostics from packet capture"],
    ["secret", "FARAZ session", "Saved sign-in used by this workstation"],
  ]],
];

const cacheDate = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

function cacheTimestamp(value) {
  if (value == null) return "Unavailable";
  const date = new Date(typeof value === "number" ? value * 1_000 : value);
  if (Number.isNaN(date.getTime())) return "Unavailable";
  const parts = Object.fromEntries(cacheDate.formatToParts(date).map(({ type, value }) => [type, value]));
  const timestamp = document.createElement("time");
  timestamp.className = "indicator-cache-timestamp";
  timestamp.dateTime = date.toISOString();
  const clock = document.createElement("span");
  clock.textContent = `${parts.hour}:${parts.minute}:${parts.second}`;
  timestamp.append(`${parts.year}/${parts.month}/${parts.day} `, clock);
  return timestamp;
}

export function cacheSavedAge(value, now = Date.now()) {
  const timestamp = typeof value === "number" ? value * 1_000 : Date.parse(value);
  if (!Number.isFinite(timestamp)) return "Unavailable";
  const seconds = Math.floor(Math.max(0, now - timestamp) / 1_000);
  const parts = [[Math.floor(seconds / 86400), "d"], [Math.floor(seconds / 3600) % 24, "h"],
    [Math.floor(seconds / 60) % 60, "m"], [seconds % 60, "s"]];
  const first = parts.findIndex(([count]) => count > 0);
  return `${parts.slice(first === -1 ? -1 : first).map(([count, unit]) => `${count}${unit}`).join("  ")} ago`;
}

function savedTimestamp(value) {
  const time = cacheTimestamp(value);
  if (typeof time === "string") return time;
  time.classList.add("indicator-cache-age");
  time.textContent = cacheSavedAge(time.dateTime);
  return time;
}

function resolution(seconds) {
  if (!seconds) return "—";
  if (seconds % 3_600 === 0) return `${seconds / 3_600}h`;
  if (seconds % 60 === 0) return `${seconds / 60}m`;
  return `${seconds}s`;
}

export function cacheManagerMarkup(icon) {
  return `<div id="indicatorCacheManager" class="modal-backdrop hidden">
    <section class="modal indicator-cache-dialog" role="dialog" aria-modal="true" aria-labelledby="indicatorCacheTitle">
      <header class="modal-title">
        <div class="transfer-heading"><span class="transfer-heading-icon">${icon("database", 16)}</span><strong id="indicatorCacheTitle">Project cache</strong></div>
        <button type="button" class="icon-btn modal-close" data-cache-action="close" aria-label="Close project cache">${icon("close", 15)}</button>
      </header>
      <div class="indicator-cache-toolbar">
        <div class="indicator-cache-scope" role="tablist" aria-label="Cache view">
          <button type="button" class="btn" role="tab" id="cacheAllTab" data-cache-action="all" aria-controls="cacheChartPanel" aria-selected="true">${icon("layers", 13)}All charts</button>
          <button type="button" class="btn" role="tab" id="cacheCurrentTab" data-cache-action="current" aria-controls="cacheChartPanel" aria-selected="false" tabindex="-1">${icon("chart", 13)}Current chart</button>
          <button type="button" class="btn" role="tab" id="cacheAppTab" data-cache-action="app" aria-controls="cacheClearModal" aria-selected="false" tabindex="-1">${icon("server", 13)}App cache</button>
        </div>
        <span data-cache-summary><span data-cache-count></span><span class="indicator-cache-total" data-cache-total></span></span>
      </div>
      <div class="indicator-cache-scroll" id="cacheChartPanel" role="tabpanel" aria-labelledby="cacheAllTab">
        <table class="indicator-cache-table" role="table" aria-label="Saved calculations">
          <thead role="rowgroup"><tr role="row">
            <th class="indicator-cache-pick" scope="col" role="columnheader">
              <label class="indicator-cache-pick-control">
                <input type="checkbox" data-cache-select-all aria-label="Select all displayed caches">
                <span class="indicator-cache-compact-label" aria-hidden="true">Select all</span>
              </label>
            </th>
            <th scope="col" role="columnheader">Cache name</th>
            <th class="indicator-cache-chart-id" scope="col" role="columnheader">Chart ID</th>
            <th class="indicator-cache-analysis" scope="col" role="columnheader">Analysis</th>
            <th class="indicator-cache-from" scope="col" role="columnheader">From</th>
            <th class="indicator-cache-to" scope="col" role="columnheader">To</th>
            <th class="indicator-cache-saved" scope="col" role="columnheader">Saved</th>
            <th class="indicator-cache-size" scope="col" role="columnheader">Size</th>
            <th class="indicator-cache-actions" scope="col" role="columnheader"><span class="indicator-cache-sr">Cache actions</span></th>
          </tr></thead>
          <tbody role="rowgroup"></tbody>
        </table>
        <p class="indicator-cache-empty" data-cache-message role="status"></p>
      </div>
      <div class="indicator-cache-scroll indicator-app-cache" id="cacheClearModal" role="tabpanel" aria-labelledby="cacheAppTab" hidden>
        <div class="indicator-app-cache-groups">
          ${appCacheGroups.map(([group, glyph, layers]) => `<fieldset><legend><span>${icon(glyph, 14)}${group}</span></legend>
            ${layers.map(([id, label, description]) => `<label class="indicator-app-cache-option">
              <input type="checkbox" data-app-cache-layer value="${id}">
              <span><strong>${label}</strong><small>${description}</small><small class="project-cache-usage" data-cache-usage="${id}"></small></span>
            </label>`).join("")}
          </fieldset>`).join("")}
          <p>Forex calendar <b data-cache-usage="forex-calendar"></b></p>
        </div>
        <p class="indicator-cache-empty" data-app-cache-message role="status"></p>
      </div>
      <footer class="indicator-cache-footer">
        <div class="indicator-cache-footer-content" data-chart-cache-actions>
          <div class="indicator-cache-footer-group">
            <button type="button" class="btn indicator-cache-delete" data-cache-action="delete" disabled>${icon("trash", 13)}Delete selected</button>
            <span data-cache-selected aria-live="polite"></span>
          </div>
        </div>
        <div class="indicator-cache-footer-content" data-app-cache-actions hidden>
          <span data-app-cache-selected aria-live="polite"></span>
          <button type="button" class="btn indicator-cache-delete" data-cache-action="clear-app" disabled>${icon("trash", 13)}Clear selected</button>
        </div>
        <div class="indicator-cache-confirm" hidden>
          <p data-cache-confirm-message></p>
          <button type="button" class="btn" data-cache-action="cancel-delete">Cancel</button>
          <button type="button" class="btn indicator-cache-delete" data-cache-action="confirm-delete">${icon("trash", 13)}<span data-cache-confirm-label>Delete</span></button>
        </div>
      </footer>
      <aside class="popover indicator-cache-detail" id="indicatorCacheDetail" role="tooltip" hidden></aside>
    </section>
  </div>`;
}

function cell(row, kind, compactLabel) {
  const td = row.insertCell();
  td.className = `indicator-cache-${kind}`;
  td.setAttribute("role", "cell");
  if (compactLabel) {
    const label = document.createElement("span");
    label.className = "indicator-cache-compact-label";
    label.setAttribute("aria-hidden", "true");
    label.textContent = compactLabel;
    td.append(label);
  }
  return td;
}

async function cacheRequest(url, options) {
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(20_000), ...options });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || `Cache request failed (HTTP ${response.status}).`);
  return result;
}

export function mountCalculationCacheManager({ root, icon, getChart, getActiveId, getBrokers, chartDetails, load, removed, clearApp, report, onScope }) {
  const find = selector => root.querySelector(selector);
  const action = name => find(`[data-cache-action="${name}"]`);
  const tableBody = find("tbody");
  const columnCount = find("thead tr").cells.length;
  const scroll = find(".indicator-cache-scroll");
  const detail = find("#indicatorCacheDetail");
  const status = find("[data-cache-message]");
  const selectAll = find("[data-cache-select-all]");
  const confirm = find(".indicator-cache-confirm");
  const selected = new Set();
  const appPanel = find("#cacheClearModal");
  const appInputs = [...appPanel.querySelectorAll("[data-app-cache-layer]")];
  const appStatus = find("[data-app-cache-message]");
  const tabs = ["all", "current", "app"].map(action);
  const checkedLayers = () => appInputs.filter(input => input.checked);
  const writes = new Map();
  let entries = [], brokers = [], opener, scope = "all", busy = false, revision = 0, anchor, hoverTimer, detailRevision = 0, confirmation, finishEdit;
  let activeRow;
  let ageTimer;

  function closeDetails() {
    clearTimeout(hoverTimer);
    detailRevision += 1;
    anchor?.removeAttribute("aria-describedby");
    anchor = null;
    detail.hidden = true;
  }

  function positionDetails() {
    if (detail.hidden || !anchor?.isConnected) return;
    const target = anchor.getBoundingClientRect();
    const viewport = scroll.getBoundingClientRect();
    if (target.bottom < viewport.top || target.top > viewport.bottom) return closeDetails();
    const dialog = find(".modal").getBoundingClientRect();
    const gap = 8;
    const margin = 10;
    const scale = detail.currentCSSZoom || 1;
    detail.style.maxHeight = `${(innerHeight - 2 * margin) / scale}px`;
    const { width, height } = detail.getBoundingClientRect();
    const maxLeft = innerWidth - width - margin;
    const onRight = dialog.right + gap;
    const onLeft = dialog.left - width - gap;
    const outside = onRight <= maxLeft ? onRight : onLeft >= margin ? onLeft : null;
    const left = Math.max(margin, outside ?? Math.min(target.left, maxLeft));

    let top;
    if (outside !== null) {
      top = Math.max(margin, Math.min(target.top, innerHeight - height - margin));
    } else {
      const roomBelow = innerHeight - margin - target.bottom - gap;
      const roomAbove = target.top - margin - gap;
      const placeBelow = roomBelow >= height || (roomAbove < height && roomBelow >= roomAbove);
      // A scrollable tooltip must leave the anchor available through pointer-up.
      const available = Math.max(0, placeBelow ? roomBelow : roomAbove);
      detail.style.maxHeight = `${available / scale}px`;
      const fittedHeight = detail.getBoundingClientRect().height;
      top = placeBelow ? target.bottom + gap : target.top - gap - fittedHeight;
    }
    detail.style.left = `${left / scale}px`;
    detail.style.top = `${top / scale}px`;
  }

  async function showDetails(button, entry) {
    if (busy || confirmation || finishEdit || scope === "app" || !button.isConnected) return;
    closeDetails();
    anchor = button;
    const token = detailRevision;
    const heading = document.createElement("header");
    const mark = document.createElement("span");
    mark.className = "indicator-cache-detail-icon";
    mark.innerHTML = icon("chart", 15);
    const title = document.createElement("div");
    const name = document.createElement("bdi");
    name.className = "indicator-cache-label";
    name.textContent = entry.name;
    const subtitle = document.createElement("small");
    subtitle.textContent = [entry.symbol, entry.broker].filter(Boolean).join(" · ");
    title.append(name, subtitle);
    heading.append(mark, title);
    const fields = document.createElement("dl");
    function add(label, value) {
      const term = document.createElement("dt"), description = document.createElement("dd");
      term.textContent = label;
      description.append(value);
      fields.append(term, description);
      return description;
    }
    add("Direction", entry.direction === "bearish" ? "Bearish" : "Bullish");
    add("Chart ID", shortChartId(entry.chartId)).title = entry.chartId || "";
    add("Analysis timeframe", resolution(entry.timeframe));
    add("Chart timeframe", resolution(entry.chartTimeframe));
    add("RAW timeframe", resolution(entry.rawTimeframeSeconds));
    add("From", cacheTimestamp(entry.from));
    add("To", cacheTimestamp(entry.to));
    add("Saved", savedTimestamp(entry.calculatedAt));
    add("Size on disk", cacheSize(entry.bytes));
    const realtime = add("Real-time Chart", entry.currentSourceFile ? "Loading…" : "Chart unavailable");
    const drawings = add("Saved drawings", entry.currentSourceFile ? "Loading…" : "Chart unavailable");
    const identity = document.createElement("footer");
    const idLabel = document.createElement("span");
    idLabel.textContent = "Cache ID";
    const id = document.createElement("code");
    id.textContent = entry.cacheId;
    identity.append(idLabel, id);
    detail.replaceChildren(heading, fields, identity);
    detail.hidden = false;
    button.setAttribute("aria-describedby", detail.id);
    positionDetails();
    if (!entry.currentSourceFile) return;
    try {
      const state = await chartDetails(entry);
      if (token !== detailRevision) return;
      realtime.textContent = state.realtime;
      drawings.textContent = state.drawings;
      positionDetails();
    } catch {
      if (token !== detailRevision) return;
      realtime.textContent = drawings.textContent = "Unavailable";
    }
  }

  function updateSelection() {
    selectAll.checked = entries.length > 0 && selected.size === entries.length;
    selectAll.indeterminate = selected.size > 0 && selected.size < entries.length;
    selectAll.disabled = busy || entries.length === 0;
    action("delete").disabled = busy || selected.size === 0;
    find("[data-cache-selected]").textContent = selected.size ? `${selected.size} selected` : "";
    const count = checkedLayers().length;
    action("clear-app").disabled = busy || count === 0;
    find("[data-app-cache-selected]").textContent = count ? `${count} selected` : "Select the items to clear";
  }

  function renderConfirmation(next = null) {
    confirmation = next;
    confirm.hidden = !next;
    find("[data-app-cache-actions]").hidden = Boolean(next) || scope !== "app";
    find("[data-chart-cache-actions]").hidden = Boolean(next) || scope === "app";
    scroll.inert = Boolean(next) || busy;
    appPanel.inert = Boolean(next) || busy;
  }

  function editName(entry, button, label, feedback) {
    finishEdit?.();
    closeDetails();
    const input = document.createElement("input");
    input.type = "text";
    input.dir = "auto";
    input.maxLength = 96;
    input.className = "indicator-cache-name-input";
    input.setAttribute("aria-label", "Cache name");
    input.setAttribute("aria-describedby", feedback.id);
    input.value = entry.name;
    button.hidden = true;
    button.after(input);
    let timer, composing = false, sent = entry.name;

    function save() {
      clearTimeout(timer);
      const name = input.value.trim().normalize("NFC");
      if (!name || name === sent) return;
      sent = name;
      feedback.textContent = "Saving…";
      feedback.dataset.state = "saving";
      const task = (writes.get(entry.cacheId) || Promise.resolve()).then(async () => {
        const result = await cacheRequest("/api/reactions/caches", {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cacheId: entry.cacheId, name }),
        });
        entry.name = result.name;
        label.textContent = result.name;
        button.setAttribute("aria-label", `Rename ${result.name}`);
        if (sent !== name) return;
        if (!composing && input.value.trim().normalize("NFC") === name) input.value = sent = result.name;
        feedback.textContent = "Name saved";
        feedback.dataset.state = "saved";
      }).catch(error => {
        if (sent !== name) return;
        sent = entry.name;
        feedback.textContent = error.message;
        feedback.dataset.state = "error";
      });
      writes.set(entry.cacheId, task);
      void task.then(() => { if (writes.get(entry.cacheId) === task) writes.delete(entry.cacheId); });
    }

    function finish({ cancel = false, focus = false } = {}) {
      if (finishEdit !== finish) return;
      finishEdit = null;
      clearTimeout(timer);
      if (!cancel) save();
      input.remove();
      button.hidden = false;
      if (focus) button.focus();
    }

    function schedule() {
      clearTimeout(timer);
      timer = setTimeout(save, 500);
    }
    finishEdit = finish;
    input.addEventListener("input", event => { if (!composing && !event.isComposing) schedule(); });
    input.addEventListener("compositionstart", () => { composing = true; clearTimeout(timer); });
    input.addEventListener("compositionend", () => { composing = false; schedule(); });
    input.addEventListener("blur", () => finish());
    input.addEventListener("keydown", event => {
      if (composing || event.isComposing || !["Enter", "Escape"].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      finish({ cancel: event.key === "Escape", focus: true });
    });
    input.focus();
    input.select();
  }

  function bindDetails(button, entry) {
    button.onpointerenter = event => {
      if (event.pointerType === "touch") return;
      clearTimeout(hoverTimer);
      hoverTimer = setTimeout(() => void showDetails(button, entry), 130);
    };
    button.onpointerleave = () => {
      clearTimeout(hoverTimer);
      if (anchor === button && document.activeElement !== button) hoverTimer = setTimeout(closeDetails, 160);
    };
    button.onfocus = () => void showDetails(button, entry);
    button.onblur = () => { if (anchor === button) closeDetails(); };
  }

  function drawEntry(entry) {
    const id = entry.cacheId;
    const row = tableBody.insertRow();
    row.dataset.cacheEntry = id;
    row.setAttribute("role", "row");
    const pick = document.createElement("input");
    pick.type = "checkbox";
    pick.checked = selected.has(id);
    pick.setAttribute("aria-label", `Select ${entry.symbol} cache ${id.slice(0, 8)}`);
    pick.onchange = () => {
      if (pick.checked) selected.add(id);
      else selected.delete(id);
      updateSelection();
    };
    const pickControl = document.createElement("label");
    pickControl.className = "indicator-cache-pick-control";
    pickControl.append(pick);
    cell(row, "pick").append(pickControl);
    const identity = cell(row, "identity");
    const name = document.createElement("button");
    name.className = "indicator-cache-name";
    name.type = "button";
    name.setAttribute("aria-label", `Rename ${entry.name}`);
    const label = document.createElement("bdi");
    label.className = "indicator-cache-label";
    label.textContent = entry.name;
    name.innerHTML = icon("edit", 12);
    name.prepend(label);
    bindDetails(name, entry);
    const identityLine = document.createElement("div");
    identityLine.className = "indicator-cache-identity-line";
    const symbol = document.createElement("bdi");
    symbol.className = "indicator-cache-subtitle";
    symbol.textContent = [entry.symbol, scope === "current" ? entry.broker : null].filter(Boolean).join(" · ");
    const loaded = document.createElement("span");
    loaded.className = "indicator-cache-loaded";
    loaded.hidden = true;
    loaded.innerHTML = icon("check", 11);
    loaded.append("Loaded");
    identityLine.append(name, loaded);
    const feedback = document.createElement("small");
    feedback.setAttribute("role", "status");
    feedback.id = `cache-name-status-${id}`;
    feedback.className = "indicator-cache-name-status";
    name.onclick = () => editName(entry, name, label, feedback);
    identity.append(identityLine, symbol, feedback);
    const chartIdentity = cell(row, "chart-id", "Chart ID");
    const chartIdValue = document.createElement("span");
    chartIdValue.textContent = shortChartId(entry.chartId);
    chartIdentity.append(chartIdValue);
    chartIdentity.title = entry.chartId || "";
    const analysis = cell(row, "analysis", "Analysis");
    const metrics = document.createElement("div");
    metrics.className = "indicator-cache-metrics";
    const timeframe = document.createElement("span");
    timeframe.className = "indicator-cache-timeframe";
    timeframe.textContent = resolution(entry.timeframe);
    const direction = document.createElement("span");
    direction.className = "indicator-cache-direction";
    direction.dataset.cacheDirection = entry.direction;
    direction.textContent = entry.direction === "bearish" ? "Bearish" : "Bullish";
    metrics.append(direction, timeframe);
    analysis.append(metrics);
    cell(row, "from", "From").append(cacheTimestamp(entry.from));
    cell(row, "to", "To").append(cacheTimestamp(entry.to));
    cell(row, "saved", "Saved").append(savedTimestamp(entry.calculatedAt));
    const size = cell(row, "size", "Size");
    size.append(cacheSize(entry.bytes));
    if (Number.isFinite(entry.bytes)) size.title = `${entry.bytes.toLocaleString("en")} bytes`;
    const loadButton = document.createElement("button");
    loadButton.type = "button";
    loadButton.className = "icon-btn indicator-cache-load";
    loadButton.dataset.cacheLoad = id;
    loadButton.innerHTML = icon("download", 15);
    loadButton.title = "Load cache";
    loadButton.setAttribute("aria-label", `Load ${entry.symbol} cache ${id.slice(0, 8)}`);
    loadButton.disabled = !entry.currentSourceFile;
    if (loadButton.disabled) loadButton.title = "The linked chart is unavailable";
    loadButton.onclick = () => void run(async () => {
      await load(entry);
      close(true, true);
    });
    const detailsButton = document.createElement("button");
    detailsButton.type = "button";
    detailsButton.className = "icon-btn";
    detailsButton.innerHTML = icon("infoCircle", 15);
    detailsButton.setAttribute("aria-label", `Details for ${entry.symbol} cache ${id.slice(0, 8)}`);
    detailsButton.onclick = () => void showDetails(detailsButton, entry);
    bindDetails(detailsButton, entry);
    const actions = document.createElement("div");
    actions.className = "indicator-cache-row-actions";
    actions.append(detailsButton, loadButton);
    cell(row, "actions").append(actions);
  }

  function updateActive() {
    if (root.classList.contains("hidden") || scope === "app") return;
    const id = getActiveId();
    if (activeRow?.dataset.cacheEntry === id) return;
    if (activeRow) {
      activeRow.removeAttribute("aria-current");
      activeRow.querySelector(".indicator-cache-loaded").hidden = true;
    }
    activeRow = id ? tableBody.querySelector(`[data-cache-entry="${CSS.escape(id)}"]`) : null;
    if (activeRow) {
      activeRow.setAttribute("aria-current", "true");
      activeRow.querySelector(".indicator-cache-loaded").hidden = false;
    }
  }

  function draw() {
    closeDetails();
    tableBody.replaceChildren();
    activeRow = null;
    if (scope === "all") {
      const groups = new Map(brokers.map(broker => [broker, []]));
      for (const entry of entries) {
        const broker = entry.broker || "Unknown broker";
        if (!groups.has(broker)) groups.set(broker, []);
        groups.get(broker).push(entry);
      }
      for (const [broker, records] of [...groups].sort(([a, first], [b, second]) =>
        Number(Boolean(second.length)) - Number(Boolean(first.length)) || a.localeCompare(b))) {
        const row = tableBody.insertRow();
        row.className = "indicator-cache-broker";
        row.setAttribute("role", "row");
        const header = document.createElement("th");
        header.colSpan = columnCount;
        header.scope = "row";
        header.setAttribute("role", "rowheader");
        const content = document.createElement("div");
        content.innerHTML = icon("folder", 14);
        const name = document.createElement("bdi");
        name.textContent = broker;
        const count = document.createElement("span");
        count.textContent = `${records.length} ${records.length === 1 ? "cache" : "caches"} · ${cacheSize(records.reduce((sum, record) => sum + record.bytes, 0))}`;
        content.append(name, count);
        header.append(content);
        row.append(header);
        for (const entry of records) drawEntry(entry);
      }
    } else {
      for (const entry of entries) drawEntry(entry);
    }
    updateActive();
    const visible = new Set(entries.map(entry => entry.cacheId));
    for (const id of selected) if (!visible.has(id)) selected.delete(id);
    updateSelection();
    find("[data-cache-count]").textContent = `${entries.length} ${entries.length === 1 ? "cache" : "caches"}`;
    find("[data-cache-total]").textContent = cacheSize(entries.reduce((sum, entry) => sum + entry.bytes, 0));
  }

  async function refreshAppUsage() {
    const token = ++revision;
    const labels = [...appPanel.querySelectorAll("[data-cache-usage]")];
    for (const label of labels) label.textContent = "Measuring…";
    const layers = await collectProjectCacheUsage(async () => (await cacheRequest("/api/app-cache/usage")).layers,
      (layer, error) => report?.("CACHE_USAGE_UNAVAILABLE", error, { layer }));
    if (token !== revision || scope !== "app") return;
    for (const label of labels) {
      const usage = layers[label.dataset.cacheUsage];
      if (!usage) { label.textContent = "Usage unavailable"; continue; }
      const unit = usage.unit || "file";
      const count = `${usage.files} ${usage.files === 1 ? unit : unit === "entry" ? "entries" : unit + "s"}`;
      const size = (usage.partial ? "≥ " : usage.estimated ? "≈ " : "") + cacheSize(usage.bytes);
      label.textContent = [usage.partial && !usage.files && !usage.unit ? "Server count unavailable" : count,
        usage.copies && `${usage.copies} browser ${usage.copies === 1 ? "copy" : "copies"}`, size,
        label.dataset.cacheUsage === "browser-cache" && "HTTP cache size unavailable"].filter(Boolean).join(" · ");
      label.title = usage.note || (Number.isFinite(usage.bytes) ? `${usage.bytes.toLocaleString("en")} bytes` : "");
    }
  }

  async function refresh() {
    const token = ++revision;
    status.textContent = "Loading saved calculations…";
    const chart = getChart();
    action("current").disabled = !chart?.chartId;
    if (scope === "current" && !chart?.chartId) {
      status.textContent = "Open a chart to see its saved calculations.";
      return;
    }
    const query = scope === "current" ? `?chartId=${encodeURIComponent(chart.chartId)}` : "";
    try {
      await Promise.all(writes.values());
      if (token !== revision) return;
      const result = await cacheRequest(`/api/reactions/caches${query}`);
      if (token !== revision) return;
      entries = result.entries;
      brokers = [...new Set([...(result.brokers || []), ...getBrokers()].filter(Boolean))];
      draw();
      status.textContent = entries.length ? "" : "No saved calculations in this view.";
    } catch (error) {
      if (token !== revision) return;
      status.textContent = error.message;
    }
  }

  async function run(operation) {
    if (busy) return;
    finishEdit?.();
    busy = true;
    updateSelection();
    closeDetails();
    renderConfirmation();
    try {
      await operation();
    } catch (error) {
      (scope === "app" ? appStatus : status).textContent = error.message;
    } finally {
      busy = false;
      renderConfirmation();
      updateSelection();
    }
  }

  function close(restoreFocus = true, force = false) {
    if (busy && !force) return;
    finishEdit?.();
    revision += 1;
    closeDetails();
    clearInterval(ageTimer);
    root.classList.add("hidden");
    onScope?.(null);
    renderConfirmation();
    if (restoreFocus) opener?.focus();
  }

  function setScope(value) {
    finishEdit?.();
    scope = value;
    onScope?.(scope);
    revision += 1;
    selected.clear();
    entries = [];
    brokers = [];
    action("current").disabled = !getChart()?.chartId;
    for (const tab of tabs) {
      const current = tab.dataset.cacheAction === scope;
      tab.setAttribute("aria-selected", String(current));
      tab.tabIndex = current ? 0 : -1;
    }
    renderConfirmation();
    appPanel.hidden = scope !== "app";
    scroll.hidden = scope === "app";
    scroll.setAttribute("aria-labelledby", action(scope).id);
    find("[data-cache-summary]").hidden = scope === "app";
    draw();
    if (scope === "app") return refreshAppUsage();
    return refresh();
  }

  for (const tab of tabs) tab.onclick = () => { if (!busy) void setScope(tab.dataset.cacheAction); };
  for (const input of appInputs) input.onchange = updateSelection;
  action("close").onclick = () => close();
  root.onclick = event => { if (event.target === root) close(); };
  selectAll.onchange = () => {
    selected.clear();
    if (selectAll.checked) for (const entry of entries) selected.add(entry.cacheId);
    for (const input of tableBody.querySelectorAll('input[type="checkbox"]')) input.checked = selectAll.checked;
    updateSelection();
  };
  function requestConfirmation(kind, label) {
    closeDetails();
    find("[data-cache-confirm-label]").textContent = kind === "app" ? "Clear" : "Delete";
    find("[data-cache-confirm-message]").textContent = label;
    renderConfirmation(kind);
    action("cancel-delete").focus();
  }
  action("delete").onclick = () => {
    requestConfirmation("calculations", `Delete ${selected.size} ${selected.size === 1 ? "calculation cache" : "calculation caches"}?`);
  };
  action("clear-app").onclick = () => {
    const labels = checkedLayers().map(input => input.nextElementSibling.querySelector("strong").textContent);
    requestConfirmation("app", `Clear ${labels.join(", ")}?`);
  };
  action("cancel-delete").onclick = () => {
    const previous = confirmation;
    renderConfirmation();
    action(previous === "app" ? "clear-app" : "delete").focus();
  };
  action("confirm-delete").onclick = () => {
    const previous = confirmation;
    if (!previous) return;
    void run(async () => {
      if (previous === "app") {
        const inputs = checkedLayers();
        appStatus.textContent = "Clearing selected items…";
        const results = await clearApp(inputs.map(input => input.value));
        const complete = results.filter(result => result.ok);
        for (const input of inputs) if (complete.some(result => result.id === input.value)) input.checked = false;
        appStatus.replaceChildren(...results.map(result => {
          const item = document.createElement("span");
          const label = inputs.find(input => input.value === result.id).nextElementSibling.querySelector("strong");
          item.textContent = `${label.textContent} · ${result.message}`;
          item.dataset.state = result.ok ? "success" : "error";
          return item;
        }));
        appPanel.scrollTop = appPanel.scrollHeight;
        await refreshAppUsage();
        action("app").focus();
        return;
      }
      const ids = [...selected];
      await cacheRequest("/api/reactions/caches", {
        method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }),
      });
      removed(ids);
      selected.clear();
      await refresh();
      action(scope).focus();
    });
  };
  document.addEventListener("keydown", event => {
    if (root.classList.contains("hidden")) return;
    if (event.key === "Escape") {
      event.preventDefault();
      if (confirmation) action("cancel-delete").click();
      else if (!detail.hidden) closeDetails();
      else close();
    }
    const index = tabs.indexOf(document.activeElement);
    if (index >= 0 && !busy && ["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      const available = tabs.filter(tab => !tab.disabled);
      const offset = available.indexOf(tabs[index]);
      const next = event.key === "Home" ? 0 : event.key === "End" ? available.length - 1
        : (offset + (event.key === "ArrowRight" ? 1 : -1) + available.length) % available.length;
      available[next].click();
      available[next].focus();
    }
    if (event.key !== "Tab") return;
    const items = [...root.querySelectorAll("button:enabled:not([tabindex='-1']), input:enabled")]
      .filter(node => node.getClientRects().length && !node.closest("[inert]"));
    if (!items.length) return;
    if (event.shiftKey && document.activeElement === items[0]) {
      event.preventDefault();
      items.at(-1).focus();
    } else if (!event.shiftKey && document.activeElement === items.at(-1)) {
      event.preventDefault();
      items[0].focus();
    }
  });
  detail.onpointerenter = () => clearTimeout(hoverTimer);
  detail.onpointerleave = () => { if (document.activeElement !== anchor) closeDetails(); };
  scroll.addEventListener("scroll", positionDetails, { passive: true });
  window.addEventListener("resize", positionDetails, { passive: true });
  return {
    updateActive,
    open(trigger, requestedScope = "all") {
      opener = trigger;
      for (const input of appInputs) input.checked = false;
      appStatus.textContent = "";
      clearInterval(ageTimer);
      ageTimer = setInterval(() => {
        const now = Date.now();
        for (const time of root.querySelectorAll(".indicator-cache-age")) time.textContent = cacheSavedAge(time.dateTime, now);
      }, 1_000);
      root.classList.remove("hidden");
      const initial = requestedScope === "current" && !getChart()?.chartId ? "all" : requestedScope;
      void setScope(initial);
      action(initial).focus();
    },
  };
}
