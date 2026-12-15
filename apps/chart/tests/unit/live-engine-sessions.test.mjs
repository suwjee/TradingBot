import assert from "node:assert/strict";
import test from "node:test";
import { createLiveEngineSessions, startLiveEngineWorker } from "../../server/live-engine-sessions.js";
import { createCalculationCoordinator } from "../../server/calculation-coordinator.js";

const indicator = marker => ({ timeframe: 30, directions: { bullish: { marker } } });
const seedArgs = { chartId: "chart", sourceFingerprint: "engine", request: { from: 100 } };

function fixture(t, options = {}) {
  const sessions = createLiveEngineSessions(options);
  t.after(sessions.close);
  let closes = 0;
  const paths = [];
  const worker = (ready = true) => ({
    seed: Promise.resolve({ type: "seed", payload: indicator("seed"), ready }),
    async update(bytes) { const marker = bytes.toString(); paths.push(marker); return indicator(marker); },
    close() { closes += 1; },
  });
  return { sessions, paths, worker, get closes() { return closes; } };
}

function snapshot(sessionId, overrides = {}) {
  return { sessionId, chartId: "chart", sourceFingerprint: "engine",
    rawSha256: "digest", data: "current.json", ...overrides };
}

const publishPayload = (payload, request) => ({ payload, request });
const validate = async includeBytes => includeBytes ? Buffer.from("current.json") : undefined;
const defaultHooks = { validate, publish: publishPayload };

test("temporarily detached native checkpoints require matching range, RAW and result proofs", async t => {
  let time = 0;
  const f = fixture(t, { checkpointTtlMs: 100, now: () => time });
  const owner = { ...seedArgs, tabId: "owner", cacheId: "saved", sharingKey: "range", rawSha256: "raw" };
  const proof = { rawSha256: "raw", to: 150, resultDigest: "accepted" };
  const { sessionId } = await f.sessions.seed(owner, f.worker);
  f.sessions.recordCheckpoint(sessionId, proof);
  f.sessions.release({ ...owner, sessionId, retainCheckpoint: true });
  assert.equal(f.closes, 0);
  assert.throws(() => f.sessions.keepAlive({ ...owner, sessionId }), { code: "LIVE_SESSION_EXPIRED" });
  const restore = { ...owner, tabId: "restored", proof };
  assert.equal(f.sessions.resume({ ...restore, sharingKey: "different range" }), null);
  for (const mismatch of [{ rawSha256: "different raw" }, { resultDigest: "different result" }, { to: 160 }]) {
    assert.equal(f.sessions.resume({ ...restore, proof: { ...proof, ...mismatch } }), null);
  }
  const resumed = f.sessions.resume(restore);
  assert.ok(resumed && resumed !== sessionId);
  assert.deepEqual(await f.sessions.advance(snapshot(resumed, restore), defaultHooks), {
    payload: indicator("current.json"), request: owner.request,
  });
  f.sessions.release({ ...restore, sessionId: resumed, retainCheckpoint: true });
  time += 100;
  assert.equal(f.sessions.resume(restore), null);
  assert.equal(f.closes, 1);
});

test("verified RAW deltas use the retained worker and retry a rejected delta with the full snapshot", async t => {
  const f = fixture(t);
  const updates = [];
  const { sessionId } = await f.sessions.seed({ ...seedArgs, rawSha256: "seed-digest" }, () => ({
    ...f.worker(),
    async update(bytes, digest, base) {
      updates.push([bytes.toString(), digest, base]);
      if (base === "first-digest") throw Object.assign(new Error("Wrong prefix"), { code: "RAW_DELTA_MISMATCH" });
      return indicator(digest);
    },
  }));
  const checks = [];
  const hooks = {
    readAppend: base => Buffer.from(`append from ${base}`),
    validate: async (includeBytes, delta) => {
      checks.push([includeBytes, Boolean(delta)]);
      return validate(includeBytes);
    },
    publish: publishPayload,
  };
  await f.sessions.advance(snapshot(sessionId, { rawSha256: "first-digest" }), hooks);
  const result = await f.sessions.advance(snapshot(sessionId, { rawSha256: "second-digest" }), hooks);
  assert.deepEqual(updates, [
    ["append from seed-digest", "first-digest", "seed-digest"],
    ["append from first-digest", "second-digest", "first-digest"],
    ["current.json", "second-digest", undefined],
  ]);
  assert.deepEqual(checks, [[false, true], [false, true], [false, true], [true, false], [false, false]]);
  assert.equal(result.payload.directions.bullish.marker, "second-digest");
  assert.equal(f.closes, 0);
});

