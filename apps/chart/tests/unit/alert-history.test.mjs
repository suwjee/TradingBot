import test from "node:test";
import assert from "node:assert/strict";
import { ALERT_LOG_PREFIX, createAlertHistory } from "../../src/features/alerts/history.js";

function makeStorage() {
  const values = new Map();
  return {
    values,
    get length() { return values.size; },
    key(index) { return [...values.keys()][index] ?? null; },
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, value); },
  };
}

const event = time => ({ key: `s-red:${time}`, time, direction: "bullish", behavior: "s-red", action: "verify" });

test("trigger history survives reload, keeps distinct concurrent writes and deduplicates an exact match", () => {
  const localStorage = makeStorage();
  const window = { localStorage };
  const first = createAlertHistory(window);
  const second = createAlertHistory(window);
  first.record("rule-1", "TEST:XAUUSD", [event(10)]);
  second.record("rule-1", "TEST:XAUUSD", [event(20)]);
  second.record("rule-1", "TEST:XAUUSD", [event(10)]);
  first.record("rule-1", "TEST:USOIL", [event(10)]);
  const restored = createAlertHistory(window);
  assert.equal(restored.forRule("rule-1").length, 3);
  assert.equal(restored.forRule("rule-1")[0].time, 20);
  assert.equal(restored.forRule("rule-1")[0].events[0].label, "Bullish S Red");
  assert.equal(restored.forRule("rule-2").length, 0);
  const newEntry = [...localStorage.values].find(([, value]) => JSON.parse(value).time === 20);
  first.storageChanged({ key: newEntry[0], newValue: newEntry[1] });
  assert.equal(first.forRule("rule-1").length, 3);
});

test("bad stored records are skipped and an unsaved trigger remains visible in the current tab", () => {
  const localStorage = makeStorage();
  localStorage.setItem(`${ALERT_LOG_PREFIX}invalid`, "{invalid");
  localStorage.setItem(`${ALERT_LOG_PREFIX}invalid-time`, JSON.stringify({ ruleId: "rule-1", symbol: "XAUUSD",
    time: Number.MAX_SAFE_INTEGER, observedAt: 1, events: [{ label: "invalid", time: 10 }] }));
  const history = createAlertHistory({ localStorage });
  assert.equal(history.forRule("rule-1").length, 0);
  localStorage.setItem = () => { throw new Error("quota exceeded"); };
  history.record("rule-1", "TEST:XAUUSD", [event(10)]);
  assert.equal(history.forRule("rule-1").length, 1);
  assert.equal(history.saveFailed, true);
});

test("silent server history synchronization does not consume another tab's notification", () => {
  const window = { localStorage: makeStorage() };
  const openedLater = createAlertHistory(window), observing = createAlertHistory(window);
  const entry = { id: "server-event", ruleId: "rule-1", symbol: "TEST:XAUUSD", time: 20,
    observedAt: 123, events: [{ label: "Bullish A", time: 20 }] };
  assert.equal(openedLater.ingestServer(entry), true);
  assert.equal(observing.ingestServer(entry), false);
  assert.equal(observing.claimServerDelivery(entry.id), true);
  assert.equal(openedLater.claimServerDelivery(entry.id), false);
  assert.equal(createAlertHistory(window).claimServerDelivery(entry.id), false);
});

test("dismissing a chart announcement survives reload and leaves the trigger in its rule log", () => {
  const window = { localStorage: makeStorage() };
  const history = createAlertHistory(window);
  const entry = { id: "server-event", ruleId: "rule-1", ruleName: "Alert", symbol: "TEST:XAUUSD",
    time: 20, observedAt: 123, events: [{ label: "Bullish A", time: 20 }] };
  history.ingestServer(entry);
  assert.deepEqual(history.pendingAnnouncements(), [entry]);
  assert.equal(history.dismissServer(entry.id), true);
  assert.equal(history.claimServerDelivery(entry.id), false);
  const restored = createAlertHistory(window);
  assert.deepEqual(restored.pendingAnnouncements(), []);
  assert.equal(restored.forRule("rule-1").length, 1);
});
