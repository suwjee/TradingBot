import { lowerBoundTime } from "../../chart/lod.js";

export const MAX_PRICE_ALERT_NAME = 80;

export function uniquePriceAlertName(existing, original) {
  const taken = new Set(existing.map(name => name.trim().toLowerCase()));
  for (let index = 1; ; index++) {
    const suffix = index === 1 ? " - copy" : ` - copy ${index}`;
    const candidate = original
      ? `${original.slice(0, MAX_PRICE_ALERT_NAME - suffix.length).trimEnd()}${suffix}`
      : `alert-${index}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

export function advancePriceRules(rules, candles, { after, now, timeframe }) {
  const triggered = [];
  let changed = false;
  const next = rules.map(rule => {
    if (!rule.enabled || (rule.expiresAt !== null && now >= rule.expiresAt)) return rule;
    const baseline = Math.max(after, rule.armedAfter, rule.lastTriggeredAt ?? 0);
    let start = lowerBoundTime(candles, baseline);
    if (candles[start]?.time === baseline) start++;
    if (start >= candles.length) return rule;

    let previousSide = 0;
    for (let index = start - 1; index >= 0 && !previousSide; index--) {
      previousSide = Math.sign(candles[index].close - rule.price);
    }
    let updated = rule;
    for (let index = start; index < candles.length; index++) {
      const candle = candles[index];
      if (candle.time + timeframe > now) break;
      const side = Math.sign(candle.close - rule.price);
      if (side === 0) continue;
      const crosses = previousSide !== 0 && side !== previousSide;
      previousSide = side;
      if (!crosses) continue;
      triggered.push({ rule, candle });
      updated = { ...rule, lastTriggeredAt: candle.time, enabled: rule.repeat === "every" };
      changed = true;
      if (!updated.enabled) break;
    }
    return updated;
  });
  triggered.sort((left, right) => left.candle.time - right.candle.time);
  return { rules: changed ? next : rules, triggered };
}
