import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createInterface } from "node:readline";
import { createCalculationWork } from "./calculation-coordinator.js";

const EXPIRED = "The live indicator session is unavailable. Use Apply again.";

export class LiveEngineError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function startLiveEngineWorker({ command, args, env, onProgress, signal, timeoutMs = 300_000 }) {
  signal?.throwIfAborted();
  const child = spawn(command, args, { env, windowsHide: true });
  const exited = new Promise(resolve => child.once("close", resolve));
  const output = createInterface({ input: child.stdout, crlfDelay: Infinity });
  child.stderr.resume();
  let pending;
  let closed = false;

  function settle(error, message) {
    if (!pending) return;
    const { resolve, reject, timer, taskSignal, abort } = pending;
    pending = null;
    clearTimeout(timer);
    taskSignal?.removeEventListener("abort", abort);
    if (error) reject(error);
    else resolve(message);
  }

  function close(error = new LiveEngineError(410, EXPIRED, "LIVE_SESSION_CLOSED")) {
    if (closed) return;
    closed = true;
    settle(error);
    output.close();
    child.kill();
  }

  async function receive(type, request, reportProgress, taskSignal) {
    taskSignal?.throwIfAborted();
    if (closed) throw new LiveEngineError(410, EXPIRED, "LIVE_SESSION_CLOSED");
    if (pending) throw new LiveEngineError(429, "The live indicator is busy.");
    try {
      return await new Promise((resolve, reject) => {
        const timer = setTimeout(() => close(new LiveEngineError(410,
          "The live Engine did not respond. Use Apply again.", "LIVE_ENGINE_TIMEOUT")), timeoutMs);
        timer.unref();
        const abort = () => close(taskSignal.reason);
        pending = { type, resolve, reject, timer, reportProgress, taskSignal, abort };
        taskSignal?.addEventListener("abort", abort, { once: true });
        if (request) {
          const { bytes, sha256, baseSha256 } = request;
          child.stdin.write(`${JSON.stringify({ bytes: bytes.length, sha256, baseSha256,
            ...(reportProgress && { progress: true }) })}\n`);
          child.stdin.write(bytes, error => {
            if (error) close();
          });
        }
      });
    } catch (error) {
      if (closed) await exited;
      throw error;
    }
  }

  output.on("line", line => {
    let message;
    try { message = JSON.parse(line); }
    catch {
      close(new LiveEngineError(410, "The live Engine returned an invalid response.", "LIVE_ENGINE_PROTOCOL"));
      return;
    }
    if (message?.type === "progress" && pending && typeof message.event?.label === "string") {
      try { pending.reportProgress?.(message.event); } catch { /* Progress does not change the calculation. */ }
      return;
    }
    if (message?.type === "error") {
      if (["RAW_RETRY", "RAW_DELTA_MISMATCH"].includes(message.code)) {
        settle(new LiveEngineError(503, message.message, message.code));
        return;
      }
      const status = message.code === "RAW_CHANGED" ? 409 : 410;
      close(new LiveEngineError(status, message.message || EXPIRED, message.code));
      return;
    }
    if (!pending || message?.type !== pending.type || !message.payload?.directions
        || (message.type === "seed" && typeof message.ready !== "boolean")) {
      close(new LiveEngineError(410, "The live Engine returned an unexpected response.", "LIVE_ENGINE_PROTOCOL"));
      return;
    }
    settle(null, message);
  });
  child.on("error", () => close());
  child.stdin.on("error", () => close());
  child.on("close", () => close());

  const seed = receive("seed", undefined, onProgress, signal);
  return {
    seed,
    get closed() { return closed; },
    async update(bytes, sha256, baseSha256, reportProgress, taskSignal) {
      if (!Buffer.isBuffer(bytes)) throw new TypeError("The live Engine requires RAW bytes.");
      return (await receive("update", { bytes, sha256, baseSha256 }, reportProgress, taskSignal)).payload;
    },
    close,
  };
}

