import assert from "node:assert/strict";
import test from "node:test";
import { createRealtimeChartScheduler, readRealtimeUpdate, requestRealtimeUpdate } from "../../src/features/realtime-chart.js";
import { marketSession } from "../../src/features/market-sessions.js";

async function createScheduler(t, options = {}) {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: options.start ?? 0 });
  const requests = [];
  const activations = [];
  let view;
  const scheduler = createRealtimeChartScheduler({
    now: options.now ?? Date.now,
    onVerificationComplete: options.onVerificationComplete,
    connectBackgroundClock: options.connectBackgroundClock,
    getMarketSession: options.getMarketSession,
    async runUpdate(request) {
      if (request.catchUp) {
        activations.push(request);
        return options.runActivation?.(request) ?? "";
      }
      requests.push(request);
      return options.runUpdate ? options.runUpdate(request) : "Checked for new candles.";
    },
    render: (state) => { view = state; },
  });
  t.after(scheduler.stop);
  scheduler.contextChanged("raw-chart-a", options.sourceTimeframeSeconds, null, options.preferences);
  await settle();
  return { scheduler, requests, activations, get view() { return view; } };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

test("opening an enabled chart and enabling a paused chart each start automatic full verification with catch-up", async t => {
  const fixture = await createScheduler(t, { preferences: { enabled: true, indicatorCalculation: true } });
  assert.equal(fixture.activations.length, 1);
  assert.equal(fixture.activations[0].verifyAll, true);
  assert.equal(fixture.activations[0].manualVerification, false);
  assert.equal(fixture.activations[0].indicatorCalculation, true);
  assert.equal(fixture.requests.length, 0);
  assert.equal(fixture.view.verifyAllRemainingMs, 600_000);

  fixture.scheduler.contextChanged("paused-chart", 5, null, { enabled: false });
  assert.equal(fixture.activations.length, 1);
  fixture.scheduler.enable();
  assert.equal(fixture.activations.length, 2);
  assert.equal(fixture.activations[1].chartId, "paused-chart");
  assert.equal(fixture.activations[1].verifyAll, true);
});

test("market standby stops polls with five-minute margins and runs each boundary verification once", async t => {
  const instrument = { broker: "FOREXCOM", symbol: "XAUUSD" };
  const closeAt = Date.parse("2026-11-20T22:00:00Z");
  const reopenAt = Date.parse("2026-11-22T23:00:00Z");
  let time = closeAt - 10_000;
  const times = [];
  const fixture = await createScheduler(t, {
    now: () => time, start: time, sourceTimeframeSeconds: 5,
    preferences: { enabled: true, intervalMs: 5_000, indicatorCalculation: true },
    getMarketSession: at => marketSession(instrument, at),
    runUpdate(request) {
      times.push([time, request.verificationBoundary ?? "poll", request.indicatorCalculation]);
    },
  });
  const liveSignal = fixture.activations[0].indicatorSignal;
  const wakeAt = async (at) => {
    time = at;
    fixture.scheduler.wake();
    fixture.scheduler.wake();
    await settle();
  };
  await wakeAt(closeAt + 299_999);
  assert.equal(fixture.view.standby, false);
  assert.equal(times.length, 1);
  await wakeAt(closeAt + 300_000);
  assert.equal(fixture.view.standby, true);
  assert.equal(fixture.view.enabled, true);
  assert.equal(liveSignal.aborted, true);
  assert.equal(fixture.view.remainingMs, null);
  fixture.scheduler.requestCandleUpdate();
  fixture.scheduler.requestIndicatorUpdate();
  await wakeAt(closeAt + 309_999);
  assert.equal(times.length, 1);
  await wakeAt(closeAt + 310_000);
  await wakeAt(reopenAt - 310_001);
  assert.equal(times.length, 2);
  await wakeAt(reopenAt - 310_000);
  assert.equal(fixture.view.standby, true);
  await wakeAt(reopenAt - 300_000);
  assert.equal(fixture.view.standby, false);
  assert.deepEqual(times, [
    [closeAt + 299_999, "poll", true],
    [closeAt + 310_000, closeAt + 310_000, false],
    [reopenAt - 310_000, reopenAt - 310_000, false],
    [reopenAt - 300_000, "poll", true],
  ]);
});

test("loading an enabled chart during standby catches up through the close and arms a sparse hidden wake", async t => {
  const instrument = { broker: "FOREXCOM", symbol: "XAUUSD" };
  const closeAt = Date.parse("2026-11-20T22:00:00Z");
  const reopenAt = Date.parse("2026-11-22T23:00:00Z");
  const wakeTimes = [];
  const fixture = await createScheduler(t, {
    start: Date.parse("2026-11-21T03:00:00Z"),
    getMarketSession: at => marketSession(instrument, at),
    connectBackgroundClock(_onWake, at) { wakeTimes.push(at); return () => {}; },
  });
  assert.equal(fixture.activations.length, 1);
  assert.equal(fixture.activations[0].catchUpThrough, closeAt);
  assert.equal(fixture.view.standby, true);
  fixture.scheduler.setHidden(true);
  assert.deepEqual(wakeTimes, [Date.parse("2026-11-21T05:00:00Z")]);
  assert.ok(wakeTimes[0] < reopenAt - 310_000);
  fixture.scheduler.requestCandleUpdate();
  assert.equal(fixture.requests.length, 0);
});

