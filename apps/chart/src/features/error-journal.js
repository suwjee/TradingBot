import { scrubDiagnostic } from "./diagnostic-details.js";

const API = "/api/error-journal";
const KEY = "tradingbot:error-outbox:";
const REQUEST_TIMEOUT_MS = 5_000;
const RETRY_DELAY_MS = 300;

async function retryTransport(request) {
  try {
    return await request();
  } catch (error) {
    if (!(error instanceof TypeError) && error?.name !== "TimeoutError") throw error;
    await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS));
    return request();
  }
}

export function createErrorJournalClient({ storage, fetcher = globalThis.fetch, changed }) {
  const pending = new Map();
  const saved = new Map();
  let queue = Promise.resolve();
  let reloading = null;
  let flushing = null;

  function notify() {
    const entries = new Map([...pending, ...saved]);
    changed([...entries.values()].sort((a, b) => b.recordedAt - a.recordedAt));
  }

  function storageKeys() {
    try { return Array.from({ length: storage?.length ?? 0 }, (_, i) => storage.key(i)).filter(key => key?.startsWith(KEY)); }
    catch { return []; }
  }

  function enqueue(operation) {
    const result = queue.then(operation);
    queue = result.catch(() => {});
    return result;
  }

  async function flush() {
    for (const [id, entry] of pending) {
      const body = JSON.stringify(entry);
      // The server deduplicates diagnostic writes by ID when a response is lost.
      const response = await retryTransport(() => fetcher(API, { method: "POST",
        headers: { "Content-Type": "application/json" }, body, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }));
      if (!response.ok) throw new Error(`Error journal save HTTP ${response.status}`);
      pending.delete(id);
      saved.set(id, entry);
      try { storage?.removeItem(KEY + id); } catch { /* server copy is durable */ }
    }
  }

  function record(input, { flushNow = true } = {}) {
    if (input.level !== "ERROR") return Promise.resolve();
    const entry = scrubDiagnostic(input);
    pending.set(entry.id, entry);
    try { storage?.setItem(KEY + entry.id, JSON.stringify(entry)); } catch { /* try the server copy below */ }
    notify();
    if (!flushNow) return Promise.resolve();
    if (!flushing) flushing = enqueue(flush).finally(() => { flushing = null; });
    return flushing;
  }

  function reload() {
    if (reloading) return reloading;
    const operation = enqueue(async () => {
      for (const key of storageKeys()) {
        try {
          const entry = JSON.parse(storage.getItem(key));
          if (entry?.id && entry.level === "ERROR") pending.set(entry.id, entry);
          else if (entry?.level === "WARN") storage.removeItem(key);
        } catch { /* preserve the outbox entry */ }
      }
      notify();
      const { entries } = await retryTransport(async () => {
        const response = await fetcher(API, { cache: "no-store", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
        if (!response.ok) throw new Error(`Error journal load HTTP ${response.status}`);
        return response.json();
      });
      saved.clear();
      for (const entry of entries) if (entry.level === "ERROR") saved.set(entry.id, entry);
      notify();
      await flush();
    });
    const shared = operation.finally(() => {
      if (reloading === shared) reloading = null;
    });
    reloading = shared;
    return shared;
  }

  function clear() {
    reloading = null;
    return enqueue(async () => {
      const response = await fetcher(API, { method: "DELETE", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
      if (!response.ok) throw new Error(`Error journal clear HTTP ${response.status}`);
      for (const key of storageKeys()) {
        try { storage.removeItem(key); } catch { /* reachable records can be cleared */ }
      }
      pending.clear();
      saved.clear();
      notify();
    });
  }

  return { record, reload, clear };
}
