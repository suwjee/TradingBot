import test from "node:test";
import assert from "node:assert/strict";
import { alertEventLabel, alertObservedEventLabel, alertStepSummary, createAlertMonitor, normalizeAlertRule, normalizeAlertStep } from "../../src/features/alerts/rules.js";

test("dashboard step summaries keep selected qualifiers and omit unrestricted options", () => {
  const summary = step => alertStepSummary(normalizeAlertStep(step));
  assert.equal(summary({ behavior: "a", direction: "bullish", action: "verify" }), "A bullish");
  assert.equal(summary({ behavior: "stopall", direction: "bullish", action: "verify", verdict: "T" }), "StopAll bullish (T)");
  assert.equal(summary({ behavior: "e", action: "verify", number: 0 }), "E");
  assert.equal(summary({ behavior: "e", family: "blue", number: 2, direction: "bearish", verdict: "F", action: "stop" }), "E blue 2 bearish (F) Stop");
  assert.equal(summary({ behavior: "stopall", action: "verify", na: "active" }), "StopAll N/A active");
  assert.equal(summary({ behavior: "change-direction", changeTo: "bearish" }), "Change direction to bearish");
  assert.equal(summary(["bullish:s-red@T", "bearish:s-blue"]), "S Red bullish (T) or S Blue bearish");
});

const rule = normalizeAlertRule({
  id: "rule-1", name: "rule-1", enabled: true, sound: true, seconds: 3,
  steps: [["stopall-1", "stopall-3", "stopall-5"], ["s-blue", "s-red"]],
});
const stop = (number, time, sourceTime = time) => ({ number, sourceTime, decisionEventTime: time });
const s = (color, time, sourceTime = time) => ({ color, sourceTime, decisionEventTime: time });
const payload = (stopAlls, sZones, direction = "bullish") => ({ directions: { [direction]: { stopAlls, sZones } } });

test("matches OR within steps and strict decision chronology across live results", () => {
  const monitor = createAlertMonitor();
  monitor.baseline(10);
  const stopAlls = [stop(3, 12, 6)];
  assert.deepEqual(monitor.advance([rule], payload(stopAlls, [s("red", 12)]), 12), []);
  assert.equal(monitor.progress(rule.id), 1);

  const result = payload(stopAlls, [s("red", 12), s("blue", 14, 9)]);
  assert.deepEqual(monitor.advance([rule], result, 15).map(match => match.events.map(event => event.type)), [
    ["stopall-3", "s-blue"],
  ]);
  assert.deepEqual(monitor.advance([rule], result, 16), []);
  assert.equal(monitor.progress(rule.id), 0);
});

test("handles one or many steps, rearms, and uses only valid events newer than its baseline", () => {
  const monitor = createAlertMonitor();
  const short = { ...rule, id: "short", steps: [["s-red"]] };
  const long = { ...rule, steps: [...rule.steps, ["stopall-2"], ["s-red"]] };
  monitor.baseline(10);
  const result = payload([stop(5, 12), stop(2, 14), stop(1, 2)], [
    s("red", 17), s("red", 15), s("blue", 13), { ...s("red", 16), calculationValid: false },
    s("red", 9), { color: "red", sourceTime: 20 },
  ]);
  assert.deepEqual(monitor.advance([long, short], result, 20).map(match => [match.rule.id, match.events.at(-1).time]), [
    ["rule-1", 15], ["short", 15], ["short", 17],
  ]);
});

test("drops invalidated partial sequences and never mixes directions", () => {
  const monitor = createAlertMonitor();
  monitor.baseline(10);
  monitor.advance([rule], payload([stop(1, 11)], []), 11);
  const result = payload([], [s("red", 12)], "bearish");
  assert.deepEqual(monitor.advance([rule], result, 12), []);
  assert.equal(monitor.progress(rule.id), 1);
  monitor.advance([rule], payload([stop(1, 11)], []), 13);
  assert.deepEqual(monitor.advance([rule], payload([], [s("red", 14)]), 14, { revalidateHistory: true }), []);
  assert.equal(monitor.progress(rule.id), 0);
});

