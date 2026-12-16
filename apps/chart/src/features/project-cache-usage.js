import { appStorageKeys } from "./indicator-cache.js";
import { isAppliedWorkspacePreference } from "./applied-settings.js";

export function cacheSize(bytes) {
  if (!Number.isFinite(bytes)) return "Size unavailable";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KiB", "MiB", "GiB", "TiB"];
  let value = bytes / 1024, unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++; }
  return `${value.toLocaleString("en", { maximumFractionDigits: 2 })} ${units[unit]}`;
}

function storageUsage(storage, keys) {
  const encode = new TextEncoder();
  return keys.reduce((total, key) => total + encode.encode(key).byteLength +
    encode.encode(storage.getItem(key) ?? "").byteLength, 0);
}

async function browserCacheUsage() {
  let count = 0, bytes = 0, complete = true;
  if (!globalThis.caches) return null;
  for (const name of await caches.keys()) {
    const cache = await caches.open(name);
    const requests = await cache.keys();
    count += requests.length;
    for (const request of requests) {
      try {
        const response = await cache.match(request);
        if (!response || response.type === "opaque") { complete = false; continue; }
        bytes += (await response.blob()).size;
      } catch { complete = false; }
    }
  }
  return { files: count, unit: "response", bytes, partial: !complete, note: "The browser does not expose its HTTP cache size." };
}

export async function collectProjectCacheUsage(serverUsage, onError) {
  const usage = {};
  const tasks = {
    "browser-cache": browserCacheUsage,
    indexeddb: async () => {
      const { usageDetails } = await navigator.storage?.estimate?.() ?? {};
      const files = (await indexedDB.databases()).length;
      return { files, unit: "database", bytes: files ? usageDetails?.indexedDB ?? null : 0,
        estimated: Number.isFinite(usageDetails?.indexedDB) && files > 0 };
    },
    "browser-storage": () => {
      const keys = appStorageKeys(localStorage);
      return { files: keys.length, unit: "entry", bytes: storageUsage(localStorage, keys) };
    },
    "session-storage": () => {
      const keys = appStorageKeys(sessionStorage);
      return { files: keys.length, unit: "entry", bytes: storageUsage(sessionStorage, keys) };
    },
  };
  await Promise.all(Object.entries(tasks).map(async ([id, measure]) => {
    try { usage[id] = await measure(); }
    catch (error) { usage[id] = null; onError?.(id, error); }
  }));
  try { Object.assign(usage, await serverUsage()); }
  catch (error) { onError?.("project-storage", error); }
  try {
    const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index));
    const belongsTo = {
      drawings: key => /^market-canvas:.*:drawings(?:$|:invalid:)/.test(key),
      preferences: key => key?.startsWith("qg:workspace-preference:v1:"),
      "applied-settings": key => key?.startsWith("qg:workspace-preference:v1:") &&
        isAppliedWorkspacePreference(key.slice("qg:workspace-preference:v1:".length)),
      "error-journal": key => key?.startsWith("tradingbot:error-outbox:"),
    };
    for (const [id, matches] of Object.entries(belongsTo)) {
      const copies = keys.filter(matches);
      if (!copies.length) continue;
      const bytes = storageUsage(localStorage, copies);
      if (usage[id]) {
        usage[id].bytes += bytes;
        usage[id].copies = copies.length;
      } else usage[id] = { files: 0, bytes, copies: copies.length, partial: true };
    }
  } catch (error) { onError?.("browser-backups", error); }
  return usage;
}
