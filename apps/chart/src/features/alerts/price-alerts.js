import { icon } from "../../ui/icons.js";
import { dismissDialogOnBackdrop } from "../../ui/popover.js";
import { formatSymbolWithBroker } from "../../ui/symbol-format.js";
import { createAlertSound, ALERT_TONES } from "./sound.js";
import { advancePriceRules, MAX_PRICE_ALERT_NAME, uniquePriceAlertName } from "./price-rules.js";
import { createPriceAlertLines } from "./price-alert-lines.js";
import { createPriceAlertAnnouncements } from "./price-alert-announcements.js";
import { createPriceAlertMenu } from "./price-alert-menu.js";
import "./price-alerts.css";

const storagePrefix = "qg:price-alerts:";
const dateField = "#priceAlertExpiresAt";
const defaultSound = { tone: "chime", volume: 100, seconds: 5 };
const options = choices => Object.entries(choices).map(([value, name]) =>
  `<option value="${value}">${name}</option>`).join("");

function readRules(key, strict = false) {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved === null) return [];
    if (!Array.isArray(saved)) throw new Error("Price alerts must be a list.");
    return saved.filter(rule => rule && typeof rule.id === "string");
  } catch (error) {
    if (strict) throw error;
    return [];
  }
}

function savedNames(exceptId) {
  return Object.keys(localStorage).filter(key => key.startsWith(storagePrefix)).flatMap(key =>
    readRules(key).filter(rule => rule.id !== exceptId && rule.name).map(rule => rule.name));
}

