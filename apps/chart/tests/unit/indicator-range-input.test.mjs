import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile, rm, rmdir, writeFile } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  prepareIndicatorRangeInput,
  runIndicatorRangeCalculation,
  withIndicatorRangePipe,
  withIndicatorRawSnapshot,
} from "../../server/indicator-range-input.js";

function candles(from = 60, to = 185, step = 5) {
  const rows = [];
  for (let time = from; time <= to; time += step) {
    rows.push({ time, open: time, high: time + 2, low: time - 1, close: time + 1 });
  }
  return rows;
}

function readPipeWithPython(pipePath) {
  const python = process.env.TRADINGBOT_PYTHON || "python";
  return new Promise((resolve, reject) => {
    const child = spawn(python, [
      "-c",
      "import sys; from pathlib import Path; sys.stdout.buffer.write(Path(sys.argv[1]).read_bytes())",
      pipePath,
    ], { windowsHide: true });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (part) => { stdout += part; });
    child.stderr.on("data", (part) => { stderr += part; });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve(stdout);
      else reject(new Error(stderr || `Python exited with ${code}`));
    });
  });
}

function runActualBridge(inputPath, { fromTime, toTime }, timeframe = 5) {
  const python = process.env.TRADINGBOT_PYTHON || "python";
  const chartRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
  const workspaceRoot = path.resolve(chartRoot, "..", "..");
  const pipelineRoot = path.join(workspaceRoot, "engine", "pipeline");
  return new Promise((resolve, reject) => {
    const child = spawn(python, [
      path.join(workspaceRoot, "engine", "bridge", "trading_pipeline.py"),
      "--engine", path.join(pipelineRoot, "reaction_engine.py"),
      "--blue-engine", path.join(pipelineRoot, "blue_line_detector.py"),
      "--a-engine", path.join(pipelineRoot, "a_zone_detector.py"),
      "--s-engine", path.join(pipelineRoot, "s_zone_detector.py"),
      "--e-engine", path.join(pipelineRoot, "e_zone_detector.py"),
      "--stopall-engine", path.join(pipelineRoot, "lifecycle_engine.py"),
      "--data", inputPath,
      "--timeframe", String(timeframe),
      "--from-time", String(fromTime),
      "--to-time", String(toTime),
      "--direction", "bullish",
      "--blue-lines", "enabled",
      "--a-zones", "enabled",
      "--s-zones", "enabled",
    ], { windowsHide: true });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (part) => { stdout += part; });
    child.stderr.on("data", (part) => { stderr += part; });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve(JSON.parse(stdout));
      else reject(new Error(stderr || stdout || `Bridge exited with ${code}`));
    });
  });
}

test("partial indicator range includes every RAW row in both selected chart candles", () => {
  const prepared = prepareIndicatorRangeInput(candles(), {
    from: 60,
    to: 120,
    chartTimeframeSeconds: 60,
  });

  assert.equal(prepared.usesCompleteSource, false);
  assert.deepEqual(prepared.rows.map((row) => row.time), [
    60, 65, 70, 75, 80, 85, 90, 95, 100, 105, 110, 115,
    120, 125, 130, 135, 140, 145, 150, 155, 160, 165, 170, 175,
  ]);
});

test("single-candle indicator range retains the complete selected chart candle", () => {
  const prepared = prepareIndicatorRangeInput(candles(), {
    from: 120,
    to: 120,
    chartTimeframeSeconds: 60,
  });

  assert.equal(prepared.usesCompleteSource, false);
  assert.deepEqual(prepared.rows.map((row) => row.time), [
    120, 125, 130, 135, 140, 145, 150, 155, 160, 165, 170, 175,
  ]);
});

test("full indicator range keeps the original RAW source path eligible", () => {
  const source = candles();
  const prepared = prepareIndicatorRangeInput(source, {
    from: 60,
    to: 180,
    chartTimeframeSeconds: 60,
  });

  assert.equal(prepared.usesCompleteSource, true);
  assert.equal(prepared.rows, source);
});