test("an unsupported seed returns its ordinary result without issuing a live token", async t => {
  const f = fixture(t);
  const seed = await f.sessions.seed(seedArgs, () => f.worker(false));
  assert.deepEqual(seed, { payload: indicator("seed"), sessionId: null });
  assert.equal(f.closes, 1);
});

test("a token is scoped to the same chart and Engine fingerprint", async t => {
  const f = fixture(t);
  const { sessionId } = await f.sessions.seed(seedArgs, f.worker);
  assert.match(sessionId, /^[a-f0-9]{32}$/);
  await assert.rejects(f.sessions.advance(snapshot(sessionId, { chartId: "other" }), defaultHooks), { status: 410 });
  assert.equal(f.closes, 0);
  await assert.rejects(f.sessions.advance(snapshot(sessionId, { sourceFingerprint: "different" }), defaultHooks), { status: 409 });
  await assert.rejects(f.sessions.advance(snapshot(sessionId), defaultHooks), { status: 410 });
  assert.equal(f.closes, 1);
  assert.deepEqual(f.paths, []);
});

test("a same-RAW request runs the worker and publishes a new result", async t => {
  const f = fixture(t);
  const { sessionId } = await f.sessions.seed(seedArgs, f.worker);
  let validated = 0, published = 0;
  const hooks = { validate: async includeBytes => { validated += 1; return validate(includeBytes); }, publish: (...args) => {
    published += 1;
    return publishPayload(...args);
  } };
  const first = await f.sessions.advance(snapshot(sessionId), hooks);
  const replay = await f.sessions.advance(snapshot(sessionId), hooks);
  assert.notEqual(replay, first);
  assert.equal(replay.payload.directions.bullish.marker, "current.json");
  assert.equal(replay.request.from, 100);
  assert.deepEqual(f.paths, ["current.json", "current.json"]);
  assert.equal(published, 2);
  assert.equal(validated, 4);
});

test("a failed report write can retry with a fresh calculation", async t => {
  const f = fixture(t);
  const { sessionId } = await f.sessions.seed(seedArgs, f.worker);
  await assert.rejects(f.sessions.advance(snapshot(sessionId), {
    validate, publish: () => { throw new Error("Could not write report"); },
  }), /Could not write report/);
  const result = await f.sessions.advance(snapshot(sessionId), defaultHooks);
  assert.equal(result.payload.directions.bullish.marker, "current.json");
  assert.deepEqual(f.paths, ["current.json", "current.json"]);
});

test("a transient RAW race retains the same Engine checkpoint for retry", async t => {
  const f = fixture(t);
  let calls = 0;
  const { sessionId } = await f.sessions.seed(seedArgs, () => ({
    ...f.worker(),
    async update(_bytes, sha256) {
      assert.equal(sha256, "digest");
      if (++calls === 1) throw Object.assign(new Error("RAW changed"), { code: "RAW_RETRY" });
      return indicator("accepted");
    },
  }));
  await assert.rejects(f.sessions.advance(snapshot(sessionId), defaultHooks), { code: "RAW_RETRY" });
  assert.equal((await f.sessions.advance(snapshot(sessionId), defaultHooks)).payload.directions.bullish.marker, "accepted");
  assert.equal(f.closes, 0);
});