test("resuming polling overlaps the pre-open verification without starting it twice", async t => {
  const instrument = { broker: "FOREXCOM", symbol: "XAUUSD" };
  const reopenAt = Date.parse("2026-11-22T23:00:00Z");
  let time = reopenAt - 310_001;
  let finishVerification;
  const fixture = await createScheduler(t, {
    now: () => time, start: time,
    getMarketSession: at => marketSession(instrument, at),
    runUpdate(request) {
      if (request.verificationBoundary !== undefined) {
        return new Promise(resolve => { finishVerification = resolve; });
      }
    },
  });
  time++;
  fixture.scheduler.wake();
  assert.equal(fixture.requests[0].verificationBoundary, reopenAt - 310_000);
  time = reopenAt - 300_000;
  fixture.scheduler.wake();
  assert.equal(fixture.view.standby, false);
  assert.equal(fixture.requests.length, 2);
  assert.equal(fixture.requests[1].verifyAll, undefined);
  assert.equal(fixture.view.verifyingAll, true);
  finishVerification();
  await settle();
  assert.equal(fixture.requests.length, 2);
  assert.equal(fixture.requests[1].verifyAll, undefined);
});

test("Full verification leaves successive Live checks enabled and retains its boundary on retry", async t => {
  let release;
  const windows = [];
  const fixture = await createScheduler(t, { sourceTimeframeSeconds: 5,
    preferences: { enabled: true, intervalMs: 5_000, indicatorCalculation: true },
    runUpdate({ verifyAll, verificationWindow, indicatorSignal }) {
      assert.equal(indicatorSignal?.aborted, false);
      if (!verifyAll) return {};
      windows.push(verificationWindow);
      if (windows.length === 1) {
        verificationWindow.through = 100;
        return new Promise(resolve => { release = resolve; });
      }
      return { verification: { status: "verified" } };
    },
  });
  fixture.scheduler.verifyAll();
  for (const delay of [2_000, 5_000]) {
    t.mock.timers.tick(delay);
    await settle();
  }
  assert.equal(fixture.view.verifyingAll, true);
  assert.deepEqual(fixture.requests.map(({ verifyAll }) => Boolean(verifyAll)), [true, false, false]);
  release({ retryVerification: true });
  await settle();
  t.mock.timers.tick(10_000);
  await settle();
  assert.equal(windows.length, 2);
  assert.equal(windows[1], windows[0]);
  assert.equal(windows[1].through, 100);
});

test("the server clock keeps five-second polls and Live enabled without hidden browser timers", async t => {
  let time = 0;
  let tick;
  let closed = 0;
  const { scheduler, requests } = await createScheduler(t, {
    now: () => time, sourceTimeframeSeconds: 5,
    connectBackgroundClock(onWake) {
      tick = onWake;
      return () => { closed++; };
    },
  });
  scheduler.setInterval(5_000);
  scheduler.setIndicatorCalculation(true);
  await settle();
  scheduler.setHidden(true);
  tick(true);
  for (const boundary of [2_000, 7_000, 12_000]) {
    time = boundary - 1;
    tick(true);
    assert.equal(requests.filter(request => !request.indicatorOnly).length, (boundary - 2_000) / 5_000);
    time = boundary;
    tick(true);
    tick(true);
    await settle();
  }
  assert.deepEqual(requests.filter(request => !request.indicatorOnly).map(request => request.pollDeadline),
    [7_000, 12_000, 17_000]);
  assert.ok(requests.every(request => request.indicatorCalculation));
  scheduler.setHidden(false);
  assert.equal(closed, 1);
  time = 17_000;
  tick(true);
  assert.equal(requests.length, 4, "A detached clock cannot wake the scheduler");
  scheduler.wake();
  assert.equal(requests.length, 5);
});

test("restoring polling preferences respects pause, indicator choice and native RAW interval", async (t) => {
  const fixture = await createScheduler(t);
  fixture.scheduler.contextChanged("raw-chart-b", 5, null, {
    enabled: false, intervalMs: 300_000, indicatorCalculation: true,
  });
  assert.equal(fixture.view.enabled, false);
  assert.equal(fixture.view.intervalMs, 300_000);
  assert.equal(fixture.view.indicatorCalculation, true);
  t.mock.timers.tick(2_000);
  assert.deepEqual(fixture.requests, []);
  fixture.scheduler.contextChanged("raw-chart-c", 300, null, {
    enabled: true, intervalMs: 5_000, indicatorCalculation: false,
  });
  assert.equal(fixture.view.enabled, true);
  assert.equal(fixture.view.intervalMs, 300_000);
  assert.equal(fixture.view.indicatorCalculation, false);
});

test("progress is streamed before completion, and a final error retains its application status", async () => {
  let input;
  const response = new Response(new ReadableStream({ start(controller) { input = controller; } }), {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8" },
  });
  const encoder = new TextEncoder();
  const observed = [];
  const update = readRealtimeUpdate(response, progress => observed.push(progress));
  input.enqueue(encoder.encode('{"progress":0}\n{"pro'));
  input.enqueue(encoder.encode('gress":65}\n'));
  await settle();
  assert.deepEqual(observed, [0, 65]);
  input.enqueue(encoder.encode('{"status":409,"result":{"code":"RAW_CHANGED"}}\n'));
  assert.deepEqual(await update, { status: 409, result: { code: "RAW_CHANGED" } });
});

test("candle checks retry a lost request or interrupted stream with the same RAW identity", async (t) => {
  for (const stage of ["request", "response"]) await t.test(stage, async () => {
    const calls = [];
    const signal = new AbortController().signal;
    const payload = { chartId: "raw-chart-a", id: "raw-a", lastCandleTime: 123, baseSha256: "snapshot", phase: "latest" };
    const result = await requestRealtimeUpdate(payload, { signal, fetcher: async (url, options) => {
      calls.push({ url, options });
      if (calls.length > 1) return Response.json({ candles: [] });
      if (stage === "request") throw new TypeError("network error");
      return new Response('{"progress":40}\n', { headers: { "Content-Type": "application/x-ndjson" } });
    } });
    assert.deepEqual(result, { status: 200, result: { candles: [] } });
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[0], calls[1]);
    assert.deepEqual(JSON.parse(calls[1].options.body), payload);
  });
});