test("disk RAW snapshot cleanup cannot replace a calculation failure", async t => {
  const platform = Object.getOwnPropertyDescriptor(process, "platform");
  Object.defineProperty(process, "platform", { ...platform, value: "linux" });
  t.after(() => Object.defineProperty(process, "platform", platform));
  const diagnostic = t.mock.method(console, "error", () => {});
  const failure = new Error("Calculation failed");
  const bytes = Buffer.from('[{"time":120}]');
  let directory, snapshot;
  t.after(async () => {
    if (!directory) return;
    await rm(path.join(directory, "held"), { force: true });
    await rmdir(directory);
  });
  await assert.rejects(withIndicatorRawSnapshot(bytes, async file => {
    snapshot = file;
    directory = path.dirname(file);
    assert.deepEqual(await readFile(file), bytes);
    await writeFile(path.join(directory, "held"), "");
    throw failure;
  }), error => error === failure);
  await assert.rejects(readFile(snapshot), { code: "ENOENT" });
  assert.equal(diagnostic.mock.callCount(), 1);
});

test("indicator range rejects endpoints that are not real chart-candle buckets", () => {
  assert.throws(
    () => prepareIndicatorRangeInput(candles(), {
      from: 65,
      to: 120,
      chartTimeframeSeconds: 60,
    }),
    /chart-candle boundaries/i,
  );
});

test("partial range visits only nearby rows in a sorted RAW source", () => {
  const source = candles(60, 250_055);
  let indexedReads = 0;
  const observed = new Proxy(source, {
    get(target, property, receiver) {
      if (typeof property === "string" && /^\d+$/.test(property)) indexedReads++;
      return Reflect.get(target, property, receiver);
    },
  });
  const options = { from: 120_000, to: 120_600, chartTimeframeSeconds: 60 };
  const expected = source.filter((row) => {
    const bucket = Math.floor(row.time / 60) * 60;
    return bucket >= options.from && bucket <= options.to;
  });

  assert.deepEqual(prepareIndicatorRangeInput(observed, options).rows, expected);
  assert.ok(indexedReads < 500, `Partial lookup read ${indexedReads} of ${source.length} rows.`);
});

test("seeded chronological ranges match the former filter oracle", () => {
  let seed = 0x51f15e;
  const next = (limit) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed % limit; };
  for (let caseIndex = 0; caseIndex < 400; caseIndex++) {
    const timeframe = [1, 5, 10, 30, 60][next(5)];
    const rows = [];
    let time = 1000 + next(100);
    for (let index = 0, length = 1 + next(60); index < length; index++) {
      time += 1 + next(75);
      rows.push({ time, marker: index });
    }
    const firstBucket = Math.floor(rows[0].time / timeframe) * timeframe;
    const lastBucket = Math.floor(rows.at(-1).time / timeframe) * timeframe;
    const from = firstBucket + next(1 + (lastBucket - firstBucket) / timeframe) * timeframe;
    const to = from + next(1 + (lastBucket - from) / timeframe) * timeframe;
    const expected = rows.filter((row) => {
      const bucket = Math.floor(row.time / timeframe) * timeframe;
      return bucket >= from && bucket <= to;
    });
    const complete = from === firstBucket && to === lastBucket;
    const endpointsPresent = expected.length
      && Math.floor(expected[0].time / timeframe) * timeframe === from
      && Math.floor(expected.at(-1).time / timeframe) * timeframe === to;
    const options = { from, to, chartTimeframeSeconds: timeframe };
    if (!complete && !endpointsPresent) {
      assert.throws(() => prepareIndicatorRangeInput(rows, options), /endpoints are no longer available/i,
        `case ${caseIndex}`);
    } else {
      const actual = prepareIndicatorRangeInput(rows, options);
      assert.equal(actual.usesCompleteSource, complete, `case ${caseIndex}`);
      assert.deepEqual(actual.rows, complete ? rows : expected, `case ${caseIndex}`);
    }
  }
});

test("Windows range pipe gives Python the selected JSON without creating a data file", {
  skip: process.platform !== "win32",
}, async () => {
  const rows = candles(120, 175);
  let pipePath = null;
  const payload = await withIndicatorRangePipe(rows, async (nextPipePath) => {
    pipePath = nextPipePath;
    assert.match(pipePath, /^\\\\\.\\pipe\\tradingbot-indicator-range-/i);
    return readPipeWithPython(pipePath);
  });

  assert.deepEqual(JSON.parse(payload), rows);
  assert.equal(pipePath.startsWith("\\\\.\\pipe\\"), true);
});