export function createLiveEngineSessions({ maxSessions = 4, idleTtlMs = 30 * 60_000, checkpointTtlMs = 5 * 60_000, now = Date.now } = {}) {
  const sessions = new Map();
  const engines = new Set();
  let closed = false;

  function clearCompleted(engine) {
    clearTimeout(engine.completedTimer);
    engine.completed = null;
  }

  function closeEngine(engine) {
    if (!engines.delete(engine)) return;
    clearCompleted(engine);
    for (const owner of engine.owners) sessions.delete(owner.id);
    engine.owners.clear();
    engine.worker.close();
  }

  function detach(session, retainCheckpoint = false) {
    const engine = session.engine;
    engine.owners.delete(session);
    if (engine.owners.size || engine.pending) return;
    if (retainCheckpoint && engine.sharingKey && engine.checkpoint && engine.checkpoint.rawSha256 === engine.rawSha256) {
      engine.parkedUntil = now() + checkpointTtlMs;
    } else {
      closeEngine(engine);
    }
  }

  function discard(id, retainCheckpoint = false) {
    const session = sessions.get(id);
    if (!session) return;
    sessions.delete(id);
    detach(session, retainCheckpoint);
  }

  function release({ sessionId, chartId, tabId, cacheId, retainCheckpoint }) {
    const session = sessions.get(sessionId);
    if (!session || session.chartId !== chartId || session.tabId !== tabId || session.cacheId !== cacheId) return;
    if (session.pending) {
      // Let the already-admitted update finish its publication before closing.
      session.retiring = true;
      session.retainCheckpoint = retainCheckpoint === true;
    } else {
      discard(sessionId, retainCheckpoint === true);
    }
  }

  function expire() {
    for (const [id, session] of sessions) {
      if (!session.seeding && !session.pending && now() - session.touched >= idleTtlMs) discard(id);
    }
    for (const engine of engines) {
      if (engine.parkedUntil != null && (engine.worker.closed || now() >= engine.parkedUntil)) closeEngine(engine);
    }
  }

  const timer = setInterval(expire, Math.min(idleTtlMs, checkpointTtlMs, 60_000));
  timer.unref();

  async function seed({ chartId, tabId, cacheId, sourceFingerprint, request, rawSha256, sharingKey }, launch) {
    if (closed) throw new LiveEngineError(503, "The server is shutting down.");
    expire();
    if (engines.size >= maxSessions) {
      const oldest = [...engines].filter(engine => !engine.pending &&
        [...engine.owners].every(owner => !owner.seeding && !owner.pending))
        .sort((a, b) => Number(Boolean(a.owners.size)) - Number(Boolean(b.owners.size)) || a.touched - b.touched)[0];
      if (!oldest) throw new LiveEngineError(429, "All live indicator sessions are busy.");
      closeEngine(oldest);
    }
    const id = randomBytes(16).toString("hex");
    const worker = launch();
    const engine = { worker, rawSha256, sharingKey, owners: new Set(), touched: now() };
    const session = { id, engine, chartId, tabId, cacheId, sourceFingerprint, request, sharingKey,
      seeding: true, touched: now() };
    engine.owners.add(session);
    engines.add(engine);
    sessions.set(id, session);
    try {
      const { payload, ready } = await worker.seed;
      if (!ready) {
        discard(id);
        return { payload, sessionId: null };
      }
      if (closed || sessions.get(id) !== session) throw new LiveEngineError(503, "The server is shutting down.");
      session.seeding = false;
      session.touched = engine.touched = now();
      return { payload, sessionId: id };
    } catch (error) {
      discard(id);
      throw error;
    }
  }

  function activeSession(sessionId, chartId, tabId, cacheId, sourceFingerprint) {
    expire();
    const session = sessions.get(sessionId);
    if (!session || session.seeding || session.retiring || session.chartId !== chartId || session.tabId !== tabId || session.cacheId !== cacheId)
      throw new LiveEngineError(410, EXPIRED, "LIVE_SESSION_EXPIRED");
    if (session.engine.worker.closed) {
      closeEngine(session.engine);
      throw new LiveEngineError(410, EXPIRED, "LIVE_SESSION_CLOSED");
    }
    if (session.sourceFingerprint !== sourceFingerprint) {
      discard(sessionId);
      throw new LiveEngineError(409, "Calculation sources changed. Use Apply again.", "ENGINE_CHANGED");
    }
    return session;
  }

  function keepAlive({ sessionId, chartId, tabId, cacheId, sourceFingerprint }) {
    const session = activeSession(sessionId, chartId, tabId, cacheId, sourceFingerprint);
    session.touched = session.engine.touched = now();
  }

  function recordCheckpoint(sessionId, { rawSha256, to, resultDigest }) {
    const session = sessions.get(sessionId);
    if (!session || session.engine.rawSha256 !== rawSha256) return;
    session.engine.checkpoint = { rawSha256, to, resultDigest };
  }

  function resume({ chartId, tabId, cacheId, sourceFingerprint, request, sharingKey, proof }) {
    if (closed || !sharingKey) return null;
    expire();
    for (const engine of engines) {
      const saved = engine.checkpoint;
      if (engine.pending || engine.worker.closed || !saved ||
          engine.sharingKey !== sharingKey ||
          engine.rawSha256 !== proof.rawSha256 || saved.rawSha256 !== proof.rawSha256 ||
          saved.to !== proof.to || saved.resultDigest !== proof.resultDigest) continue;
      const id = randomBytes(16).toString("hex");
      const touched = now();
      const session = { id, engine, chartId, tabId, cacheId, sourceFingerprint, request, sharingKey, touched };
      sessions.set(id, session);
      engine.owners.add(session);
      engine.parkedUntil = null;
      engine.touched = touched;
      return id;
    }
    return null;
  }

  function sameInput(candidate, input) {
    return candidate.rawSha256 === input.rawSha256 && candidate.rawTo === input.rawTo && candidate.data === input.data;
  }

  function startUpdate(engine, session, input, hooks, relay, sharingKey) {
    const { rawSha256, rawTo } = input;
    const { validate, readAppend, schedule = work => work() } = hooks;
    const work = createCalculationWork();
    let finished;
    const pending = { ...input, baseSha256: engine.rawSha256, sharingKey, work, tabs: new Set([session.tabId]),
      reportProgress: relay.reportProgress, done: new Promise(resolve => { finished = resolve; }) };
    clearCompleted(engine);
    engine.pending = pending;
    const result = work.subscribe({ signal: relay.work.controller.signal, onProgress: relay.work.publish });

    async function update(_progress, taskSignal = work.controller.signal) {
      taskSignal.throwIfAborted();
      const { baseSha256 } = pending;
      let delta = baseSha256 && baseSha256 !== rawSha256 && readAppend?.(baseSha256);
      let bytes = await validate(!delta, Boolean(delta), taskSignal);
      taskSignal.throwIfAborted();
      const report = pending.reportProgress || relay.reportProgress ? work.publish : undefined;
      let payload;
      try {
        if (delta) {
          try { payload = await engine.worker.update(delta, rawSha256, baseSha256, report, taskSignal); }
          catch (error) {
            if (error.code !== "RAW_DELTA_MISMATCH") throw error;
            delta = null;
            bytes = await validate(true, false, taskSignal);
            taskSignal.throwIfAborted();
          }
        }
        if (!delta) payload = await engine.worker.update(bytes, rawSha256, undefined, report, taskSignal);
      } catch (error) {
        if (error.code !== "RAW_RETRY") closeEngine(engine);
        throw error;
      }
      engine.rawSha256 = rawSha256;
      engine.rawTo = rawTo;
      await validate(false, Boolean(delta), taskSignal);
      taskSignal.throwIfAborted();
      return payload;
    }

    function finish(succeeded, value) {
      engine.pending = null;
      if (succeeded && sharingKey && engine.owners.size && [...sessions.values()].some(owner =>
        owner.sharingKey === sharingKey && !pending.tabs.has(owner.tabId) && !owner.seeding && !owner.retiring)) {
        engine.completed = { ...input, baseSha256: pending.baseSha256, sharingKey, tabs: pending.tabs, payload: value };
        // One result per worker bridges slight differences in tab polling.
        engine.completedTimer = setTimeout(() => clearCompleted(engine), 10_000);
        engine.completedTimer.unref();
      }
      if (!engine.owners.size) closeEngine(engine);
      work.settle(succeeded, value);
      finished();
    }
    try {
      Promise.resolve(schedule(update, { signal: work.controller.signal }))
        .then(value => finish(true, value), error => finish(false, error));
    } catch (error) {
      finish(false, error);
    }
    return result;
  }

  function findReusable(session, input, readAppend) {
    if (!session.sharingKey || !input.rawSha256) return null;
    for (const engine of engines) {
      const operation = engine.pending || engine.completed;
      if (!operation || operation.sharingKey !== session.sharingKey || !sameInput(operation, input) ||
          operation.tabs.has(session.tabId) || operation.work?.controller.signal.aborted || engine.worker.closed) continue;
      // The producer validates its own prefix, which can also serve a tab
      // with that exact checkpoint. A different prefix needs append proof.
      const followerSha256 = session.engine.rawSha256;
      if (engine !== session.engine && (!followerSha256 ||
          (followerSha256 !== input.rawSha256 && followerSha256 !== operation.baseSha256 &&
            !readAppend?.(followerSha256)))) continue;
      return { engine, operation };
    }
    return null;
  }

  async function calculate(session, input, hooks, relay) {
    const { allowSharing = true, readAppend } = hooks;
    const signal = relay.work.controller.signal;
    while (true) {
      signal.throwIfAborted();
      if (sessions.get(session.id) !== session) throw new LiveEngineError(410, EXPIRED, "LIVE_SESSION_EXPIRED");
      const reusable = allowSharing && findReusable(session, input, readAppend);
      if (reusable) {
        const { engine, operation } = reusable;
        operation.tabs.add(session.tabId);
        operation.reportProgress ||= relay.reportProgress;
        const payload = operation.work
          ? await operation.work.subscribe({ signal, onProgress: relay.work.publish })
          : operation.payload;
        // The producer verified this exact input. The consumer must still
        // check that it is publishable for its own request.
        await hooks.validate(false, true, signal);
        return { engine, payload };
      }
      const engine = session.engine;
      if (Number.isSafeInteger(input.rawTo) && engine.rawTo > input.rawTo) {
        throw new LiveEngineError(409, "A newer RAW revision is available. Synchronizing the indicator.", "RAW_SNAPSHOT_SUPERSEDED");
      }
      if (!engine.pending) {
        return { engine, payload: await startUpdate(engine, session, input, hooks, relay,
          allowSharing ? session.sharingKey : undefined) };
      }
      if (!allowSharing) throw new LiveEngineError(429, "The live indicator is already updating.");
      // Different snapshots of a shared worker retain their existing order.
      await new Promise((resolve, reject) => {
        const abort = () => reject(signal.reason);
        signal.addEventListener("abort", abort, { once: true });
        engine.pending.done.then(() => {
          signal.removeEventListener("abort", abort);
          resolve();
        });
      });
    }
  }

  async function advance({ sessionId, chartId, tabId, cacheId, sourceFingerprint, rawSha256, rawTo, data }, hooks) {
    const { publish, reportProgress, signal } = hooks;
    signal?.throwIfAborted();
    const session = activeSession(sessionId, chartId, tabId, cacheId, sourceFingerprint);
    const consumer = { signal, onProgress: reportProgress };
    const input = { rawSha256, rawTo, data };
    if (session.pending) {
      const { work } = session.pending;
      if (!work.controller.signal.aborted && sameInput(session.pending, input)) {
        session.pending.reportProgress ||= Boolean(reportProgress);
        return work.subscribe(consumer);
      }
      throw new LiveEngineError(429, "The live indicator is already updating.");
    }
    const work = createCalculationWork();
    const pending = { ...input, work, reportProgress: Boolean(reportProgress) };
    session.pending = pending;
    const result = work.subscribe(consumer);
    async function run() {
      const { engine, payload } = await calculate(session, input, hooks, pending);
      work.controller.signal.throwIfAborted();
      if (sessions.get(sessionId) !== session) throw new LiveEngineError(410, EXPIRED, "LIVE_SESSION_EXPIRED");
      const publication = await publish(payload, session.request);
      if (engine !== session.engine && engines.has(engine) && engine.rawSha256 === rawSha256 &&
          (!engine.pending || sameInput(engine.pending, input)) && sessions.get(sessionId) === session) {
        detach(session);
        session.engine = engine;
        engine.owners.add(session);
      }
      if (publication?.proof && engine.rawSha256 === rawSha256)
        engine.checkpoint = { rawSha256, to: publication.proof.to, resultDigest: publication.proof.resultDigest };
      return publication;
    }
    function finish(succeeded, value) {
      session.pending = null;
      session.touched = session.engine.touched = now();
      if (session.retiring) discard(sessionId, session.retainCheckpoint);
      work.settle(succeeded, value);
    }
    void run().then(value => finish(true, value), error => finish(false, error));
    return result;
  }

  function close() {
    closed = true;
    clearInterval(timer);
    for (const engine of engines) closeEngine(engine);
  }

  return { seed, resume, recordCheckpoint, advance, keepAlive, release, discard, close };
}