test("overlapping advances are serialized and identical requests share a result", async t => {
  const f = fixture(t);
  let complete;
  const { sessionId } = await f.sessions.seed(seedArgs, () => ({
    ...f.worker(),
    update: () => new Promise(resolve => { complete = resolve; }),
  }));
  const first = f.sessions.advance(snapshot(sessionId), defaultHooks);
  const same = f.sessions.advance(snapshot(sessionId), defaultHooks);
  await assert.rejects(f.sessions.advance(snapshot(sessionId, { rawSha256: "other" }), defaultHooks), { status: 429 });
  complete(indicator("done"));
  assert.equal(await first, await same);
});

test("live advances share the calculation slots and read RAW only when admitted", async t => {
  const f = fixture(t);
  const coordinator = createCalculationCoordinator();
  t.after(coordinator.close);
  const first = await f.sessions.seed(seedArgs, f.worker);
  const second = await f.sessions.seed({ ...seedArgs, tabId: "other" }, f.worker);
  let finishManual;
  const manual = coordinator.run(Symbol(), () => new Promise(resolve => { finishManual = resolve; }));
  const reads = [];
  const hooks = {
    ...defaultHooks,
    validate: async includeBytes => {
      if (includeBytes) reads.push("read");
      return validate(includeBytes);
    },
    schedule: work => coordinator.run(Symbol(), work),
  };
  const left = f.sessions.advance(snapshot(first.sessionId), hooks);
  const duplicate = f.sessions.advance(snapshot(first.sessionId), hooks);
  const right = f.sessions.advance(snapshot(second.sessionId, { tabId: "other" }), hooks);
  const admission = coordinator.stats();
  const beforeRelease = reads.length;
  finishManual();
  await manual;
  assert.equal(await left, await duplicate);
  await right;
  assert.deepEqual(admission, { active: 1, pending: 2, inFlight: 3 });
  assert.equal(beforeRelease, 0);
  assert.equal(reads.length, 2);
  await f.sessions.advance(snapshot(first.sessionId), hooks);
  assert.equal(reads.length, 3);
  // Recovery already owning the only slot may continue its worker inline.
  await coordinator.run(Symbol(), () => f.sessions.advance(snapshot(first.sessionId), defaultHooks));
  assert.equal(f.paths.length, 4);
});

test("abandoned queued Live replay performs no read or worker update and leaves the checkpoint available", async t => {
  const f = fixture(t);
  const coordinator = createCalculationCoordinator();
  t.after(coordinator.close);
  const first = await f.sessions.seed(seedArgs, f.worker);
  const second = await f.sessions.seed({ ...seedArgs, tabId: "other" }, f.worker);
  let finishManual;
  const manual = coordinator.run(Symbol(), () => new Promise(resolve => { finishManual = resolve; }));
  const client = new AbortController();
  const reads = [];
  const hooks = {
    ...defaultHooks,
    validate: async includeBytes => {
      if (includeBytes) reads.push("read");
      return validate(includeBytes);
    },
    schedule: (work, options) => coordinator.run(Symbol(), work, undefined, options),
  };
  const abandoned = f.sessions.advance(snapshot(first.sessionId), { ...hooks, signal: client.signal });
  const next = f.sessions.advance(snapshot(second.sessionId, { tabId: "other" }), hooks);
  const result = Promise.allSettled([abandoned, next]);
  client.abort();
  const pendingAfterDisconnect = coordinator.stats().pending;
  finishManual();
  await manual;
  const [left, right] = await result;
  assert.equal(pendingAfterDisconnect, 1);
  assert.equal(left.reason?.name, "AbortError");
  assert.equal(right.status, "fulfilled");
  assert.deepEqual(reads, ["read"]);
  assert.deepEqual(f.paths, ["current.json"]);
  assert.equal(f.closes, 0);
  assert.doesNotThrow(() => f.sessions.keepAlive(snapshot(first.sessionId)));
});

