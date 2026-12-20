import { formatTehranMetadataTime, parseTehranMetadataTime } from "../raw-file-contract.js";
import { stopAllHasNA } from "../../chart/true-false-label.js";
import { ALERT_TONES } from "./sound.js";

export const DEFAULT_ALERT_SECONDS = 3;
export const MAX_ALERT_SECONDS = 300;
export const MAX_ALERT_MESSAGE = 2000;

export const ALERT_DIRECTIONS = ["bullish", "bearish"];
export const ALERT_GROUPS = new Map([
  ["Foundation", ["a", "s", "e", "order-audit"]],
  ["Secondary", ["stopall"]],
  ["PH-PL", ["ph", "pl", "change-direction"]],
  ["Etc...", ["active-liquidity"]],
]);
export const ALERT_BEHAVIORS = new Map([
  ["a", { label: "A" }],
  ["s", { label: "S", family: true, verdict: true }],
  ["e", { label: "E", family: true, numbered: true, verdict: true }],
  ["order-audit", { label: "Order Audit" }],
  ["stopall", { label: "StopAll", numbered: true, verdict: true, na: true }],
  ["ph", { label: "PH", numbered: true, verdict: true }],
  ["pl", { label: "PL", numbered: true, verdict: true }],
  ["change-direction", { label: "Change direction", changeTo: true }],
  ["active-liquidity", { label: "Active liquidity" }],
]);
const LEGACY_BEHAVIORS = new Map([
  ["a", { label: "A" }],
  ["s-red", { label: "S Red" }],
  ["s-blue", { label: "S Blue" }],
  ["e-red", { label: "E Red", numbered: true }],
  ["e-blue", { label: "E Blue", numbered: true }],
  ["stopall", { label: "StopAll", numbered: true }],
  ["ph", { label: "PH", numbered: true }],
  ["pl", { label: "PL", numbered: true }],
]);
const LEGACY_LABELS = new Map([["reaction", "Reaction"], ["blue-line", "Blue Line"]]);
const PRIMARY = new Set(["ph", "pl"]);

function positiveNumber(number) {
  return Number.isSafeInteger(number) && number > 0;
}

function parseCondition(type) {
  if (typeof type !== "string") return null;
  const parsed = /^(?:(bullish|bearish):)?([a-z-]+?)(?:-([1-9]\d*))?(?:@([TF]))?$/.exec(type);
  if (!parsed || parsed[0] !== type) return null;
  const [, direction, behavior, digits, verdict] = parsed;
  const definition = LEGACY_BEHAVIORS.get(behavior);
  const label = definition?.label ?? LEGACY_LABELS.get(behavior);
  const number = digits === undefined ? undefined : Number(digits);
  if (!label || (direction && PRIMARY.has(behavior)) ||
    (digits && (!definition?.numbered || !positiveNumber(number))) ||
    (verdict && (!definition || behavior === "a"))) return null;
  const anyNumber = definition?.numbered && number === undefined && Boolean(verdict);
  return { direction, behavior, number, verdict, label, anyNumber };
}

export function alertEventLabel(type) {
  const condition = parseCondition(type);
  return condition ? formatEventLabel(condition) : null;
}

export function alertObservedEventLabel(event) {
  const { direction, behavior, number, verdict } = event;
  const definition = LEGACY_BEHAVIORS.get(behavior);
  if (!definition && ALERT_BEHAVIORS.has(behavior)) return alertStepLabel(behavior === "change-direction" ? { ...event, action: "" } : event);
  const label = formatEventLabel({
    behavior, direction,
    label: definition?.label ?? LEGACY_LABELS.get(behavior),
    number: definition?.numbered ? number : undefined,
    verdict: definition && behavior !== "a" && (verdict === "T" || verdict === "F") ? verdict : undefined,
  });
  return [label, event.action === "stop" && "Stop", event.na === "active" && "N/A"].filter(Boolean).join(" · ");
}