test("candle checks preserve HTTP errors and stop retrying when the chart check is cancelled", async () => {
  const controller = new AbortController();
  const { signal } = controller;
  let calls = 0;
  const failure = await requestRealtimeUpdate({}, { signal, fetcher: async () => {
    calls++;
    return Response.json({ error: "Authentication required" }, { status: 401 });
  } });
  assert.equal(failure.status, 401);
  assert.equal(calls, 1);
  const pending = requestRealtimeUpdate({}, { signal, fetcher: async () => {
    calls++;
    throw new TypeError("network error");
  } });
  await settle();
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
  assert.equal(calls, 2);
});

test("polling starts enabled, shows progress, and only Verify All sends a notification", async (t) => {
  const notices = [];
  let finish;
  const fixture = await createScheduler(t, {
    onVerificationComplete: result => notices.push(result),
    runUpdate({ reportProgress }) {
      reportProgress(40);
      reportProgress(20);
      return new Promise(resolve => { finish = resolve; });
    },
  });
  assert.equal(fixture.view.enabled, true);
  t.mock.timers.tick(2_000);
  assert.equal(fixture.view.progress, 40);
  assert.equal(notices.length, 0);
  const verification = { status: "verified", checkedCount: 13, correctedCount: 2 };
  finish({ verification });
  await settle();
  assert.equal(fixture.view.progress, 100);
  assert.deepEqual(notices, []);
  fixture.scheduler.verifyAll();
  assert.equal(fixture.requests[1].verifyAll, true);
  assert.equal(fixture.requests[1].manualVerification, true);
  finish({ verification });
  await settle();
  assert.deepEqual(notices, [verification]);
  fixture.scheduler.stop();
  assert.equal(fixture.view.progress, null);
});

test("Verify All retries unavailable connections three times even with polling off", async (t) => {
  const fixture = await createScheduler(t, { runUpdate: () => ({ status: "", verification: { status: "unavailable" } }) });
  fixture.scheduler.stop();
  fixture.scheduler.verifyAll();
  assert.equal(fixture.requests[0].verifyAll, true);
  assert.equal(fixture.view.verifyingAll, true);
  await settle();
  for (let attempt = 1; attempt <= 3; attempt++) {
    t.mock.timers.tick(9_999);
    assert.equal(fixture.requests.length, attempt);
    t.mock.timers.tick(1);
    assert.equal(fixture.requests.length, attempt + 1);
    assert.equal(fixture.requests.at(-1).manualVerification, true);
    await settle();
  }
  assert.equal(fixture.view.verifyingAll, false);
  assert.equal(fixture.view.verification.status, "unavailable");
  assert.equal(fixture.view.failed, false);
  assert.equal(fixture.view.status, "");
  assert.equal(fixture.view.remainingMs, null);
});

test("an automatic verification retry leaves the next five-second poll available and stops after success", async (t) => {
  const attempts = [];
  const fixture = await createScheduler(t, { sourceTimeframeSeconds: 5, runUpdate(request) {
    attempts.push([Date.now(), Boolean(request.verifyAll)]);
    if (request.verifyAll && Date.now() === 600_000) throw new Error("Temporary RAW error");
    return { verification: { status: "verified" } };
  } });
  fixture.scheduler.setInterval(5_000);
  t.mock.timers.tick(600_000);
  await settle();
  assert.ok(attempts.some(([time, full]) => time === 600_000 && full));
  t.mock.timers.tick(2_000);
  await settle();
  assert.deepEqual(attempts.at(-1), [602_000, false]);
  t.mock.timers.tick(5_000);
  await settle();
  assert.deepEqual(attempts.at(-1), [607_000, false]);
  t.mock.timers.tick(3_000);
  await settle();
  assert.deepEqual(attempts.at(-1), [610_000, true]);
  t.mock.timers.tick(2_000);
  await settle();
  assert.deepEqual(attempts.at(-1), [612_000, false]);
  assert.equal(attempts.filter(([, full]) => full).length, 2);
});

test("changing charts cancels a scheduled verification retry", async (t) => {
  const fixture = await createScheduler(t, { runUpdate() { throw new Error("Temporary failure"); } });
  fixture.scheduler.verifyAll();
  await settle();
  fixture.scheduler.contextChanged("raw-chart-b", 5, null, { enabled: false });
  t.mock.timers.tick(10_000);
  assert.deepEqual(fixture.requests.map(({ chartId }) => chartId), ["raw-chart-a"]);
});

test("verification retries use the failure time and go first when a candle poll is also due", async (t) => {
  const attempts = [];
  let finishVerification;
  const fixture = await createScheduler(t, { sourceTimeframeSeconds: 5, runUpdate({ verifyAll }) {
    attempts.push([Date.now(), Boolean(verifyAll)]);
    if (verifyAll && Date.now() === 600_000) return new Promise(resolve => { finishVerification = resolve; });
    return { verification: { status: "verified" } };
  } });
  fixture.scheduler.setInterval(5_000);
  t.mock.timers.tick(600_000);
  await settle();
  t.mock.timers.tick(2_000);
  finishVerification({ verification: { status: "unavailable" } });
  await settle();
  t.mock.timers.tick(5_000);
  await settle();
  t.mock.timers.tick(4_999);
  assert.deepEqual(attempts.at(-1), [607_000, false]);
  t.mock.timers.tick(1);
  await settle();
  assert.deepEqual(attempts.slice(-2), [[612_000, true], [612_000, false]]);
});