test("a disconnected Live caller stops receiving progress while its identical retry keeps the worker", async t => {
  const f = fixture(t);
  const client = new AbortController();
  const firstEvents = [], nextEvents = [];
  let complete;
  let receivedSignal;
  const { sessionId } = await f.sessions.seed(seedArgs, () => ({
    ...f.worker(),
    update(_bytes, _sha256, _base, report, signal) {
      receivedSignal = signal;
      report("started");
      return new Promise(resolve => { complete = () => { report("finished"); resolve(indicator("result")); }; });
    },
  }));
  const first = f.sessions.advance(snapshot(sessionId), { ...defaultHooks, reportProgress: event => firstEvents.push(event), signal: client.signal });
  await Promise.resolve();
  const next = f.sessions.advance(snapshot(sessionId), { ...defaultHooks, reportProgress: event => nextEvents.push(event) });
  const result = Promise.allSettled([first, next]);
  client.abort();
  complete();
  const [left, right] = await result;
  assert.equal(left.reason?.name, "AbortError");
  assert.equal(right.status, "fulfilled");
  assert.equal(receivedSignal?.aborted, false);
  assert.deepEqual(firstEvents, ["started"]);
  assert.deepEqual(nextEvents, ["started", "finished"]);
  assert.equal(f.closes, 0);
});

test("bounded sessions evict idle workers and expired checkpoints cannot continue", async t => {
  let now = 0;
  const f = fixture(t, { maxSessions: 1, idleTtlMs: 1_000, now: () => now });
  const first = await f.sessions.seed(seedArgs, f.worker);
  const second = await f.sessions.seed(seedArgs, f.worker);
  assert.equal(f.closes, 1);
  await assert.rejects(f.sessions.advance(snapshot(first.sessionId), defaultHooks), { status: 410 });
  now = 1001;
  await assert.rejects(f.sessions.advance(snapshot(second.sessionId), defaultHooks), { status: 410 });
  assert.equal(f.closes, 2);
});

test("an active market can keep its checkpoint while no candles arrive", async t => {
  let now = 0;
  const f = fixture(t, { idleTtlMs: 1_000, now: () => now });
  const { sessionId } = await f.sessions.seed(seedArgs, f.worker);
  now = 900;
  f.sessions.keepAlive(snapshot(sessionId));
  now = 1500;
  assert.doesNotThrow(() => f.sessions.keepAlive(snapshot(sessionId)));
  assert.deepEqual(f.paths, []);
  now = 2501;
  assert.throws(() => f.sessions.keepAlive(snapshot(sessionId)), { status: 410 });
});

test("keep-alive detects a worker that stopped while the market was idle", async t => {
  const f = fixture(t);
  let closed = false;
  const { sessionId } = await f.sessions.seed(seedArgs, () => ({ ...f.worker(), get closed() { return closed; } }));
  f.sessions.keepAlive(snapshot(sessionId));
  closed = true;
  assert.throws(() => f.sessions.keepAlive(snapshot(sessionId)), { status: 410, code: "LIVE_SESSION_CLOSED" });
  assert.equal(f.closes, 1);
});

test("releasing an idle worker requires its tab, chart and cache identity", async t => {
  const f = fixture(t);
  const owner = { tabId: "owner-tab", cacheId: "owner-cache" };
  const first = await f.sessions.seed({ ...seedArgs, ...owner }, f.worker);
  const other = { ...owner, tabId: "other-tab" };
  const second = await f.sessions.seed({ ...seedArgs, ...other }, f.worker);
  const request = snapshot(first.sessionId, owner);
  for (const mismatch of [{ tabId: other.tabId }, { chartId: "other-chart" }, { cacheId: "other-cache" }]) {
    f.sessions.release({ ...request, ...mismatch });
  }
  assert.equal(f.closes, 0);
  f.sessions.release(request);
  f.sessions.release(request);
  assert.equal(f.closes, 1);
  assert.throws(() => f.sessions.keepAlive(request), { code: "LIVE_SESSION_EXPIRED" });
  assert.doesNotThrow(() => f.sessions.keepAlive(snapshot(second.sessionId, other)));
});