function formatEventLabel({ direction, behavior, number, verdict, label }) {
  const base = number ? `${label}${behavior.startsWith("e-") ? " " : "-"}${number}`
    : behavior.startsWith("e-") && !verdict ? `${label} family` : label;
  const scope = direction ? `${direction === "bullish" ? "Bullish" : "Bearish"} ` : "";
  return `${scope}${base}${verdict ? ` (${verdict})` : ""}`;
}

function matchesStep(alternatives, event) {
  return event && event.action === "verify" && alternatives.some(({ direction, behavior, number, verdict, anyNumber }) =>
    (!direction || direction === event.direction) && behavior === event.behavior &&
    (!anyNumber || event.number !== undefined) &&
    (number === undefined || number === event.number) && (!verdict || verdict === event.verdict));
}

export function normalizeAlertStep(step) {
  // Saved alternatives from the former editor remain valid as a single step.
  if (Array.isArray(step)) return step.length && step.every(parseCondition) ? [...new Set(step)] : null;
  const definition = ALERT_BEHAVIORS.get(step?.behavior);
  if (!definition) return null;
  const { behavior, direction = "", action = "", verdict = "", family = "", number = 0, na = "", changeTo = "" } = step;
  if (!["", ...ALERT_DIRECTIONS].includes(direction) ||
    (definition.changeTo ? action !== "" || !ALERT_DIRECTIONS.includes(changeTo) : !["verify", "stop"].includes(action) || changeTo !== "") ||
    (definition.verdict ? !["", "T", "F"].includes(verdict) : verdict !== "") ||
    (definition.family ? !["", "red", "blue"].includes(family) : family !== "") ||
    (definition.numbered ? !Number.isSafeInteger(number) || number < 0 : number !== 0) ||
    (definition.na ? !["", "active", "deactive"].includes(na) : na !== "")) return null;
  // Previously saved direction-change rules may carry a source-trend filter.
  // Their target direction is now the sole directional criterion.
  return { behavior, direction: definition.changeTo ? "" : direction, action, verdict, family, number, na, changeTo };
}

export function alertStepLabel(step) {
  if (Array.isArray(step)) return step.map(alertEventLabel).join(" or ");
  const { behavior, direction, action, verdict, family, number, na, changeTo } = step;
  const title = value => value ? value[0].toUpperCase() + value.slice(1) : "";
  const label = `${ALERT_BEHAVIORS.get(behavior)?.label ?? behavior}${family ? ` ${title(family)}` : ""}${number ? ` ${number}` : ""}`;
  return [behavior !== "change-direction" && direction && title(direction), label, action && title(action), verdict && (verdict === "T" ? "True" : "False"),
    na && `N/A ${na}`, changeTo && `to ${title(changeTo)}`].filter(Boolean).join(" · ");
}

export function alertStepSummary(step) {
  function format({ label, family, number, direction, verdict, action, na, changeTo }) {
    return [label, family, number, direction, verdict && `(${verdict})`,
      action === "stop" && "Stop", na && `N/A ${na}`, changeTo && `to ${changeTo}`].filter(Boolean).join(" ");
  }
  if (Array.isArray(step)) return step.map(type => format(parseCondition(type))).join(" or ");
  return format({ ...step, label: ALERT_BEHAVIORS.get(step.behavior).label });
}

function matchesBehavior(step, event) {
  if (Array.isArray(step)) return matchesStep(step.map(parseCondition), event);
  if (!event) return false;
  const [behavior, family] = event.behavior.split(/-(?=red$|blue$)/);
  return step.behavior === behavior && (step.action || "verify") === event.action &&
    (behavior === "change-direction" || !step.direction || step.direction === event.direction) && (!step.family || step.family === family) &&
    (!ALERT_BEHAVIORS.get(behavior)?.numbered || positiveNumber(event.number)) &&
    (!step.number || step.number === event.number) && (!step.verdict || step.verdict === event.verdict) &&
    (!step.na || step.na === event.na) && (!step.changeTo || step.changeTo === event.changeTo);
}