test("a later primary structure can complete a rule after its causal StopAll is hidden", () => {
  const monitor = createAlertMonitor();
  monitor.baseline(10);
  const primary = normalizeAlertRule({ ...rule, steps: [["bearish:stopall-1"], ["ph-2"]] });
  monitor.advance([primary], payload([stop(1, 11)], [], "bearish"), 11);
  const completed = { directions: { bearish: { primaryHighs: [{ number: 2, sourceTime: 11, decisionEventTime: 14 }] } } };
  assert.deepEqual(monitor.advance([primary], completed, 14).map(match => match.events.map(event => event.type)), [
    ["stopall-1", "ph-2"],
  ]);
});

test("editing a rule clears its partial sequence and invalid definitions cannot be saved", () => {
  assert.equal(normalizeAlertRule({ ...rule, steps: [[]] }), null);
  assert.equal(normalizeAlertRule({ ...rule, steps: [["unknown"]] }), null);
  assert.equal(normalizeAlertRule({ ...rule, seconds: 0 }), null);
  const monitor = createAlertMonitor();
  monitor.baseline(10);
  monitor.advance([rule], payload([stop(1, 11)], []), 11);
  monitor.resetRule(rule.id);
  assert.deepEqual(monitor.advance([rule], payload([stop(1, 11)], [s("red", 12)]), 12), []);
});

test("uses Bridge formation times and supports explicitly changing direction between steps", () => {
  const monitor = createAlertMonitor();
  const result = { directions: {
    bullish: {
      reactions: [{ firstTime: 2, breakTime: 5 }], blueLines: [{ sourceTime: 3 }], aZones: [{ sourceTime: 4 }],
      bridgeOutput: {
        reactions: [{ structure: { breakoutCandle: { eventTime: "1970-01-01 03:30:11" } } }],
        blueLines: [{ formedAt: { eventTime: "1970-01-01 03:30:12" } }],
        aZones: [{ reaction: { confirmedAt: { eventTime: "1970-01-01 03:30:13" } } }],
      },
    },
    bearish: { eZones: [{ family: "red", number: 4, sourceTime: 5, decisionEventTime: 14 }],
      primaryHighs: [{ number: 2, sourceTime: 7, decisionEventTime: 15 }],
      primaryLows: [{ number: 3, sourceTime: 8, decisionEventTime: 16 }] },
  } };
  const expanded = normalizeAlertRule({ ...rule, steps: [
    ["bullish:reaction"], ["bullish:blue-line"], ["bullish:a"], ["bearish:e-red"], ["ph-2"], ["pl-3"],
  ] });
  assert.ok(expanded);
  monitor.baseline(10);
  const [match] = monitor.advance([expanded], result, 16);
  assert.deepEqual(match.events.map(event => event.time), [11, 12, 13, 14, 15, 16]);
});

test("uses the published Reset time for Reset Blue and the official break candle when precise confirmation is unavailable", () => {
  const monitor = createAlertMonitor();
  monitor.baseline(10);
  const result = { directions: { bearish: {
    reactions: [{ firstTime: 8, breakTime: 11 }],
    resets: [{ index: 3, time: 12, secondTime: 14, brokenLevel: "20.00" }],
    blueLines: [{ kind: "reset", sourceIndex: 3, sourceTime: 12, brokenLevel: "20.00" }],
    aZones: [{ sourceTime: 15, reactionBreakTime: 17 }],
    bridgeOutput: { blueLines: [{ formedAt: { time: "1970-01-01 03:30:12", eventTime: null } }] },
  } } };
  const expanded = normalizeAlertRule({ ...rule, steps: [["bearish:reaction"], ["bearish:blue-line"], ["bearish:a"]] });
  const [match] = monitor.advance([expanded], result, 18);
  assert.deepEqual(match.events.map(event => event.time), [11, 14, 17]);
});