test("Offline from candle polling starts one verification retry sequence and respects its cooldown", async (t) => {
  const attempts = [];
  const fixture = await createScheduler(t, { sourceTimeframeSeconds: 5, runUpdate({ verifyAll }) {
    if (verifyAll) attempts.push(Date.now());
    return { verification: { status: "unavailable", verifiedCount: 2_000, totalCount: 2_000 } };
  } });
  fixture.scheduler.setInterval(5_000);
  t.mock.timers.tick(2_000);
  await settle();
  assert.equal(fixture.view.verificationPercent, 100);
  assert.equal(fixture.view.verifyAllState, "retrying");
  assert.equal(fixture.view.verifyAllRemainingMs, 10_000);
  for (let poll = 0; poll < 6; poll++) {
    t.mock.timers.tick(5_000);
    await settle();
  }
  assert.deepEqual(attempts, [12_000, 22_000, 32_000]);
  assert.equal(fixture.view.verifyAllRemainingMs, 600_000);
  t.mock.timers.tick(5_000);
  await settle();
  assert.equal(fixture.view.verifyAllState, "offline");
  assert.equal(fixture.view.verifyAllRemainingMs, 595_000);
  t.mock.timers.tick(594_999);
  await settle();
  assert.deepEqual(attempts, [12_000, 22_000, 32_000]);
  t.mock.timers.tick(1);
  await settle();
  assert.deepEqual(attempts, [12_000, 22_000, 32_000, 632_000]);
});

test("100% Offline retries three times, then waits ten minutes after the last failure in each cycle", async (t) => {
  const attempts = [];
  const fixture = await createScheduler(t, { runUpdate({ verifyAll, finalVerificationAttempt }) {
    if (verifyAll) attempts.push([Date.now(), finalVerificationAttempt]);
    return { verification: { status: verifyAll ? "unavailable" : "verified", verifiedCount: 2_000, totalCount: 2_000 } };
  } });
  t.mock.timers.tick(600_000);
  await settle();
  for (const start of [600_000, 1_230_000]) {
    assert.deepEqual(attempts.at(-1), [start, false]);
    for (let retry = 1; retry <= 3; retry++) {
      assert.equal(fixture.view.verifyAllState, "retrying");
      assert.equal(fixture.view.verifyAllRemainingMs, 10_000);
      assert.equal(fixture.view.verificationPercent, 100);
      assert.equal(fixture.view.verification.status, "unavailable");
      const count = attempts.length;
      t.mock.timers.tick(9_999);
      await settle();
      assert.equal(attempts.length, count);
      t.mock.timers.tick(1);
      await settle();
      assert.deepEqual(attempts.at(-1), [start + retry * 10_000, retry === 3]);
    }
    assert.equal(fixture.view.verifyAllState, "offline");
    assert.equal(fixture.view.verifyAllRemainingMs, 600_000);
    const count = attempts.length;
    t.mock.timers.tick(599_999);
    await settle();
    assert.equal(attempts.length, count);
    t.mock.timers.tick(1);
    await settle();
  }
  assert.deepEqual(attempts.at(-1), [1_860_000, false]);
});

test("live calculation failures are tracked independently and clear after the next successful update", async (t) => {
  let indicatorCheck = 0;
  const fixture = await createScheduler(t, {
    runUpdate({ indicatorOnly }) {
      if (!indicatorOnly) return { verification: { status: "unavailable" } };
      const indicatorError = ++indicatorCheck === 1 ? "Live Engine is unavailable." : "";
      return { indicatorUpdate: Promise.resolve({ indicatorError }) };
    },
  });
  t.mock.timers.tick(2_000);
  await settle();
  assert.match(fixture.view.realtimeError, /unavailable/i);
  fixture.scheduler.setIndicatorCalculation(true);
  await settle();
  assert.equal(fixture.view.liveCalculationError, "Live Engine is unavailable.");
  assert.equal(fixture.view.indicatorCalculation, true);
  fixture.scheduler.requestIndicatorUpdate();
  await settle();
  assert.equal(fixture.view.liveCalculationError, "");
  assert.match(fixture.view.realtimeError, /unavailable/i);
});

test("background Verify All runs every ten minutes independently of the candle interval", async (t) => {
  const notices = [];
  const fixture = await createScheduler(t, { sourceTimeframeSeconds: 3_600, start: new Date(2026, 10, 20).getTime(),
    onVerificationComplete: result => notices.push(result),
    runUpdate: () => ({ verification: { status: "verified" } }) });
  t.mock.timers.tick(2_000);
  await settle();
  assert.equal(fixture.requests.length, 1);
  assert.equal(fixture.requests[0].verifyAll, undefined);
  t.mock.timers.tick(597_999);
  assert.equal(fixture.requests.length, 1);
  t.mock.timers.tick(1);
  assert.equal(fixture.requests[1]?.verifyAll, true);
  assert.equal(fixture.requests[1].manualVerification, false);
  await settle();
  assert.deepEqual(notices, []);
  t.mock.timers.tick(600_000);
  assert.equal(fixture.requests[2]?.verifyAll, true);
  await settle();
  fixture.scheduler.stop();
  t.mock.timers.tick(600_000);
  assert.equal(fixture.requests.length, 3);
});

test("an overdue background Verify All waits for an active poll in the same chart", async (t) => {
  let finishPoll;
  const fixture = await createScheduler(t, { runUpdate: ({ verifyAll }) => verifyAll ? "" :
    new Promise(resolve => { finishPoll = resolve; }) });
  t.mock.timers.tick(2_000);
  t.mock.timers.tick(600_000);
  assert.equal(fixture.requests.length, 1);
  finishPoll("");
  await settle();
  assert.equal(fixture.requests[1]?.verifyAll, true);
});