export function normalizeAlertRule(rule) {
  const id = typeof rule?.id === "string" && rule.id;
  const name = typeof rule?.name === "string" && rule.name.trim();
  const seconds = Number(rule?.seconds);
  if (!id || !name || !Number.isInteger(seconds) || seconds < 1 || seconds > MAX_ALERT_SECONDS ||
    !Array.isArray(rule.steps) || !rule.steps.length) return null;
  const steps = rule.steps.map(normalizeAlertStep);
  if (steps.some(step => !step)) return null;
  const base = {
    id, name, enabled: rule.enabled === true, sound: rule.sound === true, seconds,
    steps,
  };
  if (rule.activatedAt !== undefined) {
    if (!Number.isSafeInteger(rule.activatedAt) || rule.activatedAt < 0 ||
      !Number.isFinite(new Date(rule.activatedAt).getTime())) return null;
    base.activatedAt = rule.activatedAt;
  }
  if (rule.scope !== undefined) {
    const scope = rule.scope;
    if (!scope || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(scope.chartId || "") || !/^[a-f0-9]{32}$/.test(scope.cacheId || "") ||
      !Number.isSafeInteger(scope.timeframe) || scope.timeframe < 1 || !Number.isSafeInteger(scope.chartTimeframe) || scope.chartTimeframe < 1 ||
      typeof scope.chartName !== "string" || !scope.chartName.trim() || !ALERT_DIRECTIONS.includes(scope.direction)) return null;
    base.scope = { chartId: scope.chartId, cacheId: scope.cacheId, timeframe: scope.timeframe, chartTimeframe: scope.chartTimeframe,
      chartName: scope.chartName, direction: scope.direction };
  }
  for (const channel of ["inApp", "desktop"]) {
    if (rule[channel] !== undefined) {
      if (typeof rule[channel] !== "boolean") return null;
      base[channel] = rule[channel];
    }
  }
  if (rule.tone !== undefined) {
    if (typeof rule.tone !== "string" || !Object.hasOwn(ALERT_TONES, rule.tone)) return null;
    base.tone = rule.tone;
  }
  if (rule.playback !== undefined) {
    if (!["timed", "unlimited"].includes(rule.playback)) return null;
    base.playback = rule.playback;
  }
  if (rule.message !== undefined) {
    if (typeof rule.message !== "string" || rule.message.length > MAX_ALERT_MESSAGE) return null;
    base.message = rule.message.trim();
  }
  if (rule.operators === undefined && steps.every(Array.isArray)) return base;
  if (!Array.isArray(rule.operators) || rule.operators.length !== steps.length - 1 ||
    !rule.operators.every(operator => ["AND", "OR"].includes(operator))) return null;
  return { ...base, operators: [...rule.operators] };
}