test("advanced conditions match the published behavior, number, and verdict", () => {
  const monitor = createAlertMonitor();
  const types = ["a", "s-red@T", "bearish:s-blue@F", "e-blue-1@F", "e-red-2@T", "stopall-3@T", "ph-2@F", "pl-1@T"];
  const rules = types.map(type => normalizeAlertRule({ ...rule, id: type, steps: [[type]] }));
  assert.ok(rules.every(Boolean));
  const row = (decisionEventTime, trueFalse, number) => ({
    decisionEventTime, sourceTime: decisionEventTime - 10, trueFalse, number,
  });
  const result = { directions: {
    bullish: {
      aZones: [{ sourceTime: 5, reactionBreakTime: 21 }],
      sZones: [{ ...row(20, "T"), color: "red" }, { ...row(22, "T"), color: "red" },
        { ...row(23, "F"), color: "blue" }, { ...row(24, "N/A"), color: "red" }],
      eZones: [{ ...row(26, "F", 2), family: "blue" }, { ...row(27, "T", 1), family: "blue" },
        { ...row(28, "F", 1), family: "blue", trueFalseRepairTime: 40 },
        { ...row(29, "T", 2), family: "red", calculationValid: false }, { ...row(30, "T", 2), family: "red" }],
      stopAlls: [row(31, null, 3), row(32, "F", 3), { ...row(33, "T", 3), trueFalseRepeated: true }],
      primaryLows: [row(35, undefined, 1), row(36, "T", 1)],
    },
    bearish: {
      sZones: [{ ...row(25, "F"), color: "blue" }],
      primaryHighs: [row(34, "F", 2)],
    },
  } };
  monitor.baseline(20);
  const matches = monitor.advance(rules, result, 37);
  assert.deepEqual(matches.map(({ rule, events }) => [rule.id, events[0].time]), [
    ["a", 21], ["s-red@T", 22], ["bearish:s-blue@F", 25], ["e-blue-1@F", 28],
    ["e-red-2@T", 30], ["stopall-3@T", 33], ["ph-2@F", 34], ["pl-1@T", 36],
  ]);
  assert.equal(alertObservedEventLabel(matches[3].events[0]), "Bullish E Blue 1 (F)");
  assert.deepEqual(monitor.advance(rules, result, 40), []);
});

test("advanced conditions validate the input fields and preserve saved rule labels", () => {
  for (const type of ["a@T", "s-red-1@T", "ph-0@F", "pl-9007199254740992@T", "s-blue@N/A"]) {
    assert.equal(normalizeAlertRule({ ...rule, steps: [[type]] }), null, type);
  }
  const types = ["bullish:reaction", "bearish:blue-line", "e-red", "s-blue", "stopall-3", "ph-2", "pl-1"];
  assert.deepEqual(normalizeAlertRule({ ...rule, steps: [types] }).steps, [types]);
  assert.equal(alertEventLabel("e-red"), "E Red family");
  assert.equal(alertEventLabel("bullish:e-blue-1@T"), "Bullish E Blue 1 (T)");
  assert.equal(alertEventLabel("stopall-3@F"), "StopAll-3 (F)");
  assert.equal(alertEventLabel("stopall@F"), "StopAll (F)");
  assert.equal(alertEventLabel("e-blue@T"), "E Blue (T)");
  assert.equal(alertEventLabel("e-blue-1"), "E Blue 1");
});

test("an omitted number matches the first published event with the required verdict at any number", () => {
  const monitor = createAlertMonitor();
  const types = ["stopall@F", "stopall-3@F", "bearish:e-blue@T", "e-red@F", "ph@F", "pl@T"];
  const rules = types.map(type => normalizeAlertRule({ ...rule, id: type, steps: [[type]] }));
  assert.ok(rules.every(Boolean));

  monitor.baseline(20);
  const stopAlls = [{ ...stop(8, 20), trueFalse: "F" }, { ...stop(1, 21), trueFalse: "T" },
    { ...stop(2, 22), trueFalse: "F" }];
  const matches = monitor.advance(rules, payload(stopAlls, []), 22);
  assert.deepEqual(matches.map(({ rule, events }) => [rule.id, events[0].number]), [["stopall@F", 2]]);
  assert.equal(alertObservedEventLabel(matches[0].events[0]), "Bullish StopAll-2 (F)");

  const later = { directions: {
    bullish: {
      stopAlls: [...stopAlls, { ...stop(3, 23), trueFalse: "F" }],
      eZones: [{ ...stop(undefined, 25), family: "red", trueFalse: "F" },
        { ...stop(5, 26), family: "red", trueFalse: "F" }],
      primaryLows: [{ ...stop(1, 28), trueFalse: "T" }],
    },
    bearish: {
      eZones: [{ ...stop(4, 24), family: "blue", trueFalse: "T" }],
      primaryHighs: [{ ...stop(3, 27), trueFalse: "F" }],
    },
  } };
  assert.deepEqual(monitor.advance(rules, later, 28).map(({ rule, events }) => [rule.id, events[0].number]), [
    ["stopall@F", 3], ["stopall-3@F", 3], ["bearish:e-blue@T", 4], ["e-red@F", 5], ["ph@F", 3], ["pl@T", 1],
  ]);
  assert.deepEqual(monitor.advance(rules, later, 29), []);
});

