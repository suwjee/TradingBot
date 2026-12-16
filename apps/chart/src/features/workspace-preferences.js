import { isLocalTransportFailure } from "./runtime-diagnostics.js";
import { clearAppliedBrowserSettings, isAppliedWorkspacePreference } from "./applied-settings.js";

const API = "/api/workspace-preferences";
const STORAGE_PREFIX = "qg:workspace-preference:v1:";
const RETRY_DELAY_MS = 3_000;
const SETTINGS_REVISION_KEY = "qg:workspace-settings-revision";

export function createWorkspacePreferences({ fetcher = globalThis.fetch, storage, now = Date.now, canSync = () => true, onDeferred } = {}) {
  const values = new Map();
  const saving = new Set();
  const retryAt = new Map();
  let revision = 0;

  function read(key) {
    try {
      return JSON.parse(storage?.getItem(STORAGE_PREFIX + key) || "null");
    } catch {
      return null;
    }
  }

  function write(key, entry) {
    try {
      storage?.setItem(STORAGE_PREFIX + key, JSON.stringify(entry));
    } catch { /* A writable server still preserves the preference. */ }
  }

  async function save(key) {
    if (saving.has(key)) return;
    if (!canSync()) {
      retryAt.set(key, now());
      return;
    }
    saving.add(key);
    const revisionAtSave = revision;
    try {
      let entry = values.get(key);
      while (entry?.pending) {
        const settingsResetId = isAppliedWorkspacePreference(key) ? storage?.getItem(SETTINGS_REVISION_KEY) : undefined;
        const body = JSON.stringify({ key, value: entry.value, ...(settingsResetId && { settingsResetId }) });
        const response = await fetcher(API, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body,
          keepalive: new TextEncoder().encode(body).length <= 64 * 1024,
          signal: AbortSignal.timeout(5_000),
        });
        if (revision !== revisionAtSave) return;
        if (response.status >= 500) {
          retryAt.set(key, now() + RETRY_DELAY_MS);
          return;
        }
        retryAt.delete(key);
        if (response.status === 409 && isAppliedWorkspacePreference(key)) {
          await load();
          return;
        }
        if (!response.ok) return;
        if (values.get(key) === entry) {
          entry.pending = false;
          if (JSON.stringify(read(key)?.value) === JSON.stringify(entry.value)) write(key, entry);
        }
        entry = values.get(key);
      }
    } catch (error) {
      if (revision !== revisionAtSave || !values.get(key)?.pending) return;
      if (isLocalTransportFailure(error)) {
        if (!retryAt.has(key)) onDeferred?.(key, error);
        retryAt.set(key, now() + RETRY_DELAY_MS);
      } else {
        retryAt.delete(key);
        onDeferred?.(key, error);
      }
    }
    finally { saving.delete(key); }
  }

  async function retryPending() {
    const when = now();
    await Promise.all([...retryAt].filter(([, due]) => due <= when).map(([key]) => save(key)));
  }

  function get(key, fallback = null) {
    return (values.get(key) || read(key))?.value ?? fallback;
  }

  function set(key, value) {
    const snapshot = JSON.stringify(value);
    const existing = values.get(key) || read(key);
    if (existing && JSON.stringify(existing.value) === snapshot) {
      if (existing.pending) {
        values.set(key, existing);
        void save(key);
      }
      return;
    }
    const entry = { value: JSON.parse(snapshot), pending: true };
    values.set(key, entry);
    write(key, entry);
    void save(key);
  }

  async function load() {
    const current = revision;
    try {
      const response = await fetcher(API, { cache: "no-store", signal: AbortSignal.timeout(3_000) });
      if (response.ok) {
        const { preferences, settingsResetId } = await response.json();
        if (current !== revision) return;
        if (settingsResetId && storage?.getItem(SETTINGS_REVISION_KEY) !== settingsResetId) {
          discard(isAppliedWorkspacePreference);
          clearAppliedBrowserSettings(storage, globalThis.sessionStorage);
          storage?.setItem(SETTINGS_REVISION_KEY, settingsResetId);
        }
        for (const [key, value] of Object.entries(preferences || {})) {
          if (values.has(key) || read(key)?.pending) continue;
          const entry = { value, pending: false };
          values.set(key, entry);
          write(key, entry);
        }
      }
    } catch { /* Browser preferences remain available offline. */ }
    if (current !== revision) return;
    try {
      for (let index = 0; index < storage?.length; index++) {
        const storageKey = storage.key(index);
        if (!storageKey?.startsWith(STORAGE_PREFIX)) continue;
        const key = storageKey.slice(STORAGE_PREFIX.length);
        const entry = values.get(key) || read(key);
        if (!entry?.pending) continue;
        values.set(key, entry);
        void save(key);
      }
    } catch { /* Browser storage can be disabled. */ }
  }

  function syncStorage(storageKey) {
    if (!storageKey?.startsWith(STORAGE_PREFIX)) return null;
    const key = storageKey.slice(STORAGE_PREFIX.length);
    const entry = read(key);
    if (!entry) {
      values.delete(key);
      retryAt.delete(key);
      revision += 1;
      return null;
    }
    if (!entry || JSON.stringify(values.get(key)?.value) === JSON.stringify(entry.value)) return null;
    values.set(key, entry);
    return key;
  }

  function discard(matches) {
    revision += 1;
    for (const key of values.keys()) if (matches(key)) values.delete(key);
    for (const key of retryAt.keys()) if (matches(key)) retryAt.delete(key);
    const keys = Array.from({ length: storage?.length || 0 }, (_, index) => storage.key(index));
    for (const key of keys) if (key?.startsWith(STORAGE_PREFIX) && matches(key.slice(STORAGE_PREFIX.length))) storage.removeItem(key);
  }

  async function clear(scope) {
    const applied = scope === "settings";
    const response = await fetcher(applied ? API + "?scope=settings" : API, { method: "DELETE", signal: AbortSignal.timeout(8_000) });
    if (!response.ok) throw new Error(`Workspace preferences clear HTTP ${response.status}`);
    discard(applied ? isAppliedWorkspacePreference : () => true);
    if (applied) {
      const { settingsResetId } = await response.json();
      if (settingsResetId) storage?.setItem(SETTINGS_REVISION_KEY, settingsResetId);
    }
  }

  return { get, set, load, retryPending, syncStorage, clear };
}