test("releasing a busy worker lets its admitted update publish once before closing", async t => {
  const f = fixture(t);
  const owner = { tabId: "owner-tab", cacheId: "owner-cache" };
  let started, complete;
  const updating = new Promise(resolve => { started = resolve; });
  const worker = { ...f.worker(), update() {
    started();
    return new Promise(resolve => { complete = () => resolve(indicator("final")); });
  } };
  const { sessionId } = await f.sessions.seed({ ...seedArgs, ...owner }, () => worker);
  const request = snapshot(sessionId, owner);
  const pending = f.sessions.advance(request, defaultHooks);
  await updating;
  f.sessions.release(request);
  assert.equal(f.closes, 0);
  await assert.rejects(f.sessions.advance(request, defaultHooks), { code: "LIVE_SESSION_EXPIRED" });
  complete();
  assert.deepEqual((await pending).payload, indicator("final"));
  assert.equal(f.closes, 1);
});

test("compatible tabs calculate one verified RAW revision and publish separately", async t => {
  const f = fixture(t);
  const left = { tabId: "left-tab", cacheId: "left-cache" };
  const right = { tabId: "right-tab", cacheId: "right-cache" };
  const sharingKey = "same-verified-scope";
  const first = await f.sessions.seed({ ...seedArgs, ...left, sharingKey, rawSha256: "old-left" }, f.worker);
  const second = await f.sessions.seed({ ...seedArgs, ...right, sharingKey, rawSha256: "old-right" }, f.worker);
  const input = { rawSha256: "next", rawTo: 110, data: "next.json" };
  const request = (sessionId, owner, revision = input) => snapshot(sessionId, { ...owner, ...revision });
  const validations = [];
  const hooks = name => ({
    readAppend: base => Buffer.from(`append from ${base}`),
    validate: async (bytes, delta) => validations.push([name, bytes, delta]),
    publish: payload => ({ name, payload }),
  });
  const [a, b] = await Promise.all([
    f.sessions.advance(request(first.sessionId, left), hooks("left")),
    f.sessions.advance(request(second.sessionId, right), hooks("right")),
  ]);
  assert.deepEqual(f.paths, ["append from old-left"]);
  assert.deepEqual(a, { name: "left", payload: indicator("append from old-left") });
  assert.deepEqual(b, { name: "right", payload: a.payload });
  assert.deepEqual(validations, [["left", false, true], ["left", false, true], ["right", false, true]]);
  assert.equal(f.closes, 1);
  f.sessions.release(request(first.sessionId, left));
  assert.equal(f.closes, 1, "the second tab still owns the worker");
  await f.sessions.advance(request(second.sessionId, right, { ...input, rawSha256: "after", rawTo: 115 }), hooks("right"));
  assert.deepEqual(f.paths, ["append from old-left", "append from next"]);
  f.sessions.release(request(second.sessionId, right));
  assert.equal(f.closes, 2);
});

test("a later tab reuses the exact completed result while same-tab requests still run", async t => {
  const f = fixture(t);
  const left = { tabId: "left-tab", cacheId: "left-cache" };
  const right = { tabId: "right-tab", cacheId: "right-cache" };
  const first = await f.sessions.seed({ ...seedArgs, ...left, sharingKey: "range", rawSha256: "older" }, f.worker);
  const second = await f.sessions.seed({ ...seedArgs, ...right, sharingKey: "range", rawSha256: "older" }, f.worker);
  const run = (sessionId, owner) => f.sessions.advance(snapshot(sessionId, owner), defaultHooks);
  const saved = await run(first.sessionId, left);
  assert.deepEqual(await run(second.sessionId, right), saved);
  assert.deepEqual(f.paths, ["current.json"]);
  await run(second.sessionId, right);
  assert.deepEqual(f.paths, ["current.json", "current.json"]);
});

