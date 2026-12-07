import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createErrorJournalClient } from "../../src/features/error-journal.js";
import { createErrorJournal } from "../../server/error-journal.js";

test("a torn journal line preserves prior and subsequent diagnostics across restart", async t => {
  const cache = fs.mkdtempSync(path.join(os.tmpdir(), "error-journal-torn-"));
  t.after(() => fs.rmSync(cache, { force: true, recursive: true }));
  const previous = createErrorJournal(cache);
  previous.report("ERROR", "BEFORE_TERMINATION", new Error("Before termination"));
  fs.appendFileSync(path.join(cache, "error-journal.jsonl"), '{"incomplete');
  createErrorJournal(cache).report("ERROR", "AFTER_RESTART", new Error("After restart"));
  let body;
  await createErrorJournal(cache).api({ method: "GET" }, {
    writeHead(status) { assert.equal(status, 200); },
    end(text) { body = JSON.parse(text); },
  });
  assert.deepEqual(body.entries.map(item => item.event), [
    "BEFORE_TERMINATION", "DAMAGED_JOURNAL_RECORD", "AFTER_RESTART",
  ]);
});

test("overlapping journal reloads share a request and recover after a timeout", async () => {
  const saved = { id: "stored-diagnostic", recordedAt: 1, level: "ERROR" };
  const requests = [];
  let visible;
  const journal = createErrorJournalClient({
    changed: entries => { visible = entries; },
    fetcher: async (_url, { signal }) => {
      requests.push(signal);
      if (requests.length === 1) throw new DOMException("signal timed out", "TimeoutError");
      return Response.json({ entries: [saved] });
    },
  });

  const first = journal.reload();
  await Promise.resolve();
  const focused = journal.reload();
  const opened = journal.reload();
  await Promise.all([first, focused, opened]);

  assert.equal(requests.length, 2);
  assert.notEqual(requests[0], requests[1]);
  assert.deepEqual(visible, [saved]);
});

test("warnings and launcher disconnects stay out of displayed history, including legacy records", async () => {
  const key = "tradingbot:error-outbox:legacy-warning";
  const data = new Map([[key, JSON.stringify({ id: "legacy-warning", level: "WARN" })]]);
  const outage = { id: "legacy-outage", event: "LAUNCHER_DISCONNECTED", level: "ERROR", recordedAt: 1 };
  data.set("tradingbot:error-outbox:" + outage.id, JSON.stringify(outage));
  const calls = [];
  let visible;
  const journal = createErrorJournalClient({
    storage: {
      get length() { return data.size; },
      key(index) { return [...data.keys()][index]; },
      getItem: key => data.get(key),
      setItem: (key, value) => data.set(key, value),
      removeItem: key => data.delete(key),
    },
    changed: entries => { visible = entries; },
    fetcher: async (_url, { method = "GET" }) => {
      calls.push(method);
      const forwarded = { ...outage, id: "forwarded-outage", event: "VITE_ERROR",
        error: "[console.error] [CHART] [ERROR] LAUNCHER_DISCONNECTED" };
      return Response.json({ entries: [{ id: "server-warning", level: "WARN" }, outage, forwarded, { id: "error", level: "ERROR", recordedAt: 2 }] });
    },
  });
  await journal.record({ id: "new-warning", level: "WARN" });
  await journal.record({ ...outage, id: "new-outage" });
  await journal.reload();
  assert.deepEqual(calls, ["GET"]);
  assert.deepEqual(visible.map(entry => entry.id), ["error"]);
  assert.equal(data.size, 0);
});

test("reloading after a clear reads the cleared journal", async () => {
  const calls = [];
  const journal = createErrorJournalClient({
    changed() {},
    fetcher: async (_url, { method = "GET" }) => {
      calls.push(method);
      return Response.json(method === "GET" ? { entries: [] } : { cleared: true });
    },
  });
  const load = journal.reload();
  const clear = journal.clear();
  const afterClear = journal.reload();
  await Promise.all([load, clear, afterClear]);
  assert.deepEqual(calls, ["GET", "DELETE", "GET"]);
});

test("a diagnostic save retries with the same ID and drains the browser outbox after acknowledgment", async () => {
  const data = new Map();
  const storage = {
    setItem(key, value) { data.set(key, value); },
    removeItem(key) { data.delete(key); },
  };
  const payloads = [];
  const journal = createErrorJournalClient({
    storage,
    changed() {},
    fetcher: async (_url, { body }) => {
      payloads.push(JSON.parse(body));
      assert.equal(data.size, 1);
      if (payloads.length === 1) throw new TypeError("Failed to fetch");
      return Response.json({ saved: true });
    },
  });
  await journal.record({ id: "local-diagnostic", event: "TEST_FAILURE", level: "ERROR", recordedAt: 1 });
  assert.equal(payloads.length, 2);
  assert.deepEqual(payloads[0], payloads[1]);
  assert.equal(data.size, 0);
});

test("a persistent journal outage stops after one retry and permits a later reload", async () => {
  let attempts = 0;
  let online = false;
  const journal = createErrorJournalClient({
    changed() {},
    fetcher: async () => {
      attempts++;
      if (!online) throw new TypeError("Failed to fetch");
      return Response.json({ entries: [] });
    },
  });
  await assert.rejects(journal.reload(), TypeError);
  assert.equal(attempts, 2);
  online = true;
  await journal.reload();
  assert.equal(attempts, 3);
});
