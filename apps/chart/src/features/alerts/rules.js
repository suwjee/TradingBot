import { formatTehranMetadataTime, parseTehranMetadataTime } from "../raw-file-contract.js";

export const DEFAULT_ALERT_SECONDS = 3;
export const MAX_ALERT_SECONDS = 300;

export const ALERT_DIRECTIONS = ["bullish", "bearish"];
export const ALERT_BEHAVIORS = new Map([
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
  const definition = ALERT_BEHAVIORS.get(behavior);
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
  const definition = ALERT_BEHAVIORS.get(behavior);
  return formatEventLabel({
    behavior, direction: PRIMARY.has(behavior) ? undefined : direction,
    label: definition?.label ?? LEGACY_LABELS.get(behavior),
    number: definition?.numbered ? number : undefined,
    verdict: definition && behavior !== "a" && (verdict === "T" || verdict === "F") ? verdict : undefined,
  });
}

function formatEventLabel({ direction, behavior, number, verdict, label }) {
  const base = number ? `${label}${behavior.startsWith("e-") ? " " : "-"}${number}`
    : behavior.startsWith("e-") && !verdict ? `${label} family` : label;
  const scope = direction ? `${direction === "bullish" ? "Bullish" : "Bearish"} ` : "";
  return `${scope}${base}${verdict ? ` (${verdict})` : ""}`;
}

function matchesStep(alternatives, event) {
  return event && alternatives.some(({ direction, behavior, number, verdict, anyNumber }) =>
    (!direction || direction === event.direction) && behavior === event.behavior &&
    (!anyNumber || event.number !== undefined) &&
    (number === undefined || number === event.number) && (!verdict || verdict === event.verdict));
}

export function normalizeAlertRule(rule) {
  const id = typeof rule?.id === "string" && rule.id;
  const name = typeof rule?.name === "string" && rule.name.trim();
  const seconds = Number(rule?.seconds);
  if (!id || !name || !Number.isInteger(seconds) || seconds < 1 || seconds > MAX_ALERT_SECONDS ||
    !Array.isArray(rule.steps) || !rule.steps.length ||
    rule.steps.some(step => !Array.isArray(step) || !step.length ||
      step.some(type => !parseCondition(type)))) return null;
  return {
    id, name, enabled: rule.enabled === true, sound: rule.sound === true, seconds,
    steps: rule.steps.map(step => [...new Set(step)]),
  };
}

function alertEvents(payload, from, through) {
  const events = new Map();
  const firstBridgeTime = formatTehranMetadataTime(from).slice(0, 19);
  const resetKey = (index, time, level) => `${index}:${time}:${level}`;
  function add(direction, behavior, row, sourceTime = row.sourceTime, time = row.decisionEventTime) {
    if (row.calculationValid === false || !Number.isSafeInteger(time) ||
      time < from || time > through || !Number.isSafeInteger(sourceTime)) return;
    const number = positiveNumber(row.number) ? row.number : undefined;
    const hasNumberedType = behavior === "stopall" || PRIMARY.has(behavior);
    if (hasNumberedType && number === undefined) return;
    const type = hasNumberedType ? `${behavior}-${number}` : behavior;
    const key = JSON.stringify([direction, type, time, sourceTime, row.number ?? null]);
    events.set(key, { key, direction, type, time, behavior, number, verdict: row.trueFalse });
  }
  function formationTime(value, fallback) {
    if (!value) return fallback;
    return value >= firstBridgeTime ? parseTehranMetadataTime(`${value} Asia/Tehran`) : NaN;
  }
  for (const direction of ALERT_DIRECTIONS) {
    const group = payload?.directions?.[direction];
    if (!group) continue;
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
    (group.aZones || []).forEach((row, index) => add(direction, "a", row, row.sourceTime,
      formationTime(bridge?.aZones?.[index]?.reaction?.confirmedAt?.eventTime, row.reactionBreakTime)));
    for (const row of group.stopAlls || []) add(direction, "stopall", row);
    for (const row of group.sZones || []) {
      if (row.color === "blue" || row.color === "red") add(direction, `s-${row.color}`, row);
    }
    for (const row of group.eZones || []) {
      if (row.family === "blue" || row.family === "red") add(direction, `e-${row.family}`, row);
    }
    for (const row of group.primaryHighs || []) add(direction, "ph", row);
    for (const row of group.primaryLows || []) add(direction, "pl", row);
  }
  return events;
}

export function createAlertMonitor() {
  const partial = new Map();
  let frontier = null;

  return {
    baseline(through) {
      partial.clear();
      // The RAW tail is the boundary between history and subsequent observed events.
      frontier = Number.isSafeInteger(through) ? through : null;
    },
    resetRule(id) { partial.delete(id); },
    progress(id) {
      return Math.max(0, ...Array.from(partial.get(id)?.values() || [], events => events.length));
    },
    advance(rules, payload, through, { revalidateHistory = false } = {}) {
      if (frontier === null || !Number.isSafeInteger(through) || through < frontier) return [];
      if (!rules.some(rule => rule.enabled)) {
        frontier = through;
        return [];
      }
      let firstTime = frontier + 1;
      if (revalidateHistory) {
        for (const lanes of partial.values()) {
          for (const sequence of lanes.values()) firstTime = Math.min(firstTime, sequence[0].time);
        }
      }
      const current = alertEvents(payload, firstTime, through);
      const events = [...current.values()]
        .filter(event => event.time > frontier)
        .sort((left, right) => left.time - right.time);
      frontier = through;
      const matches = [];
      for (const rule of rules) {
        if (!rule.enabled) continue;
        const steps = rule.steps.map(step => step.map(parseCondition));
        const directionalSteps = steps.some(step => step.some(({ direction, behavior }) => direction || PRIMARY.has(behavior)));
        const byDirection = partial.get(rule.id) || new Map();
        partial.set(rule.id, byDirection);
        if (revalidateHistory) {
          for (const [direction, sequence] of byDirection) {
            if (sequence.some((event, index) => !matchesStep(steps[index], current.get(event.key)))) byDirection.delete(direction);
          }
        }
        for (const event of events) {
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
      return matches.sort((left, right) => left.events.at(-1).time - right.events.at(-1).time);
    },
  };
}
