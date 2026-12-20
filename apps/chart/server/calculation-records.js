import fs from "node:fs";
import path from "node:path";
import { writeAtomicCalculationCache } from "./calculation-cache.js";
import { formatSymbolWithBroker, shortChartId } from "../src/ui/symbol-format.js";

export const isCacheId = id => typeof id === "string" && /^[a-f0-9]{32}$/.test(id);

export function calculationDirectories(directory) {
  try {
    return fs.readdirSync(directory, { withFileTypes: true }).filter(entry => entry.isDirectory())
      .map(entry => entry.name);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return [];
  }
}

export function calculationFiles(directory) {
  try {
    return fs.readdirSync(directory, { withFileTypes: true }).filter(entry => entry.isFile())
      .map(entry => entry.name);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return [];
  }
}

export function calculationRecordFile(root, { symbol, timeframe, chartKey, cacheId }) {
  return path.join(root, symbol, "active", timeframe, chartKey, `${cacheId}.cache`);
}

export function writeCalculationRecord(file, metadata, body) {
  writeAtomicCalculationCache(file, `${JSON.stringify(metadata)}\n${body}`);
}

export function readCalculationMetadata(file) {
  let descriptor;
  try {
    descriptor = fs.openSync(file, "r");
    const bytes = Buffer.alloc(16 * 1024);
    const count = fs.readSync(descriptor, bytes);
    const boundary = bytes.subarray(0, count).indexOf(10);
    if (boundary < 0) return null;
    return JSON.parse(bytes.toString("utf8", 0, boundary));
  } catch (error) {
    if (error.code === "ENOENT" || error instanceof SyntaxError) return null;
    throw error;
  } finally {
    if (descriptor !== undefined) fs.closeSync(descriptor);
  }
}

export function parseCalculationRecord(text) {
  // Legacy records are complete JSON documents. New records put the listing
  // metadata first so opening the manager doesn't read every Engine result.
  return JSON.parse(text.slice(text.indexOf("\n") + 1));
}

const cacheNameLimit = 96;
export function normalizeCalculationName(value) {
  if (typeof value !== "string") return null;
  const name = value.trim().normalize("NFC");
  return name && name.length <= cacheNameLimit && !/\p{Cc}/u.test(name) ? name : null;
}

export function updateCalculationNames(root, entries, rename) {
  // Names follow cache IDs across Engine revisions. The registry is small
  // enough to update atomically without reading or rewriting result payloads.
  const file = path.join(root, ".cache-names");
  let original = "";
  try {
    original = fs.readFileSync(file, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const { names = {}, next = {} } = original ? JSON.parse(original) : {};
  const identities = new Map(entries.map(entry => [entry.cacheId,
    JSON.stringify(entry.chartId ? [entry.chartId] : [entry.broker, entry.sourceFile || entry.symbol])]));
  for (const id of Object.keys(names)) if (!identities.has(id)) delete names[id];
  const occupied = new Map();
  for (const [id, identity] of identities) {
    if (!occupied.has(identity)) occupied.set(identity, new Set());
    if (names[id]) occupied.get(identity).add(names[id].toLowerCase());
  }
  for (const identity of Object.keys(next)) if (!occupied.has(identity)) delete next[identity];

  for (const entry of entries.slice().reverse()) {
    const { cacheId } = entry;
    if (names[cacheId]) continue;
    const identity = identities.get(cacheId);
    const used = occupied.get(identity);
    if (entry.chartId && entry.symbol) {
      const name = `${formatSymbolWithBroker(entry)} ${shortChartId(entry.chartId)}`;
      names[cacheId] = name;
      used.add(name.toLowerCase());
      continue;
    }
    let number = next[identity] || 1;
    let name;
    do { name = `unknown-${number++}`; } while (used.has(name));
    names[cacheId] = name;
    next[identity] = number;
    used.add(name);
  }

  if (rename) {
    const { cacheId, name } = rename;
    const used = new Set([...identities].filter(([id, identity]) => id !== cacheId && identity === identities.get(cacheId))
      .map(([id]) => names[id].toLowerCase()));
    let candidate = name;
    for (let number = 2; name !== names[cacheId] && used.has(candidate.toLowerCase()); number++) {
      const suffix = ` (${number})`;
      const prefix = name.slice(0, cacheNameLimit - suffix.length).replace(/[\uD800-\uDBFF]$/u, "");
      candidate = prefix + suffix;
    }
    names[cacheId] = candidate;
  }

  const updated = JSON.stringify({ names, next });
  if ((original || entries.length) && updated !== original) writeAtomicCalculationCache(file, updated);
  return names;
}