test("an omitted verdict accepts any published verdict and keeps any chosen number filter", () => {
  const monitor = createAlertMonitor();
  const types = ["stopall", "stopall-2", "e-blue-1", "s-red", "ph", "pl"];
  const rules = types.map(type => normalizeAlertRule({ ...rule, id: type, steps: [[type]] }));
  assert.ok(rules.every(Boolean));
  monitor.baseline(20);
  const result = { directions: {
    bullish: {
      stopAlls: [{ ...stop(1, 21), trueFalse: "T" }, { ...stop(2, 22), trueFalse: "F" },
        { ...stop(3, 23), trueFalse: null }],
      eZones: [{ ...stop(2, 24), family: "blue", trueFalse: "F" },
        { ...stop(1, 25), family: "blue" }],
      sZones: [s("red", 26)],
      primaryLows: [{ ...stop(5, 28), trueFalse: null }],
    },
    bearish: { primaryHighs: [{ ...stop(2, 27), trueFalse: "F" }] },
  } };
  assert.deepEqual(monitor.advance(rules, result, 28).map(({ rule, events }) => [rule.id, events[0].time]), [
    ["stopall", 21], ["stopall", 22], ["stopall-2", 22], ["stopall", 23],
    ["e-blue-1", 25], ["s-red", 26], ["ph", 27], ["pl", 28],
  ]);
});

test("history revalidation clears a partial sequence when its required verdict changes", () => {
  const monitor = createAlertMonitor();
  const advanced = normalizeAlertRule({ ...rule, steps: [["stopall-3@F"], ["s-red@T"]] });
  const initial = { ...stop(3, 11), trueFalse: "F" };
  monitor.baseline(10);
  monitor.advance([advanced], payload([initial], []), 11);
  assert.equal(monitor.progress(rule.id), 1);
  const corrected = payload([{ ...initial, trueFalse: "T" }], [{ ...s("red", 12), trueFalse: "T" }]);
  assert.deepEqual(monitor.advance([advanced], corrected, 12, { revalidateHistory: true }), []);
  assert.equal(monitor.progress(rule.id), 0);
});

const behaviorRule = (id, steps, operators = []) => normalizeAlertRule({ ...rule, id, steps, operators });
const behavior = (kind, action = "verify", extra = {}) => ({ behavior: kind, action, ...extra });

test("new rules require an action, every connector and a direction-change target", () => {
  assert.equal(behaviorRule("missing", [{ behavior: "s" }]), null);
  assert.equal(behaviorRule("missing", [behavior("s"), behavior("e")]), null);
  assert.equal(behaviorRule("missing", [behavior("s"), behavior("e")], [""]), null);
  assert.equal(behaviorRule("missing", [{ behavior: "change-direction" }]), null);
  assert.equal(behaviorRule("invalid", [behavior("change-direction", "stop", { changeTo: "bullish" })]), null);
  assert.equal(behaviorRule("invalid", [behavior("a", "verify", { verdict: "T" })]), null);
  assert.equal(behaviorRule("invalid", [behavior("e", "stop", { number: -1 })]), null);
  assert.ok(behaviorRule("valid", [{ behavior: "change-direction", changeTo: "bearish" }]));
  assert.equal(behaviorRule("previous-direction", [{ behavior: "change-direction", direction: "bearish", changeTo: "bearish" }]).steps[0].direction, "");
  assert.ok(behaviorRule("valid", [behavior("e", "stop", { family: "red", number: 0 })]));
});