test("full-range calculation sends the original RAW path to the unchanged bridge runner", async () => {
  const source = candles();
  const originalPath = "X:\\TradingBot\\data\\raw\\source.json";
  let preparation = null;
  const observed = await runIndicatorRangeCalculation({
    rows: source,
    sourcePath: originalPath,
    from: 60,
    to: 180,
    chartTimeframeSeconds: 60,
    onPrepared: (prepared) => { preparation = prepared; },
    run: async (inputPath) => inputPath,
  });

  assert.equal(observed, originalPath);
  assert.equal(preparation.usesCompleteSource, true);
  assert.equal(preparation.rowCount, source.length);
});

test("partial-range calculation streams only selected rows to the unchanged bridge runner", {
  skip: process.platform !== "win32",
}, async () => {
  const payload = await runIndicatorRangeCalculation({
    rows: candles(),
    sourcePath: "X:\\TradingBot\\data\\raw\\source.json",
    from: 120,
    to: 120,
    chartTimeframeSeconds: 60,
    run: readPipeWithPython,
  });

  assert.deepEqual(JSON.parse(payload).map((row) => row.time), [
    120, 125, 130, 135, 140, 145, 150, 155, 160, 165, 170, 175,
  ]);
});

test("finer analysis timeframe remains visible through the end of the selected to candle", {
  skip: process.platform !== "win32",
}, async () => {
  const payload = await runIndicatorRangeCalculation({
    rows: candles(),
    sourcePath: "X:\\TradingBot\\data\\raw\\source.json",
    from: 120,
    to: 120,
    chartTimeframeSeconds: 60,
    run: (inputPath, bounds) => runActualBridge(inputPath, bounds, 5),
  });

  assert.equal(payload.actualFrom, 120);
  assert.equal(payload.actualTo, 175);
});

test("range pipe handles an abrupt reader disconnect without an unhandled socket error", {
  skip: process.platform !== "win32",
}, async () => {
  const largeRange = Array.from({ length: 80_000 }, (_, index) => ({
    time: index + 1,
    open: index,
    high: index + 1,
    low: index,
    close: index + 1,
  }));

  await assert.rejects(
    withIndicatorRangePipe(largeRange, (pipePath) => new Promise((resolve, reject) => {
      const socket = net.createConnection(pipePath, () => {
        socket.destroy();
        setTimeout(() => resolve("reader closed"), 100);
      });
      socket.on("error", reject);
    })),
    /pipe|reset|broken|closed|EPIPE|ECONNRESET/i,
  );
});

test("an aborted range transport waits for its owned consumer to exit", {
  skip: process.platform !== "win32",
}, async () => {
  const controller = new AbortController();
  const rows = candles(5, 400_000);
  let exited = false;
  const operation = withIndicatorRangePipe(rows, pipePath => new Promise((resolve, reject) => {
    const socket = net.createConnection(pipePath, () => {
      controller.abort();
      socket.destroy();
      setTimeout(() => {
        exited = true;
        resolve();
      }, 100);
    });
    socket.on("error", reject);
  }), { signal: controller.signal });
  await assert.rejects(operation, /pipe|reset|broken|closed|EPIPE|ECONNRESET/i);
  assert.equal(exited, true);
});

test("a broken range pipe aborts and drains its owned consumer without aborting the caller signal", {
  skip: process.platform !== "win32",
}, async () => {
  const parent = new AbortController();
  let exited = false;
  const operation = withIndicatorRangePipe(candles(5, 400_000), (pipePath, signal) => new Promise((resolve, reject) => {
    signal?.addEventListener("abort", () => {
      setImmediate(() => {
        exited = true;
        resolve();
      });
    }, { once: true });
    const socket = net.createConnection(pipePath, () => socket.destroy());
    socket.on("error", reject);
  }), { signal: parent.signal });
  await assert.rejects(operation, /pipe|reset|broken|closed|EPIPE|ECONNRESET/i);
  assert.equal(parent.signal.aborted, false);
  assert.equal(exited, true);
});
