import { icon } from "../../ui/icons.js";
import { mountWorkspaceHeader, restoreWorkspaceHeader } from "../../ui/workspace-state.js";
import { dismissDialogOnBackdrop } from "../../ui/popover.js";
import {
  ALERT_BEHAVIORS, ALERT_GROUPS, alertStepLabel, alertStepSummary,
  DEFAULT_ALERT_SECONDS, MAX_ALERT_SECONDS, MAX_ALERT_MESSAGE, normalizeAlertRule, normalizeAlertStep,
} from "./rules.js";
import { ALERT_TONES, createAlertSound } from "./sound.js";
import { createAlertHistory } from "./history.js";
import { createAlertAnnouncements } from "./announcements.js";
import { formatSymbolWithBroker, formatTehranTimestamp, shortChartId } from "../../ui/symbol-format.js";
import { sortRawInventory } from "../raw-inventory.js";

const STORAGE_KEY = "qg:alert-rules:v1";
function editorStep(step) {
  if (Array.isArray(step)) return { legacy: [...step] };
  return { behavior: "", action: "", direction: "", verdict: "", family: "", number: 0, na: "", changeTo: "", ...step };
}

const directionOptions = '<option value="bullish">Bullish</option><option value="bearish">Bearish</option>';
const behaviorOptions = [...ALERT_GROUPS].map(([group, behaviors]) => `<optgroup label="${group}">${behaviors.map(value =>
  `<option value="${value}">${ALERT_BEHAVIORS.get(value).label}</option>`).join("")}</optgroup>`).join("");
const ruleStates = [["all", "All"], ["enabled", "Enabled"], ["triggered", "Triggered"], ["disabled", "Disabled"]];
const editorTabs = ["General", "Rules", "Notifications"];
const channels = [
  ["Desktop", "desktop", "desktop"], ["Alarm", "ringingBell", "sound"], ["Telegram", "telegram"],
  ["Email", "mail"], ["SMS", "mobile"], ["Voice", "phone"],
];
const resolution = seconds => seconds % 3600 === 0 ? seconds / 3600 + "h" : seconds % 60 === 0 ? seconds / 60 + "m" : seconds + "s";

function uniqueCopyName(name, rules) {
  const source = name.replace(/ - copy(?: \d+)?$/i, "");
  const names = new Set(rules.map(rule => rule.name.toLowerCase()));
  let candidate = `${source} - copy`;
  for (let suffix = 2; names.has(candidate.toLowerCase()); suffix += 1) candidate = `${source} - copy ${suffix}`;
  return candidate;
}