function alertEvents(payload, from, through) {
  const events = new Map();
  const firstBridgeTime = formatTehranMetadataTime(from).slice(0, 19);
  const resetKey = (index, time, level) => `${index}:${time}:${level}`;
  function add(direction, behavior, row, sourceTime, time, action = "verify", extra = {}) {
    if (row.calculationValid === false || !Number.isSafeInteger(time) ||
      time < from || time > through || !Number.isSafeInteger(sourceTime)) return;
    const number = positiveNumber(row.number) ? row.number : undefined;
    const hasNumberedType = behavior === "stopall" || PRIMARY.has(behavior);
    if (hasNumberedType && number === undefined) return;
    const type = hasNumberedType ? `${behavior}-${number}` : behavior;
    const key = JSON.stringify([direction, type, action, time, row.id ?? sourceTime, row.number ?? null]);
    events.set(key, { key, direction, type, time, sourceTime, behavior, number, verdict: row.trueFalse, action, ...extra });
  }
  function formationTime(value, fallback) {
    if (!value) return fallback;
    return value >= firstBridgeTime ? parseTehranMetadataTime(`${value} Asia/Tehran`) : NaN;
  }
  for (const direction of ALERT_DIRECTIONS) {
    const aggregate = payload?.directions?.[direction];
    if (!aggregate) continue;
    for (const group of aggregate.calculationSegments ?? [aggregate]) {
      const bridge = group.bridgeOutput;
      const resets = new Map((group.resets || []).map(row => [
        resetKey(row.index, row.time, row.brokenLevel), row.secondTime ?? row.time,
      ]));
      (group.reactions || []).forEach((row, index) => add(direction, "reaction", row, row.firstTime,
        formationTime(bridge?.reactions?.[index]?.structure?.breakoutCandle?.eventTime, row.breakTime)));
      (group.blueLines || []).forEach((row, index) => {
        const formedAt = bridge?.blueLines?.[index]?.formedAt;
        const resetTime = row.kind === "reset" ? resets.get(resetKey(row.sourceIndex, row.sourceTime, row.brokenLevel)) : undefined;
        const time = resetTime ?? formationTime(formedAt?.eventTime ?? formedAt?.time,
          row.kind === "reset" ? row.sourceTime : undefined);
        add(direction, "blue-line", row, row.sourceTime, time);
      });
      for (const [collection, kind] of [["aZones", "a"], ["stopAlls", "stopall"], ["sZones", "s"], ["eZones", "e"],
        ["primaryHighs", "ph"], ["primaryLows", "pl"]]) {
        (group[collection] || []).forEach((row, index) => {
          const projected = bridge?.[collection]?.[index];
          const family = kind === "s" ? row.color : kind === "e" ? row.family : null;
          if (["s", "e"].includes(kind) && !["red", "blue"].includes(family)) return;
          const behavior = family ? `${kind}-${family}` : kind;
          const verifyTime = kind === "a" ? formationTime(projected?.reaction?.confirmedAt?.eventTime, row.reactionBreakTime) : row.decisionEventTime;
          const stopTime = row.stopEventTime ?? formationTime(projected?.stop?.eventTime, undefined);
          const extra = kind === "stopall" ? { na: stopAllHasNA(row, group) ? "active" : "deactive" } : {};
          add(direction, behavior, row, row.sourceTime, verifyTime, "verify", extra);
          add(direction, behavior, row, row.sourceTime, stopTime, "stop", extra);
        });
      }
      (group.orderAudit || []).forEach((row, index) => {
        const projected = bridge?.orderAudit?.[index];
        const confirm = formationTime(projected?.structure?.breakoutCandle?.eventTime, row.confirmationEventTime ?? row.breakTime);
        const stop = row.stopHitEventTime ?? formationTime(projected?.stop?.stoppedAt?.eventTime, undefined);
        const identity = { ...row, id: `${row.direction}:${row.firstTime}:${row.breakTime}` };
        add(direction, "order-audit", identity, row.firstTime, confirm);
        add(direction, "order-audit", identity, row.firstTime, stop, "stop");
      });
      for (const row of group.trendTransitions || []) {
        if (ALERT_DIRECTIONS.includes(row.previousDirection) && ALERT_DIRECTIONS.includes(row.direction)) {
          add(row.previousDirection, "change-direction", row, row.sourceTime, row.eventTime, "verify", { changeTo: row.direction });
        }
      }
      for (const row of group.liquidity || []) {
        const active = row.activeLineVisibleFrom ?? (Object.hasOwn(row, "activeLineVisibleFrom") ? null : row.visibleFrom);
        if (!Number.isSafeInteger(active) || (row.collectedTime != null && active >= row.collectedTime)) continue;
        add(direction, "active-liquidity", row, row.sourceTime, active);
        add(direction, "active-liquidity", row, row.sourceTime, row.collectedTime, "stop");
      }
    }
  }
  return events;
}

// Left-associative expression: append an AND step to every existing path;
// an OR step can satisfy the accumulated expression independently.
function sequentialPaths(rule) {
  const paths = [[{ step: rule.steps[0], index: 0 }]];
  rule.operators.forEach((operator, index) => {
    const step = { step: rule.steps[index + 1], index: index + 1 };
    if (operator === "AND") paths.forEach(path => path.push(step));
    else paths.push([step]);
  });
  return paths;
}