test("Verify All countdown, progress and coverage stay separate from a running candle poll", async (t) => {
  const finishes = [];
  const fixture = await createScheduler(t, { runUpdate(request) {
    request.reportProgress(request.verifyAll ? 38 : 17);
    return new Promise(resolve => finishes.push(resolve));
  } });
  assert.equal(fixture.view.verifyAllRemainingMs, 600_000);
  assert.equal(fixture.view.verifyAllProgress, null);
  t.mock.timers.tick(2_000);
  assert.equal(fixture.view.progress, 17);
  t.mock.timers.tick(3_000);
  assert.equal(fixture.view.verifyAllRemainingMs, 595_000);
  t.mock.timers.tick(595_000);
  assert.equal(fixture.view.verifyAllState, "queued");
  assert.equal(fixture.view.verifyAllProgress, null);
  finishes.shift()({ verification: { status: "pending", verifiedCount: 8, totalCount: 10 } });
  await settle();
  assert.equal(fixture.view.verifyAllState, "running");
  assert.equal(fixture.view.verifyAllProgress, 38);
  assert.equal(fixture.view.progress, 100);
  assert.equal(fixture.view.verificationPercent, 80);
  finishes.shift()({ verification: { status: "pending", verifiedCount: 9, totalCount: 10 } });
  await settle();
  assert.equal(fixture.view.verifyAllState, "idle");
  assert.equal(fixture.view.verifyAllProgress, 100);
  assert.equal(fixture.view.verifyAllRemainingMs, 600_000);
  assert.equal(fixture.view.verificationPercent, 90);
});

test("Verify All with realtime disabled leaves automatic indicator calculation paused", async (t) => {
  const fixture = await createScheduler(t);
  fixture.scheduler.setIndicatorCalculation(true);
  await settle();
  fixture.scheduler.stop();
  fixture.scheduler.verifyAll();
  const request = fixture.requests.at(-1);
  assert.equal(request.verifyAll, true);
  assert.equal(request.indicatorCalculation, false);
  assert.equal(request.indicatorSignal, undefined);
  await settle();
});

test("every interval polls at the local wall-clock boundary plus two seconds", async (t) => {
  const start = new Date(2026, 10, 13, 6, 12, 37).getTime();
  const minute = (hour, minute, second) => new Date(2026, 10, 13, hour, minute, second).getTime();
  const fixture = await createScheduler(t, { start });
  for (const [interval, expected] of [
    [1_000, minute(6, 12, 38)], [5_000, minute(6, 12, 42)],
    [30_000, minute(6, 13, 2)], [60_000, minute(6, 13, 2)],
    [120_000, minute(6, 14, 2)], [180_000, minute(6, 15, 2)],
    [300_000, minute(6, 15, 2)], [600_000, minute(6, 20, 2)], [900_000, minute(6, 15, 2)],
  ]) {
    fixture.scheduler.setInterval(interval);
    fixture.scheduler.enable();
    assert.equal(fixture.requests.length, 0);
    assert.equal(fixture.view.remainingMs, expected - start);
    await settle();
    fixture.scheduler.stop();
  }
  fixture.scheduler.setInterval(60_000);
  fixture.scheduler.enable();
  await settle();
  t.mock.timers.tick(24_999);
  assert.equal(fixture.requests.length, 0);
  t.mock.timers.tick(1);
  assert.equal(Date.now(), minute(6, 13, 2));
  assert.equal(fixture.requests.length, 1);
  await settle();
  t.mock.timers.tick(60_000);
  assert.equal(Date.now(), minute(6, 14, 2));
  assert.equal(fixture.requests.length, 2);
});

test("a RAW chart starts at one minute when legal and rejects shorter-than-native polling", async (t) => {
  const fixture = await createScheduler(t, { sourceTimeframeSeconds: 5 });
  assert.equal(fixture.view.intervalMs, 60_000);
  fixture.scheduler.setInterval(1_000);
  assert.equal(fixture.view.intervalMs, 60_000);
  fixture.scheduler.setInterval(5_000);
  assert.equal(fixture.view.intervalMs, 5_000);
  t.mock.timers.tick(2_000);
  assert.equal(fixture.requests[0].pollIntervalMs, 5_000);
  await settle();
});

test("polling offers the exact native interval when the source changes or exceeds all presets", async (t) => {
  const fixture = await createScheduler(t, { sourceTimeframeSeconds: 17, start: new Date(2026, 10, 13).getTime() });
  assert.deepEqual(fixture.view.intervals.find(({ ms }) => ms === 17_000), {
    ms: 17_000, label: "17s", disabled: false,
  });
  assert.equal(fixture.view.intervals.find(({ ms }) => ms === 5_000).disabled, true);
  fixture.scheduler.setInterval(17_000);
  assert.equal(fixture.view.intervalMs, 17_000);

  fixture.scheduler.contextChanged("raw-chart-b", 3_600);
  assert.equal(fixture.view.intervalMs, 3_600_000);
  assert.equal(fixture.view.intervals.some(({ ms }) => ms === 17_000), false);
  assert.deepEqual(fixture.view.intervals.filter(({ disabled }) => !disabled), [
    { ms: 3_600_000, label: "1h", disabled: false },
  ]);
  fixture.scheduler.setInterval(900_000);
  assert.equal(fixture.view.intervalMs, 3_600_000);
  await settle();
  t.mock.timers.tick(2_000);
  assert.equal(fixture.requests[0].pollIntervalMs, 3_600_000);
  await settle();
});