function readRules(window) {
  try {
    const value = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(value) ? value.map(normalizeAlertRule).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export function mountAlerts({ root, headerRoot, toast, createId, formatTime, preferences, notificationSettings = () => ({}) }) {
  const document = root.ownerDocument;
  const window = document.defaultView;
  const history = createAlertHistory(window);
  const sound = createAlertSound(window, renderDelivery);
  let rules = readRules(window);
  let draft;
  let editing = false;
  let visible = false;
  let stateFilter = "all";
  let renderedKey = "";
  let logRuleId = null, deleteRuleId = null;
  let dialogReturnFocus = null;
  let charts = [], caches = [], catalogReady = false, editorTab = 0, editorRevision = 0;
  let statuses = {}, eventCursor = null, polling = false;

  const view = document.createElement("section");
  view.className = "alert-workspace";
  view.setAttribute("aria-labelledby", "alertWorkspaceTitle");
  view.hidden = true;
  view.innerHTML = `
    <header class="alert-workspace-header">
      <span class="alert-title-icon">${icon("bell", 18)}</span>
      <h1 id="alertWorkspaceTitle">Advanced Alert</h1>
    </header>
    <div class="alert-scroll">
      <div class="alert-dashboard">
        <div class="alert-dashboard-head">
          <div class="alert-state-tabs" role="group" aria-label="Filter rules by state">
            ${ruleStates.map(([value, name]) => `<button type="button" data-state-filter="${value}" aria-pressed="${value === "all"}">${value === "all" ? "" : `<span class="alert-state-dot" data-state="${value}" aria-hidden="true"></span>`}${name}</button>`).join("")}
          </div>
          <div class="alert-actions"><button type="button" class="btn" data-action="stop-sound" hidden>Stop sound</button><button class="btn primary alert-create" data-action="new" type="button" aria-haspopup="dialog">${icon("plus", 14)} New rule</button></div>
        </div>
        <section class="alert-stats" aria-label="Rule totals">
          ${[["all", "Rules"], ...ruleStates.slice(1)].map(([value, name]) => `<div class="alert-stat" data-state="${value}"><span>${name}</span><strong data-count="${value}">0</strong></div>`).join("")}
        </section>
        <div class="alert-filterbar">
          <label class="alert-search">${icon("search", 16)}<input type="search" data-rule-search placeholder="Search rules" aria-label="Search rules" autocomplete="off"></label>
          <span class="alert-results-count" data-results-count role="status"></span>
        </div>
        <section class="alert-rules" aria-label="Alert rules"><div class="alert-rule-list" role="list" data-rule-list></div></section>
      </div>
    </div>
    <dialog class="alert-dialog alert-editor-dialog" aria-labelledby="alertEditorTitle">
      <header class="alert-dialog-header">
        <span class="alert-dialog-icon">${icon("account_tree", 21)}</span>
        <h2 id="alertEditorTitle">New rule</h2>
        <button class="icon-btn" type="button" data-action="cancel" aria-label="Close rule editor">${icon("close", 18)}</button>
      </header>
      <form data-editor novalidate>
        <div class="alert-editor-shell">
          <nav class="alert-editor-tabs" aria-label="Rule settings">
            ${editorTabs.map((name, index) => `<button type="button" data-editor-tab="${index}" aria-current="${index === 0 ? "step" : "false"}"><span>${index + 1}</span>${name}</button>`).join("")}
          </nav>
          <div class="alert-dialog-body alert-editor-body">
            <section data-editor-panel="0">
            <h3>General settings</h3>
            <div class="alert-form-intro">
              <label class="alert-field">Rule name<input name="ruleName" required autocomplete="off" placeholder="rule-1"></label>
              <label class="alert-toggle"><span>Rule enabled</span><span class="master-switch"><input name="enabled" type="checkbox" role="switch"><span aria-hidden="true"></span></span></label>
            </div>
            <div class="alert-scope-fields">
              <div class="alert-field">Chart
                <details class="alert-scope-picker" data-picker="chart"><summary aria-label="Select chart"><span data-picker-value></span>${icon("chevron", 14)}</summary><div class="alert-picker-options" data-picker-options></div></details>
              </div>
              <label class="alert-field">Analysis timeframe<select name="timeframe" required></select></label>
              <div class="alert-field">Project cache
                <details class="alert-scope-picker" data-picker="cache"><summary aria-label="Select project cache"><span data-picker-value></span>${icon("chevron", 14)}</summary><div class="alert-picker-options" data-picker-options></div></details>
              </div>
            </div>
            <p class="alert-scope-note" data-scope-note role="status"></p>
            </section>
            <section data-editor-panel="1" hidden>
            <section class="alert-form-section" aria-labelledby="alertSequenceTitle">
              <div class="alert-section-heading"><h3 id="alertSequenceTitle">Behavior sequence</h3><span data-step-count></span></div>
              <ol class="alert-steps" data-steps></ol>
              <button type="button" class="btn" data-action="add-step">${icon("plus", 15)} Add step</button>
            </section>
            </section>
            <section data-editor-panel="2" hidden>
            <section class="alert-notification-section" aria-labelledby="alertChannelsTitle">
              <h3 id="alertChannelsTitle">Delivery channels</h3>
              <div class="alert-notification-channels">
                ${channels.map(([label, glyph, name]) => `<label class="alert-notification-channel"><span class="alert-channel-icon">${icon(glyph, 18)}</span><span>${label}</span><input type="checkbox" ${name ? `name="${name}"` : 'disabled title="Unavailable"'}></label>`).join("")}
              </div>
              <div class="alert-desktop-permission" data-desktop-permission hidden>
                <span data-desktop-status></span><button type="button" class="btn" data-action="notifications">Allow desktop notifications</button>
              </div>
            </section>
            <section class="alert-notification-section alert-sound" aria-labelledby="alertSoundTitle">
              <h3 id="alertSoundTitle">Alarm playback</h3>
              <div class="alert-sound-controls">
                <label class="alert-field">Alarm sound<select name="tone">${Object.entries(ALERT_TONES).map(([id, name]) => `<option value="${id}">${name}</option>`).join("")}</select></label>
                <label class="alert-field">Playback<select name="playback"><option value="timed">Timed</option><option value="unlimited">Unlimited</option></select></label>
                <label class="alert-field alert-duration">Duration in seconds<input required name="seconds" type="number" min="1" max="${MAX_ALERT_SECONDS}" step="1"></label>
                <button type="button" class="btn" data-action="test-sound"></button>
              </div>
            </section>
            <section class="alert-notification-section">
              <label class="alert-field">Message<textarea name="message" rows="4" dir="auto" maxlength="${MAX_ALERT_MESSAGE}" placeholder="Add a note to the triggered alert"></textarea></label>
              <p class="alert-notification-note">Shown on the chart until you dismiss the alert.</p>
            </section>
            </section>
            <p class="alert-error" data-form-error role="alert" hidden></p>
          </div>
        </div>
        <footer class="alert-dialog-footer">
          <button class="btn" data-action="cancel" type="button">Cancel</button><div class="alert-footer-nav"><button class="btn" data-action="previous" type="button">Previous</button><button class="btn primary" data-action="next" type="button">Next</button><button class="btn primary" data-save-rule type="submit" hidden>Save rule</button></div>
        </footer>
      </form>
    </dialog>
    <dialog class="alert-dialog alert-log-dialog" aria-labelledby="alertLogTitle">
      <header class="alert-dialog-header">
        <span class="alert-dialog-icon">${icon("history", 21)}</span>
        <div><h2 id="alertLogTitle">Rule log</h2><p data-log-name></p></div>
        <button class="icon-btn" type="button" data-action="close-log" aria-label="Close rule log">${icon("close", 18)}</button>
      </header>
      <div class="alert-dialog-body alert-log-body">
        <div class="alert-log-overview"><strong data-log-count></strong><span>Latest first · Tehran time</span></div>
        <p class="alert-error" data-log-error role="status" hidden>Some triggers could not be saved in this browser.</p>
        <ol class="alert-log-list" data-log-list></ol>
      </div>
    </dialog>`;
  root.append(view);
  const find = selector => view.querySelector(selector);
  const header = find(".alert-workspace-header");
  const editor = find(".alert-editor-dialog");
  const logDialog = find(".alert-log-dialog");
  const form = find("[data-editor]");
  const fields = form.elements;
  const steps = find("[data-steps]");
  const announcements = createAlertAnnouncements({ root, history, sound, onSoundChange: renderDelivery });

  function renderDelivery() {
    find('[data-action="stop-sound"]').hidden = !announcements.isPlaying();
    const previewing = sound.isPlaying();
    find('[data-action="test-sound"]').innerHTML = previewing ? `${icon("stop", 15)} Stop preview` : `${icon("play", 15)} Preview sound`;
    const button = find('[data-action="notifications"]');
    const permission = window.Notification?.permission;
    find("[data-desktop-permission]").hidden = !fields.desktop.checked || permission === "granted";
    button.hidden = permission !== "default";
    find("[data-desktop-status]").textContent = permission === "denied" ? "Desktop notifications are blocked in your browser."
      : permission === "default" ? "Desktop delivery requires browser permission." : "Desktop notifications are unavailable in this browser.";
  }

  function renderRules() {
    const list = find("[data-rule-list]");
    const query = find("[data-rule-search]").value.trim().toLowerCase();
    const { notifySystem = true, notifySound = true } = notificationSettings();
    const rows = rules.map(rule => {
      const log = history.forRule(rule.id);
      const last = log[0];
      const monitoring = rule.scope ? statuses[rule.scope.cacheId] : null;
      const triggered = log.some(entry => !Number.isSafeInteger(rule.activatedAt) ||
        (Number.isSafeInteger(entry.activatedAt) ? entry.activatedAt === rule.activatedAt
          : entry.time > Math.floor(rule.activatedAt / 1000)));
      return { rule, monitoring, triggered, runs: log.length, lastTime: last ? formatTehranTimestamp(last.time) : "" };
    });
    const counts = { all: rows.length, enabled: rows.filter(({ rule }) => rule.enabled).length,
      triggered: rows.filter(({ triggered }) => triggered).length, disabled: rows.filter(({ rule }) => !rule.enabled).length };
    for (const [value, count] of Object.entries(counts)) find(`[data-count="${value}"]`).textContent = count;
    const visibleRows = rows.filter(({ rule, triggered }) => {
      const stateMatches = stateFilter === "all" || (stateFilter === "enabled" && rule.enabled) ||
        (stateFilter === "disabled" && !rule.enabled) || (stateFilter === "triggered" && triggered);
      return stateMatches && (!query || [rule.name, ...Object.values(rule.scope || {}), shortChartId(rule.scope?.chartId)].join(" ").toLowerCase().includes(query));
    });
    const resultsCount = find("[data-results-count]");
    const resultsText = `${visibleRows.length} shown · ${visibleRows.filter(({ rule }) => !rule.enabled).length} disabled`;
    if (resultsCount.textContent !== resultsText) resultsCount.textContent = resultsText;
    for (const button of view.querySelectorAll("[data-state-filter]")) button.setAttribute("aria-pressed", String(button.dataset.stateFilter === stateFilter));
    if (deleteRuleId && !visibleRows.some(({ rule }) => rule.id === deleteRuleId)) deleteRuleId = null;
    const key = JSON.stringify([visibleRows, notifySystem, notifySound, rules.length, deleteRuleId]);
    if (renderedKey === key) return;
    renderedKey = key;
    const focused = list.contains(document.activeElement) ? document.activeElement.dataset.focusKey : null;
    if (!visibleRows.length) {
      list.innerHTML = `<div class="alert-list-empty"><span class="alert-empty-icon">${icon("bell", 22)}</span><strong>${rules.length ? "No matching rules" : "No alert rules yet"}</strong><p>${rules.length ? "Adjust the search or filters." : "Create a rule to monitor indicator behaviors."}</p></div>`;
      if (focused) find(`[data-state-filter="${stateFilter}"]`).focus({ preventScroll: true });
      return;
    }
    list.replaceChildren(...visibleRows.map(({ rule, monitoring, triggered, runs, lastTime }) => {
      const row = document.createElement("article");
      row.setAttribute("role", "listitem");
      row.className = "alert-rule-row";
      row.dataset.ruleId = rule.id;
      const state = !rule.enabled ? "disabled" : triggered ? "triggered" : "enabled";
      const confirming = deleteRuleId === rule.id;
      row.dataset.state = state;
      row.innerHTML = `<label class="master-switch alert-rule-switch"><input type="checkbox" role="switch" data-rule-toggle><span aria-hidden="true"></span></label>
        <div class="alert-rule-identity"><strong class="alert-rule-name"></strong><div class="alert-rule-tags"><span>${rule.steps.length} ${rule.steps.length === 1 ? "step" : "steps"}</span><span>${runs} ${runs === 1 ? "trigger" : "triggers"}</span></div></div>
        <div class="alert-rule-summary"><ol class="alert-rule-step-list" aria-label="Rule steps"></ol><div class="alert-rule-channels"></div></div>
        <div class="alert-rule-status"><span class="alert-cell-caption">State</span><strong class="alert-rule-state" data-state="${state}"><span class="alert-state-dot" data-state="${state}" aria-hidden="true"></span>${ruleStates.find(([value]) => value === state)[1]}</strong><small class="alert-rule-progress" data-monitor-message></small></div>
        <div class="alert-rule-last"><span class="alert-cell-caption">Last trigger</span><strong data-last-trigger></strong></div>
        <div class="alert-rule-actions" role="group" aria-label="Rule actions">
          ${[["log", "Rule log", "history"], ["edit", "Edit rule", "edit"], ["duplicate", "Duplicate rule", "copy"]].map(([action, name, glyph]) => `<button type="button" class="icon-btn" data-action="${action}" title="${name}" ${action === "duplicate" ? "" : 'aria-haspopup="dialog"'}>${icon(glyph, 16)}</button>`).join("")}
          <button type="button" class="icon-btn ${confirming ? "alert-delete-confirm" : "danger"}" data-action="delete" title="${confirming ? "Confirm delete" : "Delete rule"}">${icon(confirming ? "check" : "trash", 16)}</button>
        </div>`;
      row.querySelector(".alert-rule-name").textContent = rule.name;
      row.querySelector(".alert-rule-name").title = rule.name;
      const toggle = row.querySelector("[data-rule-toggle]");
      toggle.checked = rule.enabled;
      toggle.setAttribute("aria-label", `Enable ${rule.name}`);
      toggle.dataset.focusKey = `${rule.id}:toggle`;
      for (const button of row.querySelectorAll("[data-action]")) {
        button.dataset.focusKey = `${rule.id}:${button.dataset.action}`;
        button.setAttribute("aria-label", `${button.title}: ${rule.name}`);
      }
      const sequence = row.querySelector(".alert-rule-step-list");
      for (const [index, step] of rule.steps.entries()) {
        const line = document.createElement("li");
        if (index) {
          const operator = document.createElement("small");
          operator.className = "alert-rule-step-operator";
          operator.textContent = rule.operators?.[index - 1] ?? "AND";
          line.append(operator);
        }
        const label = document.createElement("span");
        label.textContent = alertStepSummary(step);
        line.append(label);
        sequence.append(line);
      }
      row.querySelector("[data-monitor-message]").textContent = rule.enabled ? (!rule.scope ? "Needs setup" : monitoring || "Starting…") : "";
      row.querySelector(".alert-rule-channels").innerHTML = [
        notifySystem && rule.desktop !== false && `<span>${icon("desktop", 13)} Desktop</span>`,
        rule.sound && notifySound && `<span>${icon("ringingBell", 13)} Alarm · ${rule.playback === "unlimited" ? "Unlimited" : `${rule.seconds}s`}</span>`,
      ].filter(Boolean).join("");
      row.querySelector("[data-last-trigger]").textContent = lastTime || "—";
      row.querySelector("[data-last-trigger]").title = lastTime ? `${lastTime} Tehran` : "";
      return row;
    }));
    if (focused) ([...list.querySelectorAll("[data-focus-key]")].find(element => element.dataset.focusKey === focused) || find(`[data-state-filter="${stateFilter}"]`)).focus({ preventScroll: true });
  }

  function rememberDialogFocus() {
    dialogReturnFocus = { element: document.activeElement, key: document.activeElement?.dataset.focusKey };
  }

  function restoreDialogFocus() {
    if (!visible || !dialogReturnFocus) return;
    const { element, key } = dialogReturnFocus;
    dialogReturnFocus = null;
    const target = key ? [...view.querySelectorAll("[data-focus-key]")].find(item => item.dataset.focusKey === key) : element;
    (target?.isConnected ? target : find('[data-action="new"]')).focus({ preventScroll: true });
  }

  function renderLog() {
    const rule = rules.find(item => item.id === logRuleId);
    if (!rule) return;
    const entries = history.forRule(rule.id);
    find("[data-log-name]").textContent = rule.name;
    find("[data-log-count]").textContent = `${entries.length} ${entries.length === 1 ? "trigger" : "triggers"}`;
    find("[data-log-error]").hidden = !history.saveFailed;
    const list = find("[data-log-list]");
    if (!entries.length) {
      list.innerHTML = `<li class="alert-log-empty"><span class="alert-empty-icon">${icon("history", 22)}</span><strong>No triggers recorded yet</strong></li>`;
      return;
    }
    list.replaceChildren(...entries.map(entry => {
      const row = document.createElement("li");
      row.className = "alert-log-entry";
      row.innerHTML = `<div class="alert-log-entry-head"><strong></strong><div><span>Trigger candle </span><time data-trigger-time></time></div></div>
        <div class="alert-log-context"><span data-log-target></span><span data-log-activation hidden>Activated <time></time></span><span>Recorded <time data-recorded-time></time></span></div>
        <p class="alert-log-message" dir="auto" hidden></p><div class="alert-log-event-list"></div>`;
      row.querySelector("strong").textContent = entry.ruleName || rule.name;
      row.querySelector("[data-log-target]").textContent = entry.scope
        ? `${entry.symbol} · Chart ${shortChartId(entry.scope.chartId)} · ${resolution(entry.scope.timeframe)} analysis · ${entry.scope.direction} · Cache ${entry.scope.cacheId}`
        : entry.symbol;
      setLogTime(row.querySelector("[data-trigger-time]"), entry.time);
      setLogTime(row.querySelector("[data-recorded-time]"), entry.observedAt / 1000);
      if (Number.isSafeInteger(entry.activatedAt)) {
        const activation = row.querySelector("[data-log-activation]");
        activation.hidden = false;
        setLogTime(activation.querySelector("time"), entry.activatedAt / 1000);
      }
      const message = row.querySelector(".alert-log-message");
      message.textContent = entry.message || "";
      message.hidden = !entry.message;
      const steps = row.querySelector(".alert-log-event-list");
      for (const [index, event] of entry.events.entries()) {
        const step = document.createElement("div");
        step.innerHTML = `<span class="alert-log-step-index"></span><div class="alert-log-step-details"><span class="alert-log-step-label"></span><small></small></div><time></time>`;
        step.querySelector(".alert-log-step-index").textContent = event.step ?? index + 1;
        step.querySelector(".alert-log-step-index").title = `Step ${event.step ?? index + 1}`;
        step.querySelector(".alert-log-step-label").textContent = event.label;
        step.querySelector("small").textContent = [
          event.action === "verify" && event.behavior !== "change-direction" && "Verified",
          event.na && `N/A ${event.na}`,
          Number.isSafeInteger(event.sourceTime) && `Source candle ${formatTehranTimestamp(event.sourceTime)}`,
        ].filter(Boolean).join(" · ");
        const candle = step.querySelector("time");
        setLogTime(candle, event.time);
        candle.textContent = `Event candle ${candle.textContent}`;
        steps.append(step);
      }
      return row;
    }));
  }

  function setLogTime(element, time) {
    const date = new Date(time * 1000);
    if (Number.isFinite(date.getTime())) element.dateTime = date.toISOString();
    element.textContent = `${formatTehranTimestamp(time)} Tehran`;
  }

  function renderSteps() {
    find("[data-step-count]").textContent = `${draft.steps.length} ${draft.steps.length === 1 ? "step" : "steps"}`;
    steps.innerHTML = draft.steps.map((step, index) => `
      <li class="alert-step" data-step="${index}">
        ${index ? `<fieldset class="alert-connector"><legend class="alert-sr-only">Operator between steps ${index} and ${index + 1} (required)</legend>
          <div class="alert-operator-options">${["AND", "OR"].map(operator => `<label><input required type="radio" name="operator-${index}" data-step-operator="${index - 1}" value="${operator}" ${draft.operators[index - 1] === operator ? "checked" : ""}><span>${operator}</span></label>`).join("")}</div>
        </fieldset>` : ""}
        <div class="alert-step-body">
          <div class="alert-step-head"><strong class="alert-step-number">Step ${index + 1}</strong><div class="alert-actions">
            <button class="icon-btn" type="button" data-action="move-up" ${index === 0 ? "disabled" : ""} aria-label="Move step ${index + 1} up" title="Move up">${icon("chevron", 16)}</button>
            <button class="icon-btn" type="button" data-action="move-down" ${index === draft.steps.length - 1 ? "disabled" : ""} aria-label="Move step ${index + 1} down" title="Move down">${icon("chevron", 16)}</button>
            <button class="icon-btn danger" type="button" data-action="remove-step" ${draft.steps.length === 1 ? "disabled" : ""} aria-label="Remove step ${index + 1}" title="Remove step">${icon("trash", 16)}</button>
          </div></div>
          ${step.legacy ? `<div class="alert-legacy-step"><div><span class="alert-field-caption">Saved behavior</span><strong>${alertStepLabel(step.legacy)}</strong></div><button class="btn" type="button" data-action="replace-step">Replace step</button></div>` : `
          <div class="alert-step-fields" role="group" aria-label="Step ${index + 1} fields">
            <label class="alert-field alert-behavior-field"><span>Behavior <span class="alert-required" aria-hidden="true">*</span></span><select data-step-field="behavior" required><option value="">Select behavior…</option>${behaviorOptions}</select></label>
            <label class="alert-field" hidden>Direction<select data-step-field="direction"><option value="">Any</option>${directionOptions}</select></label>
            <label class="alert-field" hidden><span>Action <span class="alert-required" aria-hidden="true">*</span></span><select data-step-field="action"><option value="">Select…</option><option value="verify">Verify</option><option value="stop">Stop</option></select></label>
            <label class="alert-field" hidden>T/F<select data-step-field="verdict"><option value="">Any</option><option value="T">True</option><option value="F">False</option></select></label>
            <label class="alert-field" hidden>Family<select data-step-field="family"><option value="">Any</option><option value="red">Red</option><option value="blue">Blue</option></select></label>
            <label class="alert-field" hidden>Number<input data-step-field="number" type="number" min="0" max="${Number.MAX_SAFE_INTEGER}" step="1" inputmode="numeric" placeholder="Any" aria-label="Number (0 for any)" title="0 or blank matches any number"></label>
            <label class="alert-field" hidden>N/A<select data-step-field="na"><option value="">Any</option><option value="active">Active</option><option value="deactive">Deactive</option></select></label>
            <label class="alert-field" hidden><span>Change to <span class="alert-required" aria-hidden="true">*</span></span><select data-step-field="changeTo"><option value="">Select…</option>${directionOptions}</select></label>
          </div>`}
        </div>
      </li>`).join("");
    [...steps.children].forEach((row, index) => updateStepFields(row, draft.steps[index]));
  }

  function updateStepFields(row, step) {
    if (step.legacy) return;
    const definition = ALERT_BEHAVIORS.get(step.behavior);
    row.querySelector('[data-step-field="behavior"]').value = step.behavior;
    const shown = {
      direction: Boolean(definition && !definition.changeTo), action: Boolean(definition && !definition.changeTo),
      verdict: definition?.verdict, family: definition?.family, number: definition?.numbered,
      na: definition?.na, changeTo: definition?.changeTo,
    };
    for (const [field, visible] of Object.entries(shown)) {
      const input = row.querySelector(`[data-step-field="${field}"]`);
      input.closest("label").hidden = input.disabled = !visible;
      input.required = Boolean(visible && (field === "action" || field === "changeTo"));
      if (!visible) step[field] = field === "number" ? 0 : "";
      input.value = field === "number" && Number(step[field]) === 0 ? "" : step[field];
    }
  }

  function setError(message = "") {
    const error = find("[data-form-error]");
    error.textContent = message;
    error.hidden = !message;
  }

  function showTab(index) {
    editorTab = index;
    for (const button of editor.querySelectorAll("[data-editor-tab]")) button.setAttribute("aria-current", Number(button.dataset.editorTab) === index ? "step" : "false");
    for (const panel of editor.querySelectorAll("[data-editor-panel]")) panel.hidden = Number(panel.dataset.editorPanel) !== index;
    find('[data-action="previous"]').disabled = index === 0;
    find('[data-action="next"]').hidden = index === 2;
    find("[data-save-rule]").hidden = index !== 2;
    find(".alert-editor-body").scrollTop = 0;
    setError();
  }

  function relatedCaches() {
    return caches.filter(cache => cache.chartId === draft.scope.chartId);
  }

  function renderScope() {
    const scope = draft.scope;
    const chart = charts.find(item => item.chartId === scope.chartId);
    const related = relatedCaches();
    const selected = related.find(item => item.cacheId === scope.cacheId && item.timeframe === scope.timeframe);
    const timeframes = [...new Set(related.map(cache => cache.timeframe))].sort((a, b) => a - b);
    fields.timeframe.replaceChildren(new window.Option("Select timeframe…", ""), ...timeframes.map(tf => new window.Option(resolution(tf), tf)));
    fields.timeframe.value = scope.timeframe || "";
    fields.timeframe.disabled = !chart || !catalogReady;
    function picker(kind, value, options, disabled) {
      const element = find(`[data-picker="${kind}"]`);
      element.querySelector("[data-picker-value]").textContent = value;
      const summary = element.querySelector("summary");
      summary.setAttribute("aria-disabled", String(disabled));
      summary.tabIndex = disabled ? -1 : 0;
      if (disabled) element.open = false;
      const list = element.querySelector("[data-picker-options]");
      list.replaceChildren(...options.map(([id, title, detail, active]) => {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.pick = kind;
        button.dataset.value = id;
        button.setAttribute("aria-pressed", String(active));
        const primary = document.createElement("strong"), secondary = document.createElement("small");
        primary.textContent = title;
        secondary.textContent = detail;
        button.append(primary, secondary);
        return button;
      }));
      if (!options.length) list.textContent = catalogReady ? "No matching items" : "Loading…";
    }
    picker("chart", scope.chartId ? shortChartId(scope.chartId) : "Select chart…",
      charts.map(item => [item.chartId, formatSymbolWithBroker(item), [shortChartId(item.chartId), `RAW ${item.timeframe}`,
        Number.isSafeInteger(item.from) && Number.isSafeInteger(item.to) ? `${formatTime(item.from)} – ${formatTime(item.to)}` : ""].filter(Boolean).join(" · "),
        item.chartId === scope.chartId]), !catalogReady);
    picker("cache", scope.cacheId || "Select project cache…",
      related.filter(item => item.timeframe === scope.timeframe).map(item => [item.cacheId, item.name || item.cacheId,
        `${item.direction} · ${resolution(item.timeframe)} · ${formatTime(item.from)} – ${formatTime(item.to)} · ${item.cacheId}`, item.cacheId === scope.cacheId]),
      !chart || !scope.timeframe || !catalogReady);
    find("[data-scope-note]").textContent = selected ? `${formatSymbolWithBroker(chart)} · ${selected.direction} · ${formatTime(selected.from)} – ${formatTime(selected.to)}`
      : !catalogReady ? "Loading available charts and caches…" : chart && !related.length ? "No saved project caches for this chart." : "";
  }

  async function loadCatalog(revision) {
    try {
      const responses = await Promise.all(["/api/symbols", "/api/reactions/caches"].map(url => window.fetch(url, { cache: "no-store", signal: AbortSignal.timeout(10000) })));
      if (responses.some(response => !response.ok)) throw new Error("Could not load targets.");
      const [items, result] = await Promise.all(responses.map(response => response.json()));
      if (revision !== editorRevision || !draft) return;
      charts = sortRawInventory(items.filter(item => item.chartId));
      caches = result.entries.filter(item => item.chartId && item.currentSourceFile)
        .sort((left, right) => (Date.parse(right.calculatedAt) || 0) - (Date.parse(left.calculatedAt) || 0)
          || left.cacheId.localeCompare(right.cacheId));
      catalogReady = true;
      renderScope();
    } catch {
      if (revision === editorRevision && draft) find("[data-scope-note]").textContent = "Could not load charts and caches. Reopen the editor to retry.";
    }
  }

  function validateTab(index) {
    showTab(index);
    if (index === 0 && !draft.scope.cacheId) {
      setError("Select a chart, analysis timeframe and project cache.");
      return false;
    }
    if (index === 0 && catalogReady && !relatedCaches().some(cache => cache.cacheId === draft.scope.cacheId && cache.timeframe === draft.scope.timeframe)) {
      setError("Select an available project cache.");
      return false;
    }
    for (const input of find(`[data-editor-panel="${index}"]`).querySelectorAll("input, select")) {
      if (!input.checkValidity()) {
        setError("Complete the required fields.");
        if (input.type !== "radio") input.reportValidity();
        return false;
      }
    }
    return true;
  }

  function showEditor(rule) {
    rememberDialogFocus();
    editing = Boolean(rule);
    draft = rule ? { ...rule, legacyRule: !rule.operators, steps: rule.steps.map(editorStep),
      operators: rule.operators ? [...rule.operators] : rule.steps.slice(1).map(() => "AND") } : {
      id: createId(), name: "", enabled: true, sound: true, seconds: DEFAULT_ALERT_SECONDS, steps: [editorStep()],
      operators: [],
    };
    draft.scope = { ...(rule?.scope || {}) };
    catalogReady = false;
    charts = []; caches = [];
    find("#alertEditorTitle").textContent = editing ? "Edit rule" : "New rule";
    fields.ruleName.value = draft.name;
    fields.enabled.checked = draft.enabled;
    fields.sound.checked = draft.sound;
    fields.desktop.checked = draft.desktop !== false;
    fields.tone.value = draft.tone ?? "chime";
    fields.playback.value = draft.playback ?? "timed";
    fields.message.value = draft.message ?? "";
    fields.seconds.value = draft.seconds;
    updateSoundFields();
    renderDelivery();
    setError();
    renderSteps();
    showTab(0);
    renderScope();
    editor.showModal();
    void loadCatalog(++editorRevision);
    fields.ruleName.focus();
  }

  function closeEditor() {
    editorRevision += 1;
    draft = null;
    editing = false;
    if (sound.isPlaying()) sound.stop();
    if (editor.open) editor.close();
    restoreDialogFocus();
  }

  function showLog(rule) {
    rememberDialogFocus();
    logRuleId = rule.id;
    renderLog();
    logDialog.showModal();
    logDialog.querySelector(".alert-log-body").scrollTop = 0;
  }

  function closeLog() {
    logRuleId = null;
    if (logDialog.open) logDialog.close();
    restoreDialogFocus();
  }

  for (const [dialog, close] of [[editor, closeEditor], [logDialog, closeLog]]) {
    dismissDialogOnBackdrop(dialog, close);
    dialog.addEventListener("cancel", event => { event.preventDefault(); close(); });
  }

  function updateSoundFields() {
    const alarmEnabled = fields.sound.checked;
    fields.tone.disabled = fields.playback.disabled = !alarmEnabled;
    fields.seconds.disabled = !alarmEnabled || fields.playback.value === "unlimited";
    find('[data-action="test-sound"]').disabled = !fields.sound.checked;
    if (!alarmEnabled && sound.isPlaying()) sound.stop();
  }

  function persist(id, changed) {
    try {
      const next = readRules(window);
      const index = next.findIndex(rule => rule.id === id);
      if (typeof changed === "function") {
        if (index === -1) return false;
        changed = changed(next[index]);
      }
      if (changed) {
        changed = { ...changed };
        if (changed.enabled) changed.activatedAt = Date.now();
        else if (index === -1) delete changed.activatedAt;
      }
      if (index === -1 && changed) next.push(changed);
      else if (index !== -1 && changed) next[index] = changed;
      else if (index !== -1) next.splice(index, 1);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      rules = next;
      preferences?.set("alert-rules", next);
    } catch {
      if (editor.open) setError("Could not save rules in this browser.");
      else toast("Could not save rules in this browser.", "error");
      return false;
    }
    if (visible) renderRules();
    return true;
  }

  function enableSound() {
    return sound.prepare().then(ready => {
      if (ready && notificationSettings().notifySound !== false) announcements.resumeAlarms();
      return ready;
    }).catch(() => false);
  }

  function focusPicker(index) {
    steps.querySelector(`[data-step="${index}"] :is([data-step-field="behavior"], [data-action="replace-step"])`)?.focus();
  }

  form.addEventListener("submit", event => {
    event.preventDefault();
    if (!draft) return;
    if (editorTab !== 2) {
      if (validateTab(editorTab)) showTab(editorTab + 1);
      return;
    }
    for (let index = 0; index < editorTabs.length; index += 1) if (!validateTab(index)) return;
    const behaviorSteps = draft.steps.map(step => step.legacy ?? { ...step, number: Number(step.number) });
    const preserveLegacy = draft.legacyRule && behaviorSteps.every(Array.isArray) && draft.operators.every(operator => operator === "AND");
    const seconds = fields.seconds.valueAsNumber;
    const rule = normalizeAlertRule({ ...draft, name: fields.ruleName.value, enabled: fields.enabled.checked,
      sound: fields.sound.checked, desktop: fields.desktop.checked, tone: fields.tone.value,
      playback: fields.playback.value, message: fields.message.value,
      seconds: Number.isInteger(seconds) && seconds >= 1 && seconds <= MAX_ALERT_SECONDS ? seconds : draft.seconds,
      steps: behaviorSteps,
      operators: preserveLegacy ? undefined : draft.operators });
    if (!rule) {
      showTab(1);
      setError(fields.ruleName.value.trim() ? "Complete each behavior and select every required action, direction change and operator." : "Enter a rule name.");
      if (!fields.ruleName.value.trim()) fields.ruleName.focus();
      else focusPicker(behaviorSteps.findIndex(step => !normalizeAlertStep(step)));
      return;
    }
    if (!persist(rule.id, rule)) return;
    if (rule.enabled && rule.sound) void enableSound();
    toast(`Alert rule saved: ${rule.name}`, "success");
    closeEditor();
  });

  view.addEventListener("change", event => {
    if (event.target === fields.sound || event.target === fields.playback) updateSoundFields();
    if (event.target === fields.desktop) renderDelivery();
    if (event.target === fields.timeframe) {
      draft.scope.timeframe = Number(fields.timeframe.value);
      delete draft.scope.cacheId;
      renderScope();
    }
    if (event.target.matches("[data-rule-toggle]")) {
      const { checked } = event.target;
      const id = event.target.closest("[data-rule-id]").dataset.ruleId;
      if (persist(id, rule => ({ ...rule, enabled: checked }))) {
        if (checked && rules.find(rule => rule.id === id)?.sound) void enableSound();
      } else event.target.checked = !checked;
    }
  });
  find("[data-rule-search]").addEventListener("input", renderRules);

  steps.addEventListener("input", event => {
    const operator = event.target.dataset.stepOperator;
    if (operator !== undefined) {
      draft.operators[Number(operator)] = event.target.value;
      setError();
      return;
    }
    const field = event.target.dataset.stepField;
    if (!field) return;
    const row = event.target.closest("[data-step]");
    const step = draft.steps[Number(row.dataset.step)];
    if (field === "behavior") {
      step.behavior = event.target.value;
      updateStepFields(row, step);
    } else {
      step[field] = event.target.value;
    }
    setError();
  });

  view.addEventListener("click", async event => {
    const summary = event.target.closest("summary[aria-disabled='true']");
    if (summary) { event.preventDefault(); return; }
    const picker = event.target.closest("[data-pick]");
    if (picker) {
      const id = picker.dataset.value;
      if (picker.dataset.pick === "chart") {
        const chart = charts.find(item => item.chartId === id);
        if (chart && draft.scope.chartId !== id) draft.scope = { chartId: id, chartName: formatSymbolWithBroker(chart) };
      } else {
        const cache = relatedCaches().find(item => item.cacheId === id && item.timeframe === draft.scope.timeframe);
        if (cache) Object.assign(draft.scope, { cacheId: id, chartTimeframe: cache.chartTimeframe, direction: cache.direction });
      }
      picker.closest("details").open = false;
      const selectedPicker = picker.dataset.pick;
      renderScope();
      find(`[data-picker="${selectedPicker}"] summary`).focus({ preventScroll: true });
      setError();
      return;
    }
    const button = event.target.closest("button");
    if (!button) return;
    if (button.dataset.editorTab !== undefined) { showTab(Number(button.dataset.editorTab)); return; }
    if (button.dataset.stateFilter) {
      stateFilter = button.dataset.stateFilter;
      renderRules();
      return;
    }
    const ruleId = button.closest("[data-rule-id]")?.dataset.ruleId;
    const selected = rules.find(rule => rule.id === ruleId);
    const row = button.closest("[data-step]");
    const index = Number(row?.dataset.step);
    switch (button.dataset.action) {
      case "new": showEditor(); break;
      case "cancel": closeEditor(); break;
      case "previous": showTab(editorTab - 1); break;
      case "next": if (validateTab(editorTab)) showTab(editorTab + 1); break;
      case "edit": if (selected) showEditor(selected); break;
      case "log": if (selected) showLog(selected); break;
      case "close-log": closeLog(); break;
      case "duplicate": {
        const latest = readRules(window);
        const source = latest.find(rule => rule.id === ruleId);
        if (!source) break;
        const copy = normalizeAlertRule({ ...source, id: createId(), name: uniqueCopyName(source.name, latest) });
        if (persist(copy.id, copy)) {
          if (copy.enabled && copy.sound) void enableSound();
          toast(`Alert rule duplicated: ${copy.name}`, "success");
        }
        break;
      }
      case "delete": {
        if (!selected) break;
        if (deleteRuleId === selected.id) {
          if (persist(selected.id)) toast(`Alert rule deleted: ${selected.name}`, "success");
        } else {
          deleteRuleId = selected.id;
          renderRules();
        }
        break;
      }
      case "add-step": draft.steps.push(editorStep()); draft.operators.push(""); renderSteps(); focusPicker(draft.steps.length - 1); break;
      case "remove-step": {
        const middle = index > 0 && index < draft.steps.length - 1;
        draft.steps.splice(index, 1);
        draft.operators.splice(Math.max(0, index - 1), 1);
        if (middle) draft.operators[index - 1] = "";
        renderSteps(); focusPicker(Math.min(index, draft.steps.length - 1)); break;
      }
      case "move-up":
      case "move-down": {
        const destination = index + (button.dataset.action === "move-up" ? -1 : 1);
        const [step] = draft.steps.splice(index, 1);
        draft.steps.splice(destination, 0, step);
        renderSteps();
        focusPicker(destination);
        break;
      }
      case "replace-step": draft.steps[index] = editorStep(); renderSteps(); focusPicker(index); break;
      case "stop-sound": announcements.stopAlarms(); break;
      case "test-sound": {
        if (sound.isPlaying()) { sound.stop(); break; }
        const revision = editorRevision;
        const tone = fields.tone.value;
        const ready = await enableSound();
        if (editorRevision !== revision || !fields.sound.checked) return;
        if (!ready || !sound.play(3, { tone })) setError("This browser could not play the alert sound.");
        else setError();
        break;
      }
      case "notifications":
        try { await window.Notification.requestPermission(); }
        catch { toast("Desktop notifications could not be enabled.", "error"); }
        renderDelivery();
        break;
    }
  });

  for (const picker of editor.querySelectorAll(".alert-scope-picker")) {
    picker.addEventListener("toggle", () => {
      if (picker.open) for (const other of editor.querySelectorAll(".alert-scope-picker")) if (other !== picker) other.open = false;
    });
  }

  document.addEventListener("click", event => {
    if (!deleteRuleId || event.target.closest('[data-action="delete"]')) return;
    deleteRuleId = null;
    renderRules();
  });
  view.addEventListener("keydown", event => {
    if (event.key !== "Escape" || !deleteRuleId) return;
    event.preventDefault();
    event.stopPropagation();
    deleteRuleId = null;
    renderRules();
  });

  window.addEventListener("storage", event => {
    if (history.storageChanged(event)) {
      announcements.render();
      if (visible) renderRules();
      if (logDialog.open) renderLog();
    }
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    const next = readRules(window);
    rules = next;
    if (draft && editing && !rules.some(rule => rule.id === draft.id)) {
      closeEditor();
      if (visible) toast("This alert rule was deleted in another tab.", "info");
    }
    if (logDialog.open && !rules.some(rule => rule.id === logRuleId)) closeLog();
    else if (logDialog.open) renderLog();
    deleteRuleId = null;
    if (visible) renderRules();
  });
  document.addEventListener("click", () => {
    if (rules.some(rule => rule.enabled && rule.sound)) void enableSound();
  }, { capture: true });

  async function pollEvents() {
    if (polling) return;
    polling = true;
    try {
      const response = await window.fetch(`/api/advanced-alert/state?after=${eventCursor ?? 0}`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
      if (!response.ok) return;
      const data = await response.json();
      statuses = data.statuses || {};
      const notify = eventCursor !== null;
      const deliver = () => {
        const { notifySystem = true, notifySound = true } = notificationSettings();
        for (const entry of data.events) {
          history.ingestServer(entry);
          if (!notify || !history.claimServerDelivery(entry.id)) continue;
          const ruleName = entry.ruleName || rules.find(item => item.id === entry.ruleId)?.name;
          if (!ruleName) continue;
          if (notifySystem && entry.desktop && window.Notification?.permission === "granted") {
            const body = [entry.message, entry.symbol,
              ...entry.events.map(event => `${event.label} · Event candle ${formatTehranTimestamp(event.time)} Tehran`)]
              .filter(Boolean).join("\n");
            try { new window.Notification(`TradingBot · ${ruleName}`, { body, silent: true }); } catch {}
          }
          if (notifySound && entry.sound) announcements.playAlarm(entry);
        }
      };
      if (window.navigator.locks) await window.navigator.locks.request("tradingbot-advanced-alert-delivery", deliver);
      else deliver();
      eventCursor = data.cursor;
      announcements.render();
      if (visible) renderRules();
      if (logDialog.open) renderLog();
    } catch { /* The local service can restart; retry with the previous cursor. */ }
    finally { polling = false; }
  }
  let eventTimer;

  return {
    restoreRules() {
      try {
        const persisted = preferences?.get("alert-rules");
        const local = window.localStorage.getItem(STORAGE_KEY);
        if (local === null && persisted) {
          rules = persisted.map(normalizeAlertRule).filter(Boolean);
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(rules));
          if (visible) renderRules();
        } else if (local !== null && persisted === null) preferences?.set("alert-rules", rules);
      } catch (error) { console.warn("Could not restore alert rule settings", error); }
      announcements.render();
      if (!eventTimer) {
        void pollEvents();
        eventTimer = window.setInterval(pollEvents, 3000);
      }
    },
    open() {
      if (visible) return;
      visible = true;
      mountWorkspaceHeader(headerRoot, header);
      root.classList.add("alert-workspace-active");
      view.hidden = false;
      renderDelivery();
      renderRules();
    },
    close() {
      if (!visible) return;
      visible = false;
      if (editor.open) closeEditor();
      if (logDialog.open) closeLog();
      deleteRuleId = null;
      dialogReturnFocus = null;
      root.classList.remove("alert-workspace-active");
      view.hidden = true;
      restoreWorkspaceHeader(view, header);
    },
  };
}