test("a shared worker calculates later revisions in order and rejects older snapshots", async t => {
  const f = fixture(t);
  const left = { tabId: "left-tab", cacheId: "left-cache" };
  const right = { tabId: "right-tab", cacheId: "right-cache" };
  const digest = "initial";
  const first = await f.sessions.seed({ ...seedArgs, ...left, sharingKey: "range", rawSha256: digest }, f.worker);
  const second = await f.sessions.seed({ ...seedArgs, ...right, sharingKey: "range", rawSha256: digest }, f.worker);
  const run = (sessionId, owner, rawTo, hooks = defaultHooks) => f.sessions.advance(
    snapshot(sessionId, { ...owner, rawSha256: String(rawTo), rawTo, data: `${rawTo}.json` }), hooks);
  await Promise.all([run(first.sessionId, left, 110), run(second.sessionId, right, 110)]);
  assert.equal(f.closes, 1);
  let admit;
  const held = run(first.sessionId, left, 120, { ...defaultHooks, schedule: execute =>
    new Promise(resolve => { admit = () => resolve(execute()); }) });
  const next = run(second.sessionId, right, 130);
  assert.equal(f.paths.length, 1);
  admit();
  await Promise.all([held, next]);
  assert.equal(f.paths.length, 3);
  await assert.rejects(run(first.sessionId, left, 125), { code: "RAW_SNAPSHOT_SUPERSEDED", status: 409 });
  assert.equal(f.paths.length, 3);
});

test("different settings or unproven RAW histories keep their own workers", async t => {
  const f = fixture(t);
  const cases = [
    { tabId: "one", sharingKey: "range A" },
    { tabId: "two", sharingKey: "range B" },
    { tabId: "three", sharingKey: "range A" },
  ];
  const seeds = await Promise.all(cases.map(owner =>
    f.sessions.seed({ ...seedArgs, ...owner, rawSha256: `older-${owner.tabId}` }, f.worker)));
  await Promise.all(seeds.map(({ sessionId }, index) => {
    const { tabId } = cases[index];
    return f.sessions.advance(snapshot(sessionId, { tabId }), {
      ...defaultHooks, readAppend: index === 2 ? () => null : () => Buffer.from("suffix"),
    });
  }));
  assert.deepEqual(f.paths.sort(), ["current.json", "suffix", "suffix"]);
  assert.equal(f.closes, 0);
});

test("a canceled tab does not cancel the shared calculation needed by another tab", async t => {
  const f = fixture(t);
  const controller = new AbortController();
  const left = { tabId: "left-tab", cacheId: "left-cache" };
  const right = { tabId: "right-tab", cacheId: "right-cache" };
  let started, complete, workerSignal;
  const updating = new Promise(resolve => { started = resolve; });
  const first = await f.sessions.seed({ ...seedArgs, ...left, sharingKey: "range", rawSha256: "older" }, () => ({
    ...f.worker(), update(_bytes, _digest, _base, _report, signal) {
      workerSignal = signal;
      started();
      return new Promise(resolve => { complete = () => resolve(indicator("shared")); });
    },
  }));
  const second = await f.sessions.seed({ ...seedArgs, ...right, sharingKey: "range", rawSha256: "older" }, f.worker);
  const hooks = { ...defaultHooks, readAppend: () => Buffer.from("suffix") };
  const stopped = f.sessions.advance(snapshot(first.sessionId, left), { ...hooks, signal: controller.signal });
  const stoppedResult = assert.rejects(stopped, { name: "AbortError" });
  await updating;
  const continuing = f.sessions.advance(snapshot(second.sessionId, right), hooks);
  controller.abort();
  await stoppedResult;
  assert.equal(workerSignal.aborted, false);
  complete();
  assert.deepEqual((await continuing).payload, indicator("shared"));
  assert.deepEqual(f.paths, []);
});

