import net from "node:net";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, rmdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

function bucketTime(value, timeframeSeconds) {
  return Math.floor(Number(value) / timeframeSeconds) * timeframeSeconds;
}

function bucketBoundaryIndex(rows, bucket, timeframeSeconds, afterBoundary = false) {
  let left = 0;
  let right = rows.length;
  while (left < right) {
    const middle = left + Math.floor((right - left) / 2);
    const middleBucket = bucketTime(rows[middle].time, timeframeSeconds);
    if (middleBucket < bucket || (afterBoundary && middleBucket === bucket)) left = middle + 1;
    else right = middle;
  }
  return left;
}

export function prepareIndicatorRangeInput(rows, { from, to, chartTimeframeSeconds } = {}) {
  const start = Number(from);
  const end = Number(to);
  const timeframe = Number(chartTimeframeSeconds);
  if (!Array.isArray(rows) || !rows.length) throw new Error("The selected RAW source contains no candles.");
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end) {
    throw new Error("The indicator range must use ordered candle times.");
  }
  if (!Number.isSafeInteger(timeframe) || timeframe < 1) {
    throw new Error("The chart timeframe must be a positive whole number of seconds.");
  }
  if (bucketTime(start, timeframe) !== start || bucketTime(end, timeframe) !== end) {
    throw new Error("The indicator range must use chart-candle boundaries.");
  }

  const sourceFrom = bucketTime(rows[0].time, timeframe);
  const sourceTo = bucketTime(rows.at(-1).time, timeframe);
  if (start < sourceFrom || end > sourceTo) {
    throw new Error("The indicator range is outside the available chart candles.");
  }
  if (start === sourceFrom && end === sourceTo) {
    return { rows, usesCompleteSource: true };
  }

  // RAW rows have already passed strict chronology validation at the store
  // boundary, so their chart buckets are nondecreasing.
  const first = bucketBoundaryIndex(rows, start, timeframe);
  const afterLast = bucketBoundaryIndex(rows, end, timeframe, true);
  const selected = rows.slice(first, afterLast);
  if (!selected.length
    || bucketTime(selected[0].time, timeframe) !== start
    || bucketTime(selected.at(-1).time, timeframe) !== end) {
    throw new Error("The indicator range endpoints are no longer available. Reload the chart and select the range again.");
  }
  return { rows: selected, usesCompleteSource: false };
}

export async function withIndicatorRangePipe(rows, consume, options) {
  if (!Array.isArray(rows) || !rows.length) throw new Error("A non-empty indicator range is required.");
  return withIndicatorInputPipe(Buffer.from(JSON.stringify(rows), "utf8"), consume, options);
}

export async function withIndicatorRawSnapshot(bytes, consume, { signal } = {}) {
  if (process.platform === "win32") return withIndicatorInputPipe(bytes, consume, { signal });
  signal?.throwIfAborted();
  const directory = await mkdtemp(path.join(tmpdir(), "tradingbot-indicator-"));
  const snapshot = path.join(directory, "raw.json");
  async function removeSnapshot() {
    await rm(snapshot, { force: true });
    await rmdir(directory);
  }
  let result;
  try {
    await writeFile(snapshot, bytes, { flag: "wx", signal });
    result = await consume(snapshot, signal);
  } catch (error) {
    await removeSnapshot().catch(cleanupError => {
      console.error("Could not remove the temporary indicator RAW snapshot.", cleanupError);
    });
    throw error;
  }
  await removeSnapshot();
  return result;
}

export async function withIndicatorInputPipe(payload, consume, { signal } = {}) {
  signal?.throwIfAborted();
  if (process.platform !== "win32") {
    throw new Error("In-memory ranged indicator input requires Windows named-pipe support.");
  }
  if (!Buffer.isBuffer(payload) || !payload.length || typeof consume !== "function") {
    throw new Error("A non-empty indicator range and consumer are required.");
  }

  const pipePath = `\\\\.\\pipe\\tradingbot-indicator-range-${process.pid}-${randomUUID()}`;
  const sockets = new Set();
  const transport = signal && new AbortController();
  const taskSignal = transport && AbortSignal.any([signal, transport.signal]);
  let rejectTransport;
  let transportSettled = false;
  const transportFailure = new Promise((_, reject) => { rejectTransport = reject; });
  const failTransport = (error) => {
    if (transportSettled) return;
    const failure = new Error(`Indicator range pipe failed: ${error.message}`);
    failure.cause = error;
    rejectTransport(failure);
    transport?.abort(failure);
  };
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
    socket.once("error", failTransport);
    socket.end(payload);
  });

  await new Promise((resolve, reject) => {
    const onError = (error) => reject(error);
    server.once("error", onError);
    server.listen(pipePath, () => {
      server.off("error", onError);
      resolve();
    });
  });
  server.on("error", failTransport);

  const consuming = Promise.resolve().then(() => {
    taskSignal?.throwIfAborted();
    return consume(pipePath, taskSignal);
  });
  try {
    return await Promise.race([consuming, transportFailure]);
  } finally {
    transportSettled = true;
    for (const socket of sockets) socket.destroy();
    await new Promise((resolve) => server.close(resolve));
    // The pipe may report a broken socket while the aborted consumer is
    // still exiting. Preserve the calculation slot until the consumer stops.
    if (taskSignal?.aborted) await consuming.catch(() => {});
  }
}

export async function runIndicatorRangeCalculation({
  rows,
  sourcePath,
  from,
  to,
  chartTimeframeSeconds,
  onPrepared = () => {},
  run,
  signal,
} = {}) {
  signal?.throwIfAborted();
  if (typeof sourcePath !== "string" || !sourcePath || typeof run !== "function") {
    throw new Error("The indicator calculation source and runner are required.");
  }
  const prepared = prepareIndicatorRangeInput(rows, { from, to, chartTimeframeSeconds });
  const bounds = {
    fromTime: Number(from),
    toTime: Number(prepared.rows.at(-1).time),
    usesCompleteSource: prepared.usesCompleteSource,
    rowCount: prepared.rows.length,
  };
  onPrepared(bounds);
  if (prepared.usesCompleteSource) return run(sourcePath, bounds, signal);
  return withIndicatorRangePipe(prepared.rows, (pipePath, taskSignal) => run(pipePath, bounds, taskSignal), { signal });
}
