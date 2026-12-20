import { alertObservedEventLabel } from "./rules.js";

export const ALERT_LOG_PREFIX = "qg:alert-log:v1:";
const SERVER_PREFIX = ALERT_LOG_PREFIX + "server:";

function parseEntry(value) {
  try {
    const entry = JSON.parse(value);
    return typeof entry?.ruleId === "string" && typeof entry.symbol === "string" &&
      Number.isSafeInteger(entry.time) && Number.isFinite(new Date(entry.time * 1000).getTime()) && Number.isFinite(entry.observedAt) &&
      Array.isArray(entry.events) && entry.events.length && entry.events.every(event =>
        Number.isSafeInteger(event?.time) && Number.isFinite(new Date(event.time * 1000).getTime()) && typeof event.label === "string") ? entry : null;
  } catch { return null; }
}

export function createAlertHistory(window) {
  const entries = new Map();
  let saveFailed = false;

  function restore() {
    try {
      const storage = window.localStorage;
      entries.clear();
      for (let index = 0; index < storage.length; index += 1) {
        const key = storage.key(index);
        if (!key?.startsWith(ALERT_LOG_PREFIX)) continue;
        const entry = parseEntry(storage.getItem(key));
        if (entry) entries.set(key, entry);
      }
    } catch { saveFailed = true; }
  }

  restore();
  function markServerEntry(id, flag) {
    const key = SERVER_PREFIX + id;
    let entry = entries.get(key);
    try { entry = parseEntry(window.localStorage.getItem(key)) || entry; } catch { saveFailed = true; }
    if (!entry) return false;
    if (entry.dismissed || entry[flag]) { entries.set(key, entry); return false; }
    entry = { ...entry, [flag]: true };
    entries.set(key, entry);
    try { window.localStorage.setItem(key, JSON.stringify(entry)); } catch { saveFailed = true; }
    return true;
  }

  return {
    ingestServer(entry) {
      if (typeof entry?.id !== "string" || !parseEntry(JSON.stringify(entry))) return false;
      const key = SERVER_PREFIX + entry.id;
      if (entries.has(key)) return false;
      try {
        const existing = parseEntry(window.localStorage.getItem(key));
        if (existing) { entries.set(key, existing); return false; }
        window.localStorage.setItem(key, JSON.stringify(entry));
      } catch { saveFailed = true; }
      entries.set(key, entry);
      return true;
    },
    claimServerDelivery(id) {
      return markServerEntry(id, "delivered");
    },
    dismissServer(id) {
      return markServerEntry(id, "dismissed");
    },
    pendingAnnouncements() {
      return [...entries.values()].filter(entry => entry.id && entry.ruleName && !entry.dismissed)
        .sort((a, b) => b.observedAt - a.observedAt);
    },
    record(ruleId, symbol, events) {
      // Separate storage keys preserve distinct writes from concurrent tabs.
      // The exact symbol and matched event identities deduplicate the same occurrence.
      const key = ALERT_LOG_PREFIX + JSON.stringify([ruleId, symbol, events.map(event => event.key)]);
      if (entries.has(key)) return;
      const entry = { ruleId, symbol, time: events.at(-1).time, observedAt: Date.now(),
        events: events.map(event => ({ time: event.time, label: alertObservedEventLabel(event) })) };
      try {
        const storage = window.localStorage;
        const existing = parseEntry(storage.getItem(key));
        if (existing) { entries.set(key, existing); return; }
        storage.setItem(key, JSON.stringify(entry));
      } catch { saveFailed = true; }
      entries.set(key, entry);
    },
    forRule(ruleId) {
      return [...entries.values()].filter(entry => entry.ruleId === ruleId)
        .sort((a, b) => b.time - a.time || b.observedAt - a.observedAt);
    },
    storageChanged(event) {
      if (event.key === null) { restore(); return true; }
      if (!event.key.startsWith(ALERT_LOG_PREFIX)) return false;
      const entry = parseEntry(event.newValue);
      if (entry) entries.set(event.key, entry);
      else entries.delete(event.key);
      return true;
    },
    get saveFailed() { return saveFailed; },
  };
}
