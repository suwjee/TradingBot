import { NEWS_ALERT_MS, NEWS_GRACE_MS, newsInstrument } from "./forex-events.js";
import { isLocalTransportFailure } from "./runtime-diagnostics.js";
import { dismissDialogOnBackdrop, setAnchoredPopoverOpen } from "../ui/popover.js";
import "../styles/forex-calendar.css";

const CACHE = "qg:forex-calendar:v1";
const REFRESH_MS = 60_000;
const exactTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Tehran", weekday: "short", day: "numeric", month: "short",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});
const dateOnly = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC", weekday: "short", day: "numeric", month: "short",
});
const displayDay = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tehran", weekday: "short", day: "numeric", month: "short" });
const displayTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Tehran", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

const markerFilters = `<fieldset class="forex-filters"><legend>Chart markers</legend>
  <label class="forex-filter" data-impact="high"><i aria-hidden="true"></i><span>High impact</span><input type="checkbox" data-news-filter="high"></label>
  <label class="forex-filter" data-impact="medium"><i aria-hidden="true"></i><span>Medium impact</span><input type="checkbox" data-news-filter="medium"></label>
</fieldset>`;

const nextEventMarkup = `<div class="forex-next">
  <div><small data-next-heading>Next scheduled</small><strong data-next-news></strong><time data-next-time hidden></time></div>
  <span class="forex-countdown" data-next-countdown hidden aria-label="Time remaining"></span>
</div>`;

function eventTime(event) {
  return event.at == null ? `${dateOnly.format(event.dayAt)} · Time to be confirmed` : `${exactTime.format(event.at)} · Tehran`;
}

function countdown(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const days = Math.floor(seconds / 86400);
  const parts = [Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60];
  return (days ? `${days}d ` : "") + parts.map(part => String(part).padStart(2, "0")).join(":");
}

function readCalendar() {
  try { return JSON.parse(localStorage.getItem(CACHE)); }
  catch { return null; }
}

function eventCard(event, icon) {
  const card = document.createElement("article");
  card.className = "forex-event";
  card.dataset.impact = event.severity;
  const calendarTime = document.createElement("div");
  calendarTime.className = "forex-event-time";
  const time = document.createElement("time");
  const date = document.createElement("small");
  if (event.at == null) {
    time.textContent = "TBD";
    time.title = "Time to be confirmed";
    date.textContent = dateOnly.format(event.dayAt);
  } else {
    time.dateTime = new Date(event.at).toISOString();
    time.textContent = displayTime.format(event.at);
    date.textContent = displayDay.format(event.at);
  }
  calendarTime.append(time, date);
  const content = document.createElement("div");
  content.className = "forex-event-content";
  const title = document.createElement("strong");
  title.textContent = event.title;
  const meta = document.createElement("div");
  meta.className = "forex-event-meta";
  const impact = document.createElement("span");
  impact.className = "forex-impact";
  impact.textContent = `${event.currency} · ${event.impact || "Unrated"} impact`;
  meta.append(impact);
  for (const [label, value] of [["Forecast", event.forecast], ["Previous", event.previous]]) {
    if (!value) continue;
    const item = document.createElement("span");
    const amount = document.createElement("b");
    amount.textContent = value;
    item.append(`${label} `, amount);
    meta.append(item);
  }
  content.append(title, meta);
  const link = document.createElement("a");
  link.className = "forex-source-link";
  link.innerHTML = icon("external", 16);
  link.setAttribute("aria-label", `Open ${event.title} on Forex Factory`);
  link.title = "Open on Forex Factory";
  link.href = event.url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  card.append(calendarTime, content, link);
  return card;
}