function advanceExpression(rule, events, current, lanes, revalidateHistory, matches) {
  const paths = sequentialPaths(rule);
  if (revalidateHistory) {
    for (const [index, sequence] of lanes) {
      if (sequence.some((event, step) => !matchesBehavior(paths[index][step].step, current.get(event.key)))) lanes.delete(index);
    }
  }
  let lastCompleted = -Infinity;
  for (const event of events) {
    if (event.time === lastCompleted) continue;
    for (const [index, path] of paths.entries()) {
      const sequence = lanes.get(index) || [];
      if (event.time <= (sequence.at(-1)?.time ?? -Infinity) || !matchesBehavior(path[sequence.length].step, event)) continue;
      sequence.push(event);
      if (sequence.length === path.length) {
        matches.push({ rule, events: sequence, stepIndexes: path.map(({ index }) => index) });
        lanes.clear();
        lastCompleted = event.time;
        break;
      }
      lanes.set(index, sequence);
    }
  }
}

export function createAlertMonitor() {
  const partial = new Map();
  const armed = new Map();
  let frontier = null;

  return {
    baseline(through) {
      partial.clear();
      // Historical repairs reset progress but must not remove a later activation boundary.
      frontier = Number.isSafeInteger(through) ? through : null;
      for (const [id, boundary] of armed) if (frontier !== null && boundary <= frontier) armed.delete(id);
    },
    resetRule(id, through) {
      partial.delete(id);
      if (Number.isSafeInteger(through)) armed.set(id, through);
      else armed.delete(id);
    },
    progress(id) {
      return Math.max(0, ...Array.from(partial.get(id)?.values() || [], events => events.length));
    },
    advance(rules, payload, through, { revalidateHistory = false } = {}) {
      if (frontier === null || !Number.isSafeInteger(through) || through < frontier) return [];
      const active = rules.filter(rule => rule.enabled);
      if (!active.length) {
        frontier = through;
        return [];
      }
      // A new or edited rule may have been armed between shared-cache observations.
      // Its own boundary can precede the common frontier or lie beyond a stale RAW tail.
      const boundary = rule => Math.max(armed.get(rule.id) ?? frontier,
        Number.isSafeInteger(rule.activatedAt) ? Math.floor(rule.activatedAt / 1000) : -Infinity);
      let firstTime = Math.min(...active.map(rule => boundary(rule) + 1));
      if (revalidateHistory) {
        for (const lanes of partial.values()) {
          for (const sequence of lanes.values()) firstTime = Math.min(firstTime, sequence[0].time);
        }
      }
      const current = firstTime <= through ? alertEvents(payload, firstTime, through) : new Map();
      const events = [...current.values()].sort((left, right) => left.time - right.time);
      const matches = [];
      for (const rule of active) {
        const ruleEvents = events.filter(event => event.time > boundary(rule));
        if (armed.get(rule.id) <= through) armed.delete(rule.id);
        const byDirection = partial.get(rule.id) || new Map();
        partial.set(rule.id, byDirection);
        if (rule.operators) {
          advanceExpression(rule, ruleEvents, current, byDirection, revalidateHistory, matches);
          continue;
        }
        const steps = rule.steps.map(step => step.map(parseCondition));
        const directionalSteps = steps.some(step => step.some(({ direction, behavior }) => direction || PRIMARY.has(behavior)));
        if (revalidateHistory) {
          for (const [direction, sequence] of byDirection) {
            if (sequence.some((event, index) => !matchesStep(steps[index], current.get(event.key)))) byDirection.delete(direction);
          }
        }
        for (const event of ruleEvents) {
          const lane = directionalSteps ? "sequence" : event.direction;
          const sequence = byDirection.get(lane) || [];
          const previousTime = sequence.at(-1)?.time ?? -Infinity;
          if (event.time <= previousTime || !matchesStep(steps[sequence.length], event)) continue;
          sequence.push(event);
          if (sequence.length === steps.length) {
            matches.push({ rule, events: sequence });
            byDirection.delete(lane);
          } else {
            byDirection.set(lane, sequence);
          }
        }
      }
      frontier = through;
      return matches.sort((left, right) => left.events.at(-1).time - right.events.at(-1).time);
    },
  };
}