test("new AND and OR connectors evaluate left-to-right and strictly later events can mix directions", () => {
  const first = behaviorRule("first", [behavior("s"), behavior("e"), behavior("stopall")], ["AND", "OR"]);
  const second = behaviorRule("second", [behavior("s"), behavior("e"), behavior("stopall")], ["OR", "AND"]);
  const monitor = createAlertMonitor();
  monitor.baseline(10);
  const result = { directions: {
    bullish: { sZones: [s("red", 12)], stopAlls: [stop(3, 11), stop(4, 15)] },
    bearish: { eZones: [{ ...stop(2, 12), family: "blue" }, { ...stop(3, 14), family: "red" }] },
  } };
  assert.deepEqual(monitor.advance([first, second], result, 15).map(match => [match.rule.id, match.events.map(event => event.time)]), [
    ["first", [11]], ["first", [12, 14]], ["first", [15]], ["second", [12, 15]],
  ]);
  assert.equal(monitor.progress(second.id), 0);
  assert.deepEqual(monitor.advance([first, second], result, 16), []);
});

test("each activation uses its exact event-time boundary, including delayed shared-cache observations", () => {
  const older = behaviorRule("older", [behavior("s")]);
  const newer = normalizeAlertRule({ ...older, id: "newer", activatedAt: 12_500 });
  const monitor = createAlertMonitor();
  monitor.baseline(10);
  const output = payload([], [s("red", 11), s("red", 12), s("blue", 13, 7), s("red", 16)]);
  assert.deepEqual(monitor.advance([older], output, 15).map(match => match.events[0].time), [11, 12, 13]);
  monitor.resetRule(newer.id, Math.floor(newer.activatedAt / 1000));
  assert.deepEqual(monitor.advance([older, newer], output, 15).map(match => [match.rule.id, match.events[0].time]), [
    ["newer", 13],
  ]);
  assert.deepEqual(monitor.advance([older, newer], output, 16).map(match => [match.rule.id, match.events[0].time]), [
    ["older", 16], ["newer", 16],
  ]);
  assert.equal(normalizeAlertRule({ ...newer, activatedAt: -1 }), null);
  assert.equal(normalizeAlertRule({ ...newer, activatedAt: "12500" }), null);
});

test("stale RAW and reactivation cannot satisfy steps from before the activation", () => {
  const configured = normalizeAlertRule({
    ...behaviorRule("sequence", [behavior("stopall"), behavior("s")], ["AND"]), activatedAt: 20_500,
  });
  const monitor = createAlertMonitor();
  monitor.baseline(10);
  monitor.resetRule(configured.id, 20);
  assert.deepEqual(monitor.advance([configured], payload([stop(1, 15)], [s("red", 18)]), 18), []);
  monitor.baseline(19); // a historical repair must not discard the later activation cutoff
  const stopAlls = [stop(1, 20), stop(2, 22)];
  assert.deepEqual(monitor.advance([configured], payload(stopAlls, [s("red", 21)]), 22), []);
  assert.equal(monitor.progress(configured.id), 1);

  const reactivated = normalizeAlertRule({ ...configured, activatedAt: 23_000 });
  monitor.resetRule(reactivated.id, 23);
  assert.deepEqual(monitor.advance([reactivated], payload(stopAlls, [s("red", 23), s("red", 24)]), 24), []);
  const [match] = monitor.advance([reactivated], payload([...stopAlls, stop(3, 25, 16)], [s("red", 26, 19)]), 26);
  assert.deepEqual(match.events.map(event => [event.sourceTime, event.time]), [[16, 25], [19, 26]]);
});