test("coverage follows verified candles independently of completed request packets", async (t) => {
  let finish;
  const fixture = await createScheduler(t, {
    runUpdate({ reportProgress, reportVerification }) {
      reportProgress(85);
      reportVerification?.({ status: "pending", verifiedCount: 0, totalCount: 2_000 });
      return new Promise(resolve => { finish = resolve; });
    },
  });
  assert.equal(fixture.view.verificationPercent, null);
  t.mock.timers.tick(2_000);
  assert.equal(fixture.view.verificationPercent, 0);
  assert.equal(fixture.view.progress, 85);
  finish({ verification: { status: "pending", verifiedCount: 1_999, totalCount: 2_000 } });
  await settle();
  assert.equal(fixture.view.verificationPercent, 99);
  assert.equal(fixture.view.progress, 100);
  assert.equal(fixture.view.remainingMs, 60_000);
  fixture.scheduler.verifyAll();
  finish({ verification: { status: "unavailable", verifiedCount: 2_000, totalCount: 2_000 } });
  await settle();
  assert.equal(fixture.view.verificationPercent, 100);
  assert.equal(fixture.view.progress, 100);
  assert.equal(fixture.view.verifyAllProgress, null);
  assert.equal(fixture.view.verifyAllState, "retrying");
  t.mock.timers.tick(10_000);
  finish({ verification: { status: "verified", verifiedCount: 0, totalCount: 0 } });
  await settle();
  assert.equal(fixture.view.verificationPercent, null);
});

test("stored coverage follows the current chart and the Verify All count resets on launcher restart", async (t) => {
  const fixture = await createScheduler(t);
  const { scheduler } = fixture;
  scheduler.contextChanged("saved", 5, { status: "pending", verifiedCount: 6, totalCount: 10,
    launcherSession: "first", successfulFullChecks: 3 });
  assert.equal(fixture.view.verificationPercent, 60);
  assert.equal(fixture.view.successfulFullChecks, 0);
  scheduler.setVerificationSession("first");
  assert.equal(fixture.view.successfulFullChecks, 3);
  scheduler.useStoredVerification("previous", { verifiedCount: 2, totalCount: 2 });
  assert.equal(fixture.view.verificationPercent, 60);
  scheduler.useStoredVerification("saved", { status: "pending", verifiedCount: 9, totalCount: 12 });
  assert.equal(fixture.view.verificationPercent, 75);
  scheduler.setVerificationSession("second");
  assert.equal(fixture.view.verificationPercent, 75);
  assert.equal(fixture.view.successfulFullChecks, 0);
  scheduler.useStoredVerification("saved", { verifiedCount: 9, totalCount: 12,
    launcherSession: "first", successfulFullChecks: 4 });
  assert.equal(fixture.view.successfulFullChecks, 0);
  scheduler.useStoredVerification("saved", { verifiedCount: 12, totalCount: 12,
    launcherSession: "second", successfulFullChecks: 1 });
  assert.equal(fixture.view.verificationPercent, 100);
  assert.equal(fixture.view.successfulFullChecks, 1);
});

test("a slow one-second check keeps RAW acquisition single-flight", async (t) => {
  let finish;
  const fixture = await createScheduler(t, { sourceTimeframeSeconds: 1,
    runUpdate: () => new Promise(resolve => { finish = resolve; }),
  });
  fixture.scheduler.setInterval(1_000);
  t.mock.timers.tick(1_000);
  t.mock.timers.tick(7_500);
  assert.equal(fixture.requests.length, 1);
  finish("Checked for new candles.");
  await settle();
  assert.equal(fixture.view.remainingMs, 500);
  t.mock.timers.tick(500);
  assert.equal(fixture.requests.length, 2);
});

test("switching RAW aborts the old check and serializes a new live session", async (t) => {
  const releases = [];
  const fixture = await createScheduler(t, {
    runUpdate: () => new Promise((resolve) => releases.push(resolve)),
  });
  fixture.scheduler.enable();
  t.mock.timers.tick(2_000);
  t.mock.timers.tick(88_000);
  assert.equal(fixture.requests.length, 1);

  fixture.scheduler.contextChanged("raw-chart-b");
  assert.equal(fixture.requests[0].signal.aborted, true);
  assert.equal(fixture.view.enabled, true);
  assert.equal(fixture.requests.length, 1);

  releases[0]("Old chart updated.");
  await settle();
  assert.equal(fixture.requests.length, 1);
  t.mock.timers.tick(32_000);
  assert.equal(fixture.requests.length, 2);
  assert.equal(fixture.requests[1].chartId, "raw-chart-b");
  assert.notEqual(fixture.view.status, "Old chart updated.");
  releases[1]("Current chart updated.");
  await settle();
  assert.equal(fixture.view.status, "Current chart updated.");
});

test("a long check skips missed intervals and resumes at the next scheduled start", async (t) => {
  let finishFirst;
  const fixture = await createScheduler(t, {
    runUpdate: () => new Promise((resolve) => { finishFirst = resolve; }),
  });
  fixture.scheduler.setInterval(30_000);
  fixture.scheduler.enable();
  t.mock.timers.tick(2_000);
  t.mock.timers.tick(73_000);
  assert.equal(fixture.requests.length, 1);
  finishFirst("Checked for new candles.");
  await settle();
  assert.equal(fixture.view.remainingMs, 17_000);
  t.mock.timers.tick(16_999);
  assert.equal(fixture.requests.length, 1);
  t.mock.timers.tick(1);
  assert.equal(fixture.requests.length, 2);
});

test("an Apply completion can request one immediate candle catch-up", async t => {
  const fixture = await createScheduler(t);
  fixture.scheduler.stop();
  fixture.scheduler.requestCandleUpdate();
  assert.equal(fixture.requests.length, 0);
  fixture.scheduler.enable();
  await settle();
  fixture.scheduler.setIndicatorCalculation(true);
  fixture.scheduler.requestCandleUpdate();
  fixture.scheduler.requestCandleUpdate();
  await settle();
  assert.equal(fixture.requests.length, 2);
  assert.equal(fixture.requests[1].indicatorOnly, undefined);
  assert.equal(fixture.requests[1].indicatorCalculation, true);
  assert.equal(fixture.view.remainingMs, 2_000);
});