test("the worker delivers seed progress before the result and updates with exact RAW bytes", async t => {
  const source = `
    const emit = payload => console.log(JSON.stringify(payload));
    emit({ type: "progress", event: { status: "started", label: "Evaluate T/F" } });
    emit({ type: "progress", event: { status: "completed", label: "Evaluate T/F", durationMs: 0.42 } });
    emit({ type: "seed", ready: true, payload: { directions: {} } });
    let input = Buffer.alloc(0);
    process.stdin.on("data", chunk => {
      input = Buffer.concat([input, chunk]);
      const newline = input.indexOf(10);
      if (newline < 0) return;
      const header = JSON.parse(input.subarray(0, newline));
      if (!Number.isSafeInteger(header.bytes)) process.exit(1);
      if (input.length - newline - 1 < header.bytes) return;
      const end = newline + 1 + header.bytes;
      const raw = input.subarray(newline + 1, end).toString("hex");
      input = input.subarray(end);
      if (header.progress) emit({ type: "progress", event: { status: "started", label: "Continue Reaction geometry" } });
      emit({ type: "update", payload: { directions: {}, header, raw } });
    });
  `;
  const controller = new AbortController();
  const seedProgress = [];
  const worker = startLiveEngineWorker({ command: process.execPath, args: ["-e", source],
    signal: controller.signal, onProgress: event => seedProgress.push(event) });
  t.after(worker.close);
  assert.equal((await worker.seed).ready, true);
  assert.deepEqual(seedProgress, [
    { status: "started", label: "Evaluate T/F" },
    { status: "completed", label: "Evaluate T/F", durationMs: 0.42 },
  ]);
  controller.abort(); // A completed seed no longer belongs to the Apply request.
  await assert.rejects(worker.update("X:/current RAW.json", "a".repeat(64)), TypeError);
  const raw = Buffer.from('\ufeff[\r\n {"close":1.00,"note":"نفت"}\r\n]\n');
  for (const [bytes, baseSha256] of [[raw, undefined], [Buffer.from(",{\"time\":10}"), "b".repeat(64)]]) {
    const sha256 = "a".repeat(64);
    const progress = [];
    const result = await worker.update(bytes, sha256, baseSha256, event => progress.push(event));
    assert.deepEqual(progress, [{ status: "started", label: "Continue Reaction geometry" }]);
    assert.deepEqual(result.header, { bytes: bytes.length, sha256, progress: true, ...(baseSha256 && { baseSha256 }) });
    assert.equal(result.raw, bytes.toString("hex"));
  }
  const noObserver = await worker.update(raw, "a".repeat(64));
  assert.equal(Object.hasOwn(noObserver.header, "progress"), false);
});

test("aborting Apply closes an unfinished live seed", async t => {
  const controller = new AbortController();
  const worker = startLiveEngineWorker({
    command: process.execPath, args: ["-e", "setInterval(() => {}, 1000)"], signal: controller.signal,
  });
  t.after(worker.close);
  const rejected = assert.rejects(worker.seed, { name: "AbortError" });
  controller.abort();
  await rejected;
  assert.equal(worker.closed, true);
});

test("aborting a running Live update closes the child and waits for its exit", { timeout: 5_000 }, async t => {
  const source = `
    console.log(JSON.stringify({type:"seed", ready:true, payload:{directions:{}}}));
    process.stdin.on("data", () => {
      console.log(JSON.stringify({type:"progress", event:{label:"Worker is running"}}));
    });
  `;
  const worker = startLiveEngineWorker({ command: process.execPath, args: ["-e", source], timeoutMs: 1_000 });
  t.after(worker.close);
  await worker.seed;
  const controller = new AbortController();
  const pending = worker.update(Buffer.from("[]"), "digest", undefined, () => controller.abort(), controller.signal);
  await assert.rejects(pending, { name: "AbortError" });
  assert.equal(worker.closed, true);
});
