import fs from "node:fs";
import { pipeline } from "node:stream/promises";
import { sendApiJson } from "./api-routing.js";

function entityTag(stat) {
  return `"${[stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].map(value => value.toString(16)).join("-")}"`;
}

function matchesEntityTag(header, expected) {
  if (String(header || "").trim() === "*") return true;
  return String(header || "")
    .split(",")
    .map((value) => value.trim().replace(/^W\//, ""))
    .includes(expected);
}

export async function sendCandleFile(req, res, dataPath) {
  const file = await fs.promises.open(dataPath, "r");
  try {
    const stat = await file.stat({ bigint: true });
    const etag = entityTag(stat);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "private, no-cache");
    res.setHeader("ETag", etag);
    if (matchesEntityTag(req.headers?.["if-none-match"], etag)) {
      res.statusCode = 304;
      res.end();
      return;
    }
    res.setHeader("Content-Length", stat.size.toString());
    if (req.method === "HEAD") return res.end();
    await pipeline(file.createReadStream({ autoClose: false }), res);
  } finally {
    await file.close();
  }
}

export function createCandleFileHandler(rawStore, describeFile) {
  return async (req, res) => {
    try {
      const { searchParams } = new URL(req.url ?? "", "http://localhost");
      const id = searchParams.get("id");
      const chartId = searchParams.get("chartId");
      const file = chartId ? rawStore.getListed(id) : rawStore.resolve(id);
      if (file && (!chartId || file.chartId === chartId)) {
        try {
          await sendCandleFile(req, res, file.dataPath);
          return;
        } catch (error) {
          if (error.code !== "ENOENT" || res.headersSent) throw error;
          if (res.destroyed) return;
        }
      }
      const successor = chartId && rawStore.findReadSuccessor(id, chartId);
      if (successor) return sendApiJson(res, 200, { code: "RAW_CHANGED", file: describeFile(successor) });
      res.statusCode = 404;
      res.setHeader("Cache-Control", "no-store");
      res.end("Candle file not found");
    } catch (error) {
      if (res.destroyed) return;
      if (!res.headersSent) res.statusCode = 500;
      if (!res.writableEnded) res.end("Unable to read candle file");
    }
  };
}