test("new filters distinguish verify and stop, family, exact number, verdict and N/A", () => {
  const rules = [
    behaviorRule("e-any", [behavior("e", "verify", { number: 0 })]),
    behaviorRule("red2-stop", [behavior("e", "stop", { direction: "bullish", family: "red", number: 2, verdict: "F" })]),
    behaviorRule("s-stop", [behavior("s", "stop", { family: "blue" })]),
    behaviorRule("a-stop", [behavior("a", "stop")]),
    behaviorRule("stopall-active", [behavior("stopall", "verify", { na: "active" })]),
    behaviorRule("stopall-deactive", [behavior("stopall", "stop", { na: "deactive" })]),
  ];
  const monitor = createAlertMonitor();
  monitor.baseline(10);
  const eventTime = seconds => `1970-01-01 03:30:${String(seconds).padStart(2, "0")}`;
  const result = { directions: { bullish: {
    aZones: [{ sourceTime: 1, reactionBreakTime: 11 }],
    sZones: [s("blue", 12)],
    eZones: [{ ...stop(2, 13), family: "red", trueFalse: "F" }, { ...stop(1, 14), family: "blue" },
      { ...stop(undefined, 17), family: "red" }],
    stopAlls: [{ ...stop(1, 15), trueFalseRepeated: true }, { ...stop(2, 16), trueFalse: "T", stopEventTime: 24 }],
    bridgeOutput: {
      aZones: [{ stop: { eventTime: eventTime(20) } }],
      sZones: [{ stop: { eventTime: eventTime(21) } }],
      eZones: [{ stop: { eventTime: eventTime(22) } }, { stop: { eventTime: null } }],
    },
  } } };
  assert.deepEqual(monitor.advance(rules, result, 25).map(({ rule, events }) => [rule.id, events[0].time]), [
    ["e-any", 13], ["e-any", 14], ["stopall-active", 15], ["a-stop", 20], ["s-stop", 21], ["red2-stop", 22], ["stopall-deactive", 24],
  ]);
});

test("new sequence progress is cleared when historical correction changes a selected filter", () => {
  const configured = behaviorRule("revalidate", [behavior("stopall", "verify", { na: "active" }), behavior("s")], ["AND"]);
  const monitor = createAlertMonitor();
  monitor.baseline(10);
  const initial = { ...stop(3, 11), trueFalseRepeated: true };
  monitor.advance([configured], payload([initial], []), 11);
  assert.equal(monitor.progress(configured.id), 1);
  const corrected = { ...initial, trueFalse: "T", trueFalseRepeated: false };
  assert.deepEqual(monitor.advance([configured], payload([corrected], [s("red", 12)]), 12, { revalidateHistory: true }), []);
  assert.equal(monitor.progress(configured.id), 0);
});

test("Order Audit, PH/PL, trend changes and active liquidity use their own exact events", () => {
  const rules = [
    behaviorRule("order-verify", [behavior("order-audit", "verify", { direction: "bearish" })]),
    behaviorRule("order-stop", [behavior("order-audit", "stop")]),
    behaviorRule("ph-stop", [behavior("ph", "stop", { number: 3, direction: "bearish" })]),
    behaviorRule("pl-verify", [behavior("pl", "verify", { direction: "bullish" })]),
    behaviorRule("pl-stop", [behavior("pl", "stop")]),
    behaviorRule("reverse", [{ behavior: "change-direction", changeTo: "bullish" }]),
    behaviorRule("reverse-legacy", [{ behavior: "change-direction", direction: "bullish", changeTo: "bullish" }]),
    behaviorRule("wrong-target", [{ behavior: "change-direction", changeTo: "bearish" }]),
    behaviorRule("liquidity-verify", [behavior("active-liquidity")]),
    behaviorRule("liquidity-stop", [behavior("active-liquidity", "stop")]),
  ];
  const monitor = createAlertMonitor();
  monitor.baseline(10);
  const result = { directions: {
    bearish: { orderAudit: [{ direction: "bullish", firstTime: 1, breakTime: 5, stopHitEventTime: 14 }],
      bridgeOutput: { orderAudit: [{ structure: { breakoutCandle: { eventTime: "1970-01-01 03:30:12" } } }] },
      primaryHighs: [{ ...stop(3, 16), stopEventTime: 20 }],
      liquidity: [{ sourceTime: 8, activeLineVisibleFrom: 13, visibleFrom: 12, collectedTime: 19 },
        { sourceTime: 9, activeLineVisibleFrom: null, visibleFrom: 15, collectedTime: 18 }],
    },
    bullish: { trendTransitions: [{ previousDirection: "bearish", direction: "bullish", sourceTime: 18, eventTime: 20 }],
      primaryLows: [{ ...stop(2, 21), stopEventTime: 22 }] },
  } };
  assert.deepEqual(monitor.advance(rules, result, 23).map(({ rule, events }) => [rule.id, events[0].time]), [
    ["order-verify", 12], ["liquidity-verify", 13], ["order-stop", 14], ["liquidity-stop", 19],
    ["ph-stop", 20], ["reverse", 20], ["reverse-legacy", 20], ["pl-verify", 21], ["pl-stop", 22],
  ]);
});
