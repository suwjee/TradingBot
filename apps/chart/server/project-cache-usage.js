import fs from "node:fs";
import path from "node:path";
import { isAppliedWorkspacePreference } from "../src/features/applied-settings.js";

export function storedFileUsage(target, include = () => true) {
  const stat = fs.lstatSync(target, { throwIfNoEntry: false });
  if (!stat || stat.isSymbolicLink()) return { files: 0, bytes: 0 };
  if (stat.isFile()) {
    return include(path.basename(target)) ? { files: 1, bytes: stat.size } : { files: 0, bytes: 0 };
  }
  const total = { files: 0, bytes: 0 };
  if (stat.isDirectory()) {
    for (const name of fs.readdirSync(target)) {
      const { files, bytes } = storedFileUsage(path.join(target, name), include);
      total.files += files;
      total.bytes += bytes;
    }
  }
  return total;
}

export function projectCacheUsage({ cache, tmp, secret }) {
  const exports = path.join(tmp, "faraz-candle-exports");
  const preferences = path.join(cache, "workspace-preferences.json");
  let appliedSettings = { files: 0, bytes: 0, unit: "entry" };
  try {
    const stored = JSON.parse(fs.readFileSync(preferences, "utf8"));
    const settings = Object.entries(stored.preferences).filter(([key]) => isAppliedWorkspacePreference(key));
    if (settings.length) appliedSettings = { ...appliedSettings, files: settings.length,
      bytes: Buffer.byteLength(JSON.stringify(Object.fromEntries(settings))) };
  } catch (error) {
    if (error.code !== "ENOENT") appliedSettings.partial = true;
  }
  return {
    calculations: storedFileUsage(path.join(cache, "indicator-calculations")),
    drawings: storedFileUsage(path.join(cache, "drawings")),
    templates: storedFileUsage(path.join(cache, "indicator-templates", "templates.json")),
    preferences: storedFileUsage(preferences),
    "applied-settings": appliedSettings,
    "error-journal": storedFileUsage(path.join(cache, "error-journal.jsonl")),
    "forex-calendar": storedFileUsage(path.join(cache, "forex-calendar.json")),
    temporary: storedFileUsage(exports, name => /\.json\.tmp$/i.test(name)),
    "response-captures": storedFileUsage(exports, name => /\.faraz-responses\.ndjson$/i.test(name)),
    secret: storedFileUsage(path.join(secret, "faraz-session.dpapi.json")),
  };
}