export function mountPriceAlerts({
  shell, chartElement, statusButton, getPlot, canPlace, redraw, formatDate, parseDate, openPicker, closePicker, setDate, createId, toast, notificationSettings,
  findChart, openChart,
}) {
  shell.insertAdjacentHTML("beforeend", `
    <button id="priceAlertTrigger" class="price-alert-trigger" type="button" aria-label="Create price alert"
      title="Create price alert" aria-haspopup="dialog" aria-controls="priceAlertDialog" disabled>${icon("plus", 14)}</button>
    <button type="button" class="btn price-alert-stop" data-stop-sound hidden>${icon("volume", 15)} Stop alert sound</button>
    <dialog id="priceAlertDialog" class="price-alert-dialog" aria-labelledby="priceAlertTitle">
      <header class="price-alert-heading">
        <span class="price-alert-emblem">${icon("bell", 22)}</span>
        <div><h2 id="priceAlertTitle">Create price alert</h2><p data-symbol></p></div>
        <button type="button" class="icon-btn" data-close aria-label="Close price alert">${icon("close", 18)}</button>
      </header>
      <form class="price-alert-form">
        <div class="price-alert-body">
          <div class="price-alert-identity">
            <label>Alert name<input name="name" type="text" maxlength="${MAX_PRICE_ALERT_NAME}" required></label>
            <label data-saved-field hidden>Saved alerts<select name="saved"></select></label>
          </div>
          <div class="price-alert-columns">
            <section class="price-alert-card price-alert-trigger-card" aria-labelledby="priceAlertConditionTitle">
              <h3 id="priceAlertConditionTitle">${icon("target", 17)} Trigger</h3>
              <div class="price-alert-fields">
                <label>Price<input name="price" type="number" step="any" required></label>
                <label>Frequency<select name="repeat"><option value="once">Only once</option><option value="every">Every crossing</option></select></label>
              </div>
              <label>Expiration<select name="expiry"><option value="never">No expiration</option><option value="date">Set date and time</option></select></label>
              <div class="price-alert-date" hidden>
                <span>Expires at <small>Tehran time</small></span>
                <input id="priceAlertExpiresAt" name="expiresAt" type="hidden">
                <button id="priceAlertExpiresAtButton" class="btn price-alert-calendar" type="button"
                  aria-label="Choose expiration date and time" aria-haspopup="dialog" aria-controls="dateTimePicker">
                  ${icon("calendar", 17)}<span id="priceAlertExpiresAtDisplay"></span>${icon("chevron", 14)}
                </button>
              </div>
              <label>Message <small>Optional</small><textarea name="message" rows="2" maxlength="400" placeholder="Add a note for the notification"></textarea></label>
            </section>
            <div class="price-alert-delivery">
              <section class="price-alert-card" aria-labelledby="priceAlertDeliveryTitle">
                <h3 id="priceAlertDeliveryTitle">${icon("bell", 17)} Notifications</h3>
                <div class="price-alert-channels">
                  <label class="price-alert-channel alert-toggle">${icon("bell", 16)} <span>In-app</span>
                    <input name="inApp" type="checkbox" checked aria-label="In-app notification"></label>
                  <label class="price-alert-channel alert-toggle">${icon("desktop", 16)} <span>System</span>
                    <input name="system" type="checkbox" checked aria-label="System notification"></label>
                  <span class="price-alert-channel" aria-disabled="true" title="Telegram is unavailable">${icon("telegram", 16)} Telegram</span>
                  <span class="price-alert-channel" aria-disabled="true" title="SMS is unavailable">${icon("sms", 16)} SMS</span>
                </div>
                <button type="button" class="price-alert-permission" data-permission hidden>Allow system notifications</button>
                <p class="price-alert-channel-status" data-permission-status hidden></p>
              </section>
              <section class="price-alert-card" aria-labelledby="priceAlertSoundTitle">
                <h3 id="priceAlertSoundTitle">${icon("volume", 17)} Sound</h3>
                <div class="price-alert-fields">
                  <label>Tone<select name="tone"><option value="off">Off</option>${options(ALERT_TONES)}</select></label>
                  <label>Playback<select name="playback"><option value="timed">Timed</option><option value="manual">Until stopped</option></select></label>
                </div>
                <div class="price-alert-fields price-alert-volume">
                  <label>Volume <span data-volume aria-hidden="true">${defaultSound.volume}%</span><input name="volume" type="range" min="0" max="100" value="${defaultSound.volume}"></label>
                  <label data-seconds>Seconds<input name="seconds" type="number" min="1" max="300" step="1" value="${defaultSound.seconds}" required></label>
                </div>
                <button type="button" class="btn price-alert-test" data-test-sound>${icon("play", 14)} <span>Test sound</span></button>
              </section>
            </div>
          </div>
          <p class="price-alert-note">${icon("infoCircle", 15)} Checks new candle closes when Real-Time is enabled.</p>
          <p class="price-alert-notice" role="status" hidden></p>
          <p class="price-alert-error" role="alert" hidden></p>
        </div>
        <footer class="price-alert-actions">
          <label class="price-alert-enabled alert-toggle" hidden><input name="enabled" type="checkbox" checked> Enabled</label>
          <button type="button" class="btn danger" data-delete hidden>Delete</button>
          <span class="price-alert-spacer"></span>
          <button type="button" class="btn" data-cancel>Cancel</button>
          <button type="submit" class="btn primary" data-save>Create alert</button>
        </footer>
      </form>
    </dialog>`);

  const trigger = shell.querySelector("#priceAlertTrigger");
  const dialog = shell.querySelector("#priceAlertDialog");
  const find = selector => dialog.querySelector(selector);
  const form = find("form");
  const fields = form.elements;
  const test = find("[data-test-sound]");
  const save = find("[data-save]");
  const sound = createAlertSound(window, () => {
    const playing = sound.isPlaying();
    test.querySelector("span").textContent = playing ? "Stop sound" : "Test sound";
    syncFields();
  });
  let chartId, file, rows, lastObserved;
  let markedPrice, defaultPrice, editingId, returnFocus;
  let expiryTimer, previewingSound = false;
  let totalCount = 0, activeCount = 0;
  let menuSelection = 0;
  const problems = new Map();
  const lines = createPriceAlertLines({ shell, chartElement, getPlot, redraw, edit: openExisting, duplicate, remove, movePrice });
  const announcements = createPriceAlertAnnouncements({ shell, sound, reportProblem, notificationSettings });
  const menu = createPriceAlertMenu({
    trigger: statusButton, findChart, formatDate, onSelect: openFromMenu,
    onDelete: (owner, id) => remove(id, owner), onCreate: createFromSettings,
    onManage: () => { menuSelection += 1; },
  });
  renderStatus();

  function currentRules() {
    return readRules(storagePrefix + chartId);
  }

  function changeRules(id, action) {
    const key = storagePrefix + id;
    const task = () => action(readRules(key, true), rules => {
      localStorage.setItem(key, JSON.stringify(rules));
      reportProblem("write", "");
      refreshRules();
    });
    // Both names and once-only delivery are shared across tabs.
    const pending = navigator.locks ? navigator.locks.request(storagePrefix, task) : Promise.resolve().then(task);
    return pending.catch(error => {
      reportProblem("write", "Could not save changes to price alerts.");
      throw error;
    });
  }

  function renderStatus() {
    const problem = [...problems.values()].join(" ");
    const state = problem ? "error" : activeCount ? "active" : totalCount ? "disabled" : "idle";
    statusButton.dataset.state = state;
    const label = activeCount ? "Price alerts · Active"
      : totalCount ? "Price alerts · None active" : "Price alerts";
    const description = problem ? `${label} · ${problem}` : label;
    statusButton.setAttribute("aria-label", description);
    menu.setProblem(problem);
  }

  function reportProblem(kind, message) {
    if (message) problems.set(kind, message);
    else problems.delete(kind);
    renderStatus();
  }

  function setError(message = "") {
    const error = find(".price-alert-error");
    error.textContent = message;
    error.hidden = !message;
  }

  function refreshRules() {
    clearTimeout(expiryTimer);
    const rules = chartId ? currentRules() : [];
    const now = Date.now() / 1000;
    const isActive = rule => rule.enabled && (rule.expiresAt == null || rule.expiresAt > now);
    const entries = [];
    let readError = false;
    try {
      for (const key of Object.keys(localStorage).filter(key => key.startsWith(storagePrefix))) {
        try {
          const owner = key.slice(storagePrefix.length);
          for (const rule of readRules(key, true)) entries.push({ chartId: owner, rule });
        }
        catch { readError = true; }
      }
    } catch { readError = true; }
    const activeRules = entries.map(({ rule }) => rule).filter(isActive);
    totalCount = entries.length;
    activeCount = activeRules.length;
    if (!activeRules.some(rule => rule.system !== false)) problems.delete("system");
    if (!activeRules.some(rule => rule.tone !== "off")) problems.delete("sound");
    reportProblem("read", readError ? "Some saved price alerts could not be read." : "");
    menu.sync(entries, Boolean(chartId && rows?.length));
    lines.sync(rules.filter(rule => rule.name && isActive(rule)));
    redraw();
    const nextExpiry = activeRules.reduce((nearest, rule) => Math.min(nearest, rule.expiresAt ?? Infinity), Infinity);
    if (Number.isFinite(nextExpiry)) {
      expiryTimer = setTimeout(refreshRules, Math.min(2_147_000_000, Math.ceil((nextExpiry - now) * 1000)));
    }
    if (!dialog.open) return;
    const saved = rules.map(rule => {
      const state = rule.expiresAt != null && rule.expiresAt <= now ? "Expired"
        : rule.enabled ? "Active" : rule.lastTriggeredAt ? "Triggered" : "Disabled";
      return new Option(`${rule.name} · ${rule.price} · ${state}`, rule.id);
    });
    fields.saved.replaceChildren(new Option("New alert", ""), ...saved);
    fields.saved.value = editingId || "";
    find("[data-saved-field]").hidden = !rules.length;
  }

  function syncFields() {
    find(".price-alert-date").hidden = fields.expiry.value !== "date";
    const hasSound = fields.tone.value !== "off";
    fields.playback.disabled = fields.volume.disabled = !hasSound;
    const timed = fields.playback.value === "timed";
    find("[data-seconds]").hidden = !timed;
    fields.seconds.disabled = !hasSound || !timed;
    test.disabled = !hasSound && !sound.isPlaying();
    find("[data-volume]").textContent = `${fields.volume.value}%`;
    const permission = window.Notification?.permission;
    const status = find("[data-permission-status]");
    find("[data-permission]").hidden = !fields.system.checked || permission !== "default";
    status.hidden = !fields.system.checked || permission === "default" || permission === "granted";
    status.textContent = permission === "denied" ? "System notifications are blocked by the browser." : "System notifications are unavailable here.";
  }

  async function allowSystem() {
    if (window.Notification?.permission !== "default") return;
    try { await window.Notification.requestPermission(); } catch {}
    if (window.Notification.permission === "granted") reportProblem("system", "");
    syncFields();
  }

  function edit(rule) {
    editingId = rule?.id;
    find("#priceAlertTitle").textContent = rule ? "Edit price alert" : "Create price alert";
    fields.name.value = rule?.name || uniquePriceAlertName(savedNames());
    fields.price.value = rule?.price ?? defaultPrice;
    fields.repeat.value = rule?.repeat || "once";
    fields.expiry.value = rule?.expiresAt != null ? "date" : "never";
    setDate(dateField, rule?.expiresAt != null ? formatDate(rule.expiresAt) : "");
    fields.message.value = rule?.message || "";
    fields.inApp.checked = rule?.inApp ?? true;
    fields.system.checked = rule?.system ?? true;
    fields.tone.value = rule?.tone ?? defaultSound.tone;
    fields.playback.value = rule?.untilStopped ? "manual" : "timed";
    fields.volume.value = rule?.volume ?? defaultSound.volume;
    fields.seconds.value = rule?.seconds ?? defaultSound.seconds;
    fields.enabled.checked = rule?.enabled ?? true;
    find(".price-alert-enabled").hidden = !rule;
    find("[data-delete]").hidden = !rule;
    save.textContent = rule ? "Save changes" : "Create alert";
    setError();
    syncFields();
    refreshRules();
  }

  function close() {
    closePicker(dateField);
    if (previewingSound) sound.stop();
    previewingSound = false;
    trigger.setAttribute("aria-expanded", "false");
    dialog.close();
    if (returnFocus?.isConnected && !returnFocus.closest("[hidden]")) returnFocus.focus({ preventScroll: true });
  }
  find("[data-close]").onclick = find("[data-cancel]").onclick = close;
  dismissDialogOnBackdrop(dialog, close);
  dialog.addEventListener("cancel", event => {
    event.preventDefault();
    close();
  });
  fields.saved.onchange = () => edit(currentRules().find(rule => rule.id === fields.saved.value));
  fields.expiry.onchange = () => {
    syncFields();
    if (fields.expiry.value === "date" && !fields.expiresAt.value) {
      setDate(dateField, formatDate(Math.floor(Date.now() / 1000) + 3600));
      openPicker(dateField, false, "Select expiration date & time");
    }
  };
  find("#priceAlertExpiresAtButton").onclick = () => openPicker(dateField, false, "Select expiration date & time");
  fields.tone.onchange = fields.playback.onchange = fields.system.onchange = syncFields;
  fields.volume.oninput = syncFields;
  find("[data-permission]").onclick = allowSystem;
  test.onclick = async () => {
    if (sound.isPlaying()) { sound.stop(); previewingSound = false; return; }
    if (!fields.seconds.reportValidity()) return;
    const duration = fields.playback.value === "manual" ? Infinity : fields.seconds.valueAsNumber;
    try {
      if (!await sound.prepare()) { setError("Sound is unavailable in this browser."); return; }
      if (!dialog.open) return;
      previewingSound = sound.play(duration, { volume: fields.volume.valueAsNumber / 100, tone: fields.tone.value });
      if (!previewingSound) setError("Sound is unavailable in this browser.");
    } catch { setError("Sound is unavailable in this browser."); }
  };

  function arm(rule) {
    return { ...rule, armedAfter: rows.at(-1)?.time ?? 0, lastTriggeredAt: null };
  }

  form.onsubmit = async event => {
    event.preventDefault();
    const id = chartId;
    if (!id || save.disabled) return;
    const name = fields.name.value.trim();
    if (!name) { setError("Enter an alert name."); fields.name.focus(); return; }
    const expiresAt = fields.expiry.value === "date" ? parseDate(fields.expiresAt.value) : null;
    if (expiresAt !== null && (!Number.isFinite(expiresAt) || expiresAt <= Date.now() / 1000)) {
      setError("Choose an expiration date and time in the future.");
      find("#priceAlertExpiresAtButton").focus();
      return;
    }
    const rule = arm({
      id: editingId || createId(), name, price: fields.price.valueAsNumber,
      repeat: fields.repeat.value, expiresAt, message: fields.message.value.trim(),
      inApp: fields.inApp.checked, system: fields.system.checked, tone: fields.tone.value,
      volume: fields.volume.valueAsNumber, untilStopped: fields.playback.value === "manual",
      seconds: fields.seconds.valueAsNumber, enabled: fields.enabled.checked,
    });
    if (rule.tone !== "off") void sound.prepare().catch(() => {});
    if (rule.system) void allowSystem();
    save.disabled = true;
    try {
      const saved = await changeRules(id, (rules, write) => {
        if (savedNames(rule.id).some(existing => existing.toLowerCase() === name.toLowerCase())) return false;
        const next = rules.slice();
        const index = next.findIndex(previous => previous.id === rule.id);
        if (index >= 0) next[index] = rule;
        else next.push(rule);
        write(next);
        return true;
      });
      if (!saved) { setError("An alert already uses this name."); fields.name.focus(); return; }
      if (!rule.enabled) announcements.dismiss(rule.id);
      if (chartId === id) close();
      toast("Price alert saved", "success");
    } catch { setError("Could not save this alert."); }
    finally { save.disabled = false; }
  };

  async function changeOne(ruleId, transform, message) {
    const id = chartId;
    if (!id || !ruleId) return false;
    try {
      const changed = await changeRules(id, (rules, write) => {
        if (chartId !== id) return false;
        const rule = rules.find(item => item.id === ruleId);
        if (!rule) return false;
        write(transform(rule, rules));
        return true;
      });
      if (changed) toast(message, "success");
      return changed;
    } catch {
      toast("Could not update this alert", "error");
      return false;
    }
  }
  function duplicate(ruleId) {
    return changeOne(ruleId, (rule, rules) => {
      const { coordinateAt, priceAt, priceStep } = getPlot();
      const y = coordinateAt(rule.price);
      const taken = new Set(rules.map(item => item.price));
      const tick = Math.max(priceStep, Math.abs(rule.price) * Number.EPSILON);
      let nextPrice = rule.price;
      for (let offset = 1; offset <= rules.length + 1; offset++) {
        const projected = Number.isFinite(y) ? priceAt(y - 24 * offset) : null;
        nextPrice = Number.isFinite(projected) && projected > nextPrice
          ? projected : Number((nextPrice + tick).toPrecision(16));
        if (!taken.has(nextPrice)) break;
      }
      if (!Number.isFinite(nextPrice) || nextPrice <= rule.price || taken.has(nextPrice)) {
        throw new Error("The chart price scale has no distinct price above this alert.");
      }
      return [...rules, arm({
        ...rule, price: nextPrice, name: uniquePriceAlertName(savedNames(), rule.name.replace(/ - copy(?: \d+)?$/i, "")), id: createId(),
      })];
    }, "Price alert duplicated");
  }
  async function remove(ruleId, owner = chartId) {
    if (!owner) return false;
    try {
      const changed = await changeRules(owner, (rules, write) => {
        const remaining = rules.filter(rule => rule.id !== ruleId);
        if (remaining.length === rules.length) return false;
        write(remaining);
        return true;
      });
      if (changed) {
        announcements.dismiss(ruleId);
        toast("Price alert deleted", "success");
      }
      return changed;
    } catch {
      toast("Could not delete this alert", "error");
      return false;
    }
  }
  function movePrice(ruleId, price) {
    return changeOne(ruleId, (_rule, rules) => rules.map(rule => rule.id === ruleId ? arm({ ...rule, price }) : rule),
      "Alert price updated");
  }
  find("[data-delete]").onclick = async () => { if (await remove(editingId) && dialog.open) edit(); };

  function place(y) {
    const { width, height, priceAt } = getPlot();
    const price = priceAt(y);
    if (!Number.isFinite(price)) return;
    markedPrice = price;
    trigger.style.left = `${Math.round(width)}px`;
    trigger.style.top = `${Math.max(14, Math.min(height - 14, y))}px`;
    trigger.classList.add("is-tracking");
  }

  const hideTrigger = () => trigger.classList.remove("is-tracking");
  shell.addEventListener("pointermove", event => {
    if (dialog.open || trigger.contains(event.target)) return;
    if (event.buttons || !chartId || !canPlace() || event.target.closest?.(".price-alert-line, .price-alert-announcements")) { hideTrigger(); return; }
    const box = chartElement.getBoundingClientRect();
    const { width, height } = getPlot();
    const zoom = chartElement.currentCSSZoom || 1;
    const y = (event.clientY - box.top) / zoom, x = (event.clientX - box.left) / zoom;
    if (x >= 0 && x < width && y >= 0 && y < height) place(y);
    else hideTrigger();
  }, { passive: true });
  shell.addEventListener("pointerleave", hideTrigger);
  trigger.addEventListener("focus", () => {
    if (!trigger.classList.contains("is-tracking")) place(getPlot().height / 2);
  });
  trigger.addEventListener("blur", hideTrigger);

  function open(rule, button) {
    menuSelection += 1;
    menu.close();
    returnFocus = button;
    find("[data-symbol]").textContent = formatSymbolWithBroker(file);
    find(".price-alert-notice").hidden = true;
    trigger.setAttribute("aria-expanded", "true");
    dialog.showModal();
    edit(rule);
    (rule ? fields.price : fields.name).focus();
  }
  function openExisting(id, button) {
    const rule = currentRules().find(item => item.id === id);
    if (!rule) return;
    defaultPrice = rule.price;
    open(rule, button);
  }
  trigger.onclick = () => {
    if (!chartId || !canPlace()) return;
    defaultPrice = markedPrice ?? rows.at(-1)?.close;
    if (Number.isFinite(defaultPrice)) open(null, trigger);
  };
  function createFromSettings() {
    const price = rows?.at(-1)?.close;
    if (!chartId || !Number.isFinite(price)) return;
    defaultPrice = price;
    open(null, statusButton);
  }
  async function openFromMenu(owner, id) {
    const selection = ++menuSelection;
    if (owner !== chartId) {
      let loaded = false;
      try { loaded = await openChart(owner); } catch {}
      if (selection !== menuSelection) return;
      if (!loaded || owner !== chartId) {
        toast("Could not open the chart for this alert.", "error");
        return;
      }
    }
    openExisting(id, statusButton);
  }
  window.addEventListener("storage", event => {
    if (event.key === null || event.key.startsWith(storagePrefix)) refreshRules();
  });
  queueMicrotask(refreshRules);
  document.addEventListener("pointerdown", () => {
    if (chartId && currentRules().some(rule => rule.enabled && rule.tone !== "off")) void sound.prepare().catch(() => {});
  }, { passive: true });

  function update(nextFile, nextRows, timeframe, { baseline = false } = {}) {
    const id = nextFile?.chartId;
    const contextChanged = id !== chartId || baseline;
    if (contextChanged) {
      if (dialog.open) close();
      hideTrigger();
      markedPrice = null;
      lastObserved = nextRows.at(-1)?.time ?? 0;
    }
    chartId = id;
    file = nextFile;
    rows = nextRows;
    trigger.disabled = !id || !rows.length;
    if (contextChanged) {
      refreshRules();
      if (id && currentRules().some(rule => !rule.name)) {
        void changeRules(id, (rules, write) => {
          const names = savedNames();
          const updated = rules.map(rule => {
            if (rule.name) return rule;
            const name = uniquePriceAlertName(names);
            names.push(name);
            return { ...rule, name };
          });
          write(updated);
        }).catch(() => toast("Could not name existing price alerts", "error"));
      }
    }
    const last = rows.at(-1)?.time ?? 0;
    if (!id || !last || last <= lastObserved) return;
    const after = lastObserved;
    lastObserved = last;
    if (!currentRules().some(rule => rule.enabled)) return;
    void changeRules(id, (rules, write) => {
      if (chartId !== id) return;
      const result = advancePriceRules(rules, nextRows, { after, now: Date.now() / 1000, timeframe });
      if (result.rules !== rules) write(result.rules);
      const messages = [];
      if (result.triggered.length && previewingSound) {
        sound.stop();
        previewingSound = false;
      }
      for (const { rule, candle } of result.triggered) {
        const symbol = formatSymbolWithBroker(file);
        const { formatPrice } = getPlot();
        const price = formatPrice(rule.price);
        const message = rule.message || `Crossed ${price} (close ${formatPrice(candle.close)})`;
        if (rule.inApp) messages.push(message);
        announcements.trigger(rule, message, symbol, price);
      }
      if (messages.length) {
        const message = messages.join(" · ");
        const notice = find(".price-alert-notice");
        notice.textContent = message;
        notice.hidden = false;
      }
    }).catch(() => toast("Could not update price alerts", "error"));
  }

  return { update, paint: lines.paint, setDisplayCandles: lines.setCandles };
}