export function mountForexCalendar({ clock, shell, chart, getInstrument, coordinate, icon, getFilters, saveFilters, report, onDialog, isRuntimeAvailable, markerRetentionMs = () => NEWS_GRACE_MS }) {
  clock.insertAdjacentHTML("beforebegin", `<div class="forex-status">
    <button class="forex-trigger" type="button" aria-label="Forex news" aria-haspopup="dialog"
      aria-controls="forexCalendarDialog" aria-expanded="false">${icon("news", 19)}</button>
    <section class="forex-settings hidden" id="forexNewsSettings" aria-labelledby="forexNewsTitle" popover="manual">
      <header class="forex-panel-heading"><span class="forex-panel-icon">${icon("news", 19)}</span><h2 id="forexNewsTitle">Forex news</h2></header>
      ${nextEventMarkup}
      ${markerFilters}
      <button type="button" class="forex-open-calendar">${icon("calendar", 17)} Open calendar ${icon("chevron", 15)}</button>
    </section>
  </div>`);
  const status = clock.previousElementSibling;
  const trigger = status.querySelector("button");
  const settings = status.querySelector("section");
  shell.insertAdjacentHTML("beforeend", '<div class="forex-markers"></div><section class="forex-marker-detail hidden" popover="manual" aria-label="News event details"></section>');
  const markers = shell.querySelector(".forex-markers");
  const detail = shell.querySelector(".forex-marker-detail");
  document.body.insertAdjacentHTML("beforeend", `<dialog class="forex-dialog" id="forexCalendarDialog" aria-labelledby="forexCalendarTitle">
    <header class="forex-dialog-header">
      <div class="forex-panel-heading"><span class="forex-panel-icon">${icon("calendar", 22)}</span><div><h2 id="forexCalendarTitle">Forex calendar</h2><p data-calendar-instrument></p></div></div>
      <form method="dialog"><button class="forex-close" aria-label="Close Forex calendar">${icon("close", 20)}</button></form>
    </header>
    <div class="forex-calendar-body">
      ${nextEventMarkup}
      <details class="forex-calendar-options"><summary>Chart markers</summary>${markerFilters}</details>
      <p class="forex-calendar-source" data-calendar-source></p>
      <nav class="forex-mobile-sections" aria-label="Calendar events">
        <button type="button" aria-controls="forex-upcoming" data-calendar-group="upcoming" aria-pressed="true">Upcoming</button>
        <button type="button" aria-controls="forex-past" data-calendar-group="past" aria-pressed="false">Past</button>
      </nav>
      <div class="forex-calendar-list"></div>
    </div>
  </dialog>`);
  const dialog = document.querySelector("#forexCalendarDialog");
  const list = dialog.querySelector(".forex-calendar-list");
  const sectionButtons = [...dialog.querySelectorAll("[data-calendar-group]")];
  function showMobileGroup(group) {
    list.dataset.group = group;
    for (const button of sectionButtons) button.setAttribute("aria-pressed", String(button.dataset.calendarGroup === group));
  }
  for (const button of sectionButtons) button.onclick = () => showMobileGroup(button.dataset.calendarGroup);
  const checks = [...settings.querySelectorAll("input"), ...dialog.querySelectorAll("input")];
  const previews = [settings, dialog].map(panel => {
    const node = panel.querySelector(".forex-next");
    return { node, heading: node.querySelector("[data-next-heading]"), title: node.querySelector("[data-next-news]"),
      time: node.querySelector("[data-next-time]"), countdown: node.querySelector("[data-next-countdown]") };
  });
  const scale = chart.timeScale();
  let calendar = readCalendar();
  let failed = false;
  let failureReported = false;
  let fetching = false;
  let selectedMarker = null;
  let closeSettingsTimer;
  let closeDetailTimer;
  let frame = null;
  let listSignature;
  let pendingFocus = false;
  const shown = new Map();

  function popover(menu, anchor, visible) {
    if (visible && menu.classList.contains("hidden")) {
      menu.classList.remove("hidden");
      menu.showPopover?.();
    } else if (!visible && !menu.classList.contains("hidden")) menu.hidePopover?.();
    setAnchoredPopoverOpen({ menu, trigger: anchor, open: visible });
  }

  function closeDetail() {
    if (!selectedMarker) return;
    popover(detail, selectedMarker, false);
    selectedMarker = null;
  }

  function showDetail(button, events) {
    clearTimeout(closeDetailTimer);
    if (selectedMarker !== button) {
      closeDetail();
      detail.dataset.impact = button.dataset.impact;
      detail.replaceChildren(...events.map(event => eventCard(event, icon)));
      selectedMarker = button;
    }
    popover(detail, button, true);
  }

  function hideDetailSoon() {
    clearTimeout(closeDetailTimer);
    closeDetailTimer = setTimeout(() => {
      if (!detail.matches(":hover, :focus-within") && !selectedMarker?.matches(":hover, :focus-visible")) closeDetail();
    }, 170);
  }

  function hideSettingsSoon() {
    clearTimeout(closeSettingsTimer);
    closeSettingsTimer = setTimeout(() => {
      if (!trigger.matches(":hover, :focus-visible") && !settings.matches(":hover, :focus-within")) popover(settings, trigger, false);
    }, 170);
  }

  function syncCalendarList(asset, events, now, focus = false) {
    const past = [], upcoming = [];
    for (const event of events) {
      if ((event.at ?? event.dayAt + 86_400_000) <= now) past.push(event);
      else upcoming.push(event);
    }
    past.splice(0, Math.max(0, past.length - 20));
    upcoming.length = Math.min(upcoming.length, 20);
    const nextTimed = upcoming.find(event => event.at != null) || upcoming[0];
    const signature = JSON.stringify([asset, calendar?.fetchedAt, past.map(event => event.id), upcoming.map(event => event.id)]);
    dialog.querySelector("[data-calendar-instrument]").textContent = asset === "gold" ? "Gold · XAUUSD"
      : asset === "oil" ? "WTI crude oil" : "Select a gold or oil chart";
    const source = dialog.querySelector("[data-calendar-source]");
    source.textContent = calendar?.fetchedAt
      ? `${failed || calendar.stale ? "Saved Forex Factory calendar" : "Forex Factory"} · Updated ${exactTime.format(calendar.fetchedAt)} · Tehran time`
      : fetching ? "Loading the Forex Factory calendar…" : "Calendar unavailable";
    source.dataset.saved = String(Boolean(calendar?.fetchedAt && (failed || calendar.stale)));
    if (signature !== listSignature) {
      listSignature = signature;
      list.replaceChildren();
      for (const [label, rows] of [["Upcoming", upcoming], ["Past", past.reverse()]]) {
        const section = document.createElement("section");
        section.className = "forex-event-group";
        section.id = `forex-${label.toLowerCase()}`;
        const heading = document.createElement("h3");
        heading.id = `forex-${label.toLowerCase()}-heading`;
        heading.append(label, " ");
        const count = document.createElement("span");
        count.textContent = `(${rows.length})`;
        heading.append(count);
        section.setAttribute("aria-labelledby", heading.id);
        section.append(heading);
        if (!rows.length) {
          const empty = document.createElement("p");
          empty.className = "forex-empty";
          empty.textContent = `No ${label.toLowerCase()} events in the available calendar.`;
          section.append(empty);
        }
        for (const event of rows) {
          const card = eventCard(event, icon);
          if (event === nextTimed) {
            card.dataset.nextEvent = "";
            card.tabIndex = -1;
          }
          section.append(card);
        }
        list.append(section);
      }
    }
    if (focus) {
      const first = list.querySelector("[data-next-event]");
      if (first) {
        first.focus({ preventScroll: true });
        const group = first.parentElement;
        if (group.scrollHeight > group.clientHeight) {
          group.scrollTop += first.getBoundingClientRect().top - group.getBoundingClientRect().top - group.firstElementChild.offsetHeight;
        }
        pendingFocus = false;
      }
    }
  }

  function renderMarkers(events, now) {
    const { width, height } = chart.paneSize();
    const groups = new Map();
    const grace = markerRetentionMs();
    for (const event of events) {
      if (event.at == null || event.at + grace <= now) continue;
      const x = coordinate(event.at / 1000);
      if (x == null || !Number.isFinite(x) || x < 8 || x > width - 8 || height <= 0) continue;
      let group = groups.get(event.at);
      if (!group) groups.set(event.at, group = { x, events: [] });
      group.events.push(event);
    }
    const active = new Set();
    for (const { x, events: sameTime } of groups.values()) {
      const key = sameTime.map(event => event.id).join(":");
      active.add(key);
      let marker = shown.get(key);
      if (!marker) {
        marker = document.createElement("div");
        marker.className = "forex-marker";
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.impact = marker.dataset.impact = sameTime.some(event => event.severity === "high") ? "high" : "medium";
        button.setAttribute("aria-label", sameTime.map(event => event.title).join(", "));
        button.setAttribute("aria-expanded", "false");
        button.onpointerenter = button.onfocus = () => showDetail(button, sameTime);
        button.onpointerleave = button.onblur = hideDetailSoon;
        button.onclick = () => showDetail(button, sameTime);
        marker.append(button);
        markers.append(marker);
        shown.set(key, marker);
      }
      marker.style.left = `${x}px`;
      marker.style.height = `${height}px`;
      if (selectedMarker === marker.firstElementChild) popover(detail, selectedMarker, true);
    }
    for (const [key, marker] of shown) {
      if (active.has(key)) continue;
      if (selectedMarker === marker.firstElementChild) closeDetail();
      marker.remove();
      shown.delete(key);
    }
  }

  function render(focus = false) {
    const now = Date.now();
    const asset = newsInstrument(getInstrument());
    const events = calendar?.events?.[asset] ?? [];
    const filters = getFilters();
    const enabled = events.filter(event => filters[event.severity]);
    const timedUpcoming = enabled.filter(event => event.at != null && event.at > now);
    const next = timedUpcoming[0];
    const imminent = timedUpcoming.filter(event => event.at - now <= NEWS_ALERT_MS);
    trigger.dataset.impact = imminent.some(event => event.severity === "high") ? "high" : imminent.length ? "medium" : "";
    trigger.setAttribute("aria-label", imminent.length ? `Forex news soon. ${next.title}` : "Forex news");
    const calendarNext = events.find(event => event.at != null && event.at > now);
    renderPreview(previews[0], next, !asset ? "Select a gold or oil chart"
      : filters.high || filters.medium ? "No upcoming event matches the filters" : "Chart news markers are off", now);
    if (dialog.open) renderPreview(previews[1], calendarNext, "No timed release available", now);
    for (const check of checks) check.checked = filters[check.dataset.newsFilter];
    renderMarkers(enabled, now);
    if (dialog.open) syncCalendarList(asset, events, now, focus || pendingFocus);
  }

  function renderPreview(preview, event, fallback, now) {
    preview.node.dataset.impact = event?.severity || "";
    preview.heading.hidden = !event;
    preview.title.textContent = event?.title || fallback;
    preview.time.hidden = preview.countdown.hidden = !event;
    if (!event) return;
    const iso = new Date(event.at).toISOString();
    if (preview.time.dateTime !== iso) {
      preview.time.dateTime = iso;
      preview.time.textContent = eventTime(event);
    }
    preview.countdown.textContent = countdown(event.at - now);
  }

  function scheduleRender() {
    if (frame !== null) return;
    frame = requestAnimationFrame(() => { frame = null; render(); });
  }

  async function refresh() {
    if (fetching) return;
    fetching = true;
    try {
      const request = () => fetch("/api/forex-calendar", { cache: "no-store", signal: AbortSignal.timeout(12_000) });
      const response = await request().catch(async error => {
        if (!isLocalTransportFailure(error) || calendar?.fetchedAt || !(await isRuntimeAvailable?.())) throw error;
        return request();
      });
      if (!response.ok) throw new Error(`The calendar API returned HTTP ${response.status}.`);
      const data = await response.json();
      if (data.fetchedAt && (!calendar?.fetchedAt || data.fetchedAt >= calendar.fetchedAt)) {
        calendar = data;
        try { localStorage.setItem(CACHE, JSON.stringify(calendar)); }
        catch (error) { report("FOREX_BROWSER_CACHE_SAVE_FAILED", error, { action: "Check browser storage availability." }); }
      }
      failed = Boolean(data.stale);
      failureReported = false;
    } catch (error) {
      if (!failureReported && (!isLocalTransportFailure(error) || (!calendar?.fetchedAt && await isRuntimeAvailable?.()))) {
        report("FOREX_CALENDAR_UNREACHABLE", error, { route: "/api/forex-calendar", action: "Check the local calendar API. Chart will retry automatically." });
        failureReported = true;
      }
      failed = true;
    } finally {
      fetching = false;
      render();
    }
  }

  for (const check of checks) check.onchange = () => {
    saveFilters({ ...getFilters(), [check.dataset.newsFilter]: check.checked });
    render();
  };
  trigger.onpointerenter = event => {
    clearTimeout(closeSettingsTimer);
    if (event.pointerType !== "touch" && !dialog.open) popover(settings, trigger, true);
  };
  trigger.onfocus = () => { if (!dialog.open) popover(settings, trigger, true); };
  trigger.onpointerleave = trigger.onblur = hideSettingsSoon;
  settings.onpointerleave = settings.onfocusout = hideSettingsSoon;
  settings.onpointerenter = () => clearTimeout(closeSettingsTimer);
  detail.onpointerenter = () => clearTimeout(closeDetailTimer);
  detail.onpointerleave = detail.onfocusout = hideDetailSoon;
  function openDialog() {
    if (dialog.open) return;
    popover(settings, trigger, false);
    closeDetail();
    showMobileGroup("upcoming");
    dialog.showModal();
    pendingFocus = true;
    onDialog?.(true);
    render(true);
    void refresh();
  }
  trigger.onclick = openDialog;
  settings.querySelector(".forex-open-calendar").onclick = openDialog;
  dialog.onclose = () => {
    pendingFocus = false;
    trigger.focus({ preventScroll: true });
    popover(settings, trigger, false);
    onDialog?.(false);
  };
  dismissDialogOnBackdrop(dialog);
  document.addEventListener("pointerdown", event => {
    if (!detail.contains(event.target) && !selectedMarker?.contains(event.target)) closeDetail();
    if (!settings.classList.contains("hidden") && !settings.contains(event.target) && !trigger.contains(event.target))
      popover(settings, trigger, false);
  }, true);
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || dialog.open) return;
    closeDetail();
    popover(settings, trigger, false);
  });
  scale.subscribeVisibleLogicalRangeChange(scheduleRender);
  new ResizeObserver(scheduleRender).observe(shell);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) render(); });
  window.addEventListener("online", refresh);
  setInterval(render, 1000);
  setInterval(refresh, REFRESH_MS);
  void refresh();
  return { open: openDialog, refresh };
}