test("Verify All waits through a long Apply without consuming failed attempts", async t => {
  let paused = true;
  let completions = 0;
  const fixture = await createScheduler(t, {
    runUpdate: () => paused ? { status: "Paused for Apply.", pausedForApply: true }
      : { verification: { status: "verified", verifiedCount: 2, totalCount: 2 } },
    onVerificationComplete: () => { completions++; },
  });
  fixture.scheduler.stop();
  fixture.scheduler.verifyAll();
  await settle();
  for (let attempt = 0; attempt < 5; attempt++) {
    t.mock.timers.tick(10_000);
    await settle();
  }
  assert.equal(fixture.requests.length, 6);
  assert.equal(fixture.view.failed, false);
  assert.ok(fixture.requests.every(request => request.verifyAll && request.manualVerification && !request.finalVerificationAttempt));
  paused = false;
  t.mock.timers.tick(10_000);
  await settle();
  assert.equal(completions, 1);
});

test("waking after browser timer throttling runs one catch-up poll and preserves wall-clock alignment", async (t) => {
  let elapsedWhileThrottled = 0;
  const fixture = await createScheduler(t, { now: () => Date.now() + elapsedWhileThrottled });
  fixture.scheduler.enable();
  t.mock.timers.tick(2_000);
  await settle();
  elapsedWhileThrottled = 180_000;
  fixture.scheduler.wake();
  assert.equal(fixture.requests.length, 2);
  await settle();

  t.mock.timers.tick(59_999);
  assert.equal(fixture.requests.length, 2);
  t.mock.timers.tick(1);
  assert.equal(fixture.requests.length, 3);
});

test("an ineligible indicator option reports manual Apply and continues candle polling", async (t) => {
  const problem = "Apply the indicator manually before enabling live calculation.";
  const fixture = await createScheduler(t, { runUpdate: ({ indicatorCalculation }) => indicatorCalculation
    ? { status: "Candles updated.", indicatorError: problem } : "Candles updated." });
  fixture.scheduler.enable();
  t.mock.timers.tick(2_000);
  await settle();

  fixture.scheduler.setIndicatorCalculation(true);
  await settle();
  assert.equal(fixture.view.indicatorCalculation, false);
  assert.equal(fixture.view.indicatorError, problem);
  assert.equal(fixture.view.enabled, true);
  t.mock.timers.tick(60_000);
  assert.equal(fixture.requests.length, 3);
  assert.equal(fixture.requests[2].indicatorCalculation, false);
});

test("reenabling indicator calculation after five minutes checks immediately", async (t) => {
  const fixture = await createScheduler(t);
  fixture.scheduler.enable();
  t.mock.timers.tick(2_000);
  await settle();
  fixture.scheduler.setIndicatorCalculation(true);
  assert.equal(fixture.requests.length, 2);
  assert.equal(fixture.requests[1].indicatorCalculation, true);
  await settle();

  fixture.scheduler.setIndicatorCalculation(false);
  for (let minute = 0; minute < 5; minute++) {
    t.mock.timers.tick(60_000);
    await settle();
    assert.equal(fixture.requests.at(-1).indicatorCalculation, false);
  }
  const count = fixture.requests.length;
  fixture.scheduler.setIndicatorCalculation(true);
  assert.equal(fixture.requests.length, count + 1);
  assert.equal(fixture.requests.at(-1).indicatorOnly, true);
  assert.equal(fixture.requests.at(-1).indicatorCalculation, true);
  await settle();
  assert.equal(fixture.view.indicatorError, "");
});

test("turning indicator calculation off cancels only the indicator request", async (t) => {
  let finishIndicator;
  const fixture = await createScheduler(t, {
    runUpdate: ({ indicatorCalculation }) => indicatorCalculation
      ? new Promise((resolve) => { finishIndicator = resolve; })
      : "Candles updated.",
  });
  fixture.scheduler.enable();
  t.mock.timers.tick(2_000);
  await settle();
  fixture.scheduler.setIndicatorCalculation(true);
  assert.equal(fixture.requests[1].indicatorCalculation, true);

  fixture.scheduler.setIndicatorCalculation(false);
  assert.equal(fixture.requests[1].indicatorSignal.aborted, true);
  assert.equal(fixture.requests[1].signal.aborted, false);
  finishIndicator("Indicators updated.");
  await settle();
  assert.notEqual(fixture.view.status, "Indicators updated.");
  t.mock.timers.tick(60_000);
  assert.equal(fixture.requests[2].indicatorCalculation, false);
});

test("a newly requested indicator check waits for the active RAW check", async (t) => {
  let finishRaw;
  const fixture = await createScheduler(t, {
    runUpdate: ({ indicatorCalculation }) => indicatorCalculation
      ? "Indicator updated."
      : new Promise(resolve => { finishRaw = resolve; }),
  });
  fixture.scheduler.enable();
  t.mock.timers.tick(2_000);
  fixture.scheduler.setIndicatorCalculation(true);
  assert.equal(fixture.requests.length, 1);
  assert.equal(fixture.requests[0].signal.aborted, false);
  finishRaw("Candles updated.");
  await settle();
  assert.equal(fixture.requests.length, 2);
  assert.equal(fixture.requests[1].indicatorCalculation, true);
  assert.equal(fixture.view.status, "Indicator updated.");
});

test("a missing prior calculation turns off the indicator while the successful RAW result stays visible", async (t) => {
  const problem = "Run an indicator calculation with Apply before enabling automatic continuation.";
  const fixture = await createScheduler(t, {
    runUpdate({ indicatorCalculation }) {
      if (!indicatorCalculation) return "Candles updated.";
      return { status: "Added 13 closed 5S candles.", indicatorError: problem };
    },
  });
  fixture.scheduler.enable();
  t.mock.timers.tick(2_000);
  await settle();
  fixture.scheduler.setIndicatorCalculation(true);
  await settle();
  assert.equal(fixture.view.indicatorCalculation, false);
  assert.equal(fixture.view.indicatorError, problem);
  assert.equal(fixture.view.enabled, true);
  assert.equal(fixture.view.status, "Added 13 closed 5S candles.");
  assert.equal(fixture.view.failed, false);
});

