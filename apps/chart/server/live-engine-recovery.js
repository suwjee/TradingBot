import { createHash } from "node:crypto";

export function restoreRawSnapshot(current, { rawBytes, rawSha256 }) {
  if (!Number.isSafeInteger(rawBytes) || rawBytes <= 0 || rawBytes > current.length) return null;

  // The RAW appender replaces the closing bracket with a comma and preserves
  // the original trailing whitespace after the new closing bracket.
  const closing = current.lastIndexOf(0x5d);
  if (closing < 0) return null;
  const ending = current.subarray(closing);
  const boundary = rawBytes - ending.length;
  if (boundary < 1 || (boundary !== closing && current[boundary] !== 0x2c)) return null;
  const prefix = current.subarray(0, boundary);
  const digest = createHash("sha256").update(prefix).update(ending).digest("hex");
  if (digest !== rawSha256) return null;
  return boundary === closing ? current : Buffer.concat([prefix, ending], rawBytes);
}

function serializeStableIndicator(payload) {
  const { timings: _timings, ...output } = payload;
  return JSON.stringify(output);
}

function digest(serialized) {
  return createHash("sha256").update(serialized).digest("hex");
}

export function indicatorDigest(payload) {
  return digest(serializeStableIndicator(payload));
}

export function serializeLiveIndicator(payload) {
  const stable = serializeStableIndicator(payload);
  let output = stable;
  if (Object.hasOwn(payload, "timings")) {
    if (Object.keys(payload).at(-1) === "timings") {
      // The bridge adds timings after the calculation fields. Reuse their JSON
      // for the report and checkpoint while keeping the response field order.
      const timings = JSON.stringify(payload.timings);
      if (timings !== undefined) {
        const separator = stable === "{}" ? "" : ",";
        output = `${stable.slice(0, -1)}${separator}"timings":${timings}}`;
      }
    } else {
      output = JSON.stringify(payload);
    }
  }
  return { output, resultDigest: digest(stable) };
}