test("a temporary indicator error stays separate and the next poll retries", async (t) => {
  let indicatorChecks = 0;
  const fixture = await createScheduler(t, { runUpdate({ indicatorCalculation }) {
    if (!indicatorCalculation) return "Candles updated.";
    if (++indicatorChecks === 1) return "Added 13 closed 5S candles. Indicator update deferred. Retrying.";
    return "Indicator updated.";
  } });
  fixture.scheduler.enable();
  t.mock.timers.tick(2_000);
  await settle();
  fixture.scheduler.setIndicatorCalculation(true);
  await settle();
  assert.match(fixture.view.status, /Added 13 closed 5S candles.*Retrying/);
  assert.equal(fixture.view.indicatorError, "");
  assert.equal(fixture.view.indicatorCalculation, true);
  t.mock.timers.tick(60_000);
  await settle();
  assert.equal(indicatorChecks, 2);
  assert.equal(fixture.view.indicatorError, "");
  assert.equal(fixture.view.status, "Indicator updated.");
});

test("candle countdown and verification proceed during deferred indicator completion", async (t) => {
  let completeIndicator;
  const indicatorUpdate = new Promise(resolve => { completeIndicator = resolve; });
  const verification = { status: "verified" };
  const fixture = await createScheduler(t, {
    runUpdate: ({ indicatorOnly }) => indicatorOnly ? { indicatorUpdate } : { status: "Candles updated.", verification },
  });
  fixture.scheduler.setIndicatorCalculation(true);
  await settle();
  assert.match(fixture.view.status, /Updating indicator/);
  t.mock.timers.tick(2_000);
  await settle();
  assert.equal(fixture.view.verification, verification);
  assert.equal(fixture.view.remainingMs, 60_000);
  assert.equal(fixture.view.busy, false);
  fixture.scheduler.setIndicatorCalculation(false);
  assert.equal(fixture.requests[0].indicatorSignal.aborted, true);
  assert.equal(fixture.requests[0].signal.aborted, false);
  completeIndicator({ status: "The canceled indicator updated." });
  await settle();
  assert.doesNotMatch(fixture.view.status, /The canceled indicator updated/);
});

test("indicator progress follows the running operation through newer candle checks", async (t) => {
  const finishChecks = [];
  const fixture = await createScheduler(t, {
    sourceTimeframeSeconds: 1,
    runUpdate: () => ({ indicatorUpdate: new Promise(resolve => { finishChecks.push(resolve); }) }),
  });
  fixture.scheduler.setInterval(1_000);
  fixture.scheduler.setIndicatorCalculation(true);
  const first = fixture.requests[0].reportIndicatorProgress;
  first?.({ operationId: "one", outcome: "started", percent: 0, stage: "Preparing" });
  first?.({ operationId: "one", percent: 47, stage: "Calculating" });
  assert.equal(fixture.view.indicatorProgress?.percent, 47);
  assert.equal(fixture.view.indicatorProgress.stage, "Calculating");
  await settle();

  t.mock.timers.tick(1_000);
  await settle();
  assert.equal(fixture.view.indicatorProgress.percent, 47);
  const second = fixture.requests[1].reportIndicatorProgress;
  second({ operationId: "two", percent: 91, stage: "Unowned progress" });
  assert.equal(fixture.view.indicatorProgress.percent, 47);
  first({ operationId: "one", percent: 100, stage: "Finalizing" });
  assert.equal(fixture.view.indicatorProgress.percent, 99);
  first({ operationId: "one", outcome: "applied", stage: "Complete" });
  assert.equal(fixture.view.indicatorProgress.percent, 100);

  second({ operationId: "two", outcome: "started", percent: 0, stage: "Preparing" });
  assert.equal(fixture.view.indicatorProgress.percent, 0);
  first({ operationId: "one", outcome: "deferred", stage: "Old calculation" });
  assert.equal(fixture.view.indicatorProgress.stage, "Preparing");
  second({ operationId: "two", outcome: "deferred", stage: "Retrying" });
  assert.equal(fixture.view.indicatorProgress.percent, null);
  assert.equal(fixture.view.indicatorProgress.stage, "Retrying");
  second({ operationId: "two", percent: 90, stage: "Outdated progress" });
  assert.equal(fixture.view.indicatorProgress.stage, "Retrying");
  fixture.scheduler.setIndicatorCalculation(false);
  assert.equal(fixture.view.indicatorProgress, null);
  second({ operationId: "two", outcome: "started", percent: 0, stage: "Old calculation" });
  assert.equal(fixture.view.indicatorProgress, null);
  finishChecks.forEach(resolve => resolve());
  await settle();
});

test("a polling failure is displayed and subsequent checks continue until disabled", async (t) => {
  let attempts = 0;
  const fixture = await createScheduler(t, {
    runUpdate() {
      if (++attempts === 1) throw new Error("FARAZ session expired.");
      return "Checked for new candles.";
    },
  });
  fixture.scheduler.enable();
  t.mock.timers.tick(2_000);
  await settle();
  assert.equal(fixture.view.status, "FARAZ session expired.");
  assert.equal(fixture.view.failed, true);
  t.mock.timers.tick(60_000);
  await settle();
  assert.equal(fixture.view.status, "Checked for new candles.");
  assert.equal(fixture.view.failed, false);

  fixture.scheduler.stop();
  t.mock.timers.tick(120_000);
  assert.equal(fixture.requests.length, 2);
  assert.equal(fixture.view.enabled, false);
});
