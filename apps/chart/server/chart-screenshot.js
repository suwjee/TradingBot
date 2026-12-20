import { execFile } from "node:child_process";
import { mkdir, open, unlink } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { formatTehranFileTime } from "../src/features/raw-file-contract.js";
import { readBoundedBody } from "./request-body.js";

const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const pngEnd = Buffer.from("0000000049454e44ae426082", "hex");
const maxBytes = 32 * 1024 * 1024;
const runFile = promisify(execFile);

export async function getPicturesDirectory() {
  if (process.platform !== "win32") return path.join(homedir(), "Pictures");
  const command = "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; " +
    "[Environment]::GetFolderPath('MyPictures', 'DoNotVerify')";
  const powershell = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const { stdout } = await runFile(powershell, ["-NoProfile", "-NonInteractive", "-Command", command], {
    windowsHide: true, timeout: 15_000,
  });
  const directory = stdout.trim();
  if (!path.isAbsolute(directory)) throw new Error("Windows did not return a Pictures folder.");
  return directory;
}

function safeInstrumentPart(value) {
  return String(value || "").toUpperCase().replace(/[^A-Z0-9._-]+/g, "_").slice(0, 60);
}

async function saveScreenshot(directory, stem, png) {
  for (let index = 1; ; index++) {
    const name = `${stem}${index === 1 ? "" : `_${index}`}.png`;
    const target = path.join(directory, name);
    let file;
    try { file = await open(target, "wx"); }
    catch (error) {
      if (error.code === "EEXIST") continue;
      throw error;
    }
    try {
      await file.writeFile(png);
      await file.close();
    } catch (error) {
      await file.close().catch(() => {});
      await unlink(target).catch(() => {});
      throw error;
    }
    return name;
  }
}

export function createChartScreenshotApi({ findChart, pictures }) {
  return async (req, res) => {
    function reply(status, payload) {
      res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(JSON.stringify(payload));
    }
    if (req.method !== "POST") return reply(405, { error: "POST is required." });
    const origin = `${req.socket.encrypted ? "https" : "http"}://${req.headers.host}`;
    if (req.headers.origin !== origin || req.headers["sec-fetch-site"] === "cross-site") {
      return reply(403, { error: "Take the screenshot from the Chart workspace." });
    }
    if (req.headers["content-type"] !== "image/png") return reply(415, { error: "A PNG screenshot is required." });
    const query = new URL(req.url, "http://localhost").searchParams;
    const capturedAt = Number(query.get("at"));
    if (!Number.isSafeInteger(capturedAt) || Math.abs(Date.now() - capturedAt) > 5 * 60_000) {
      return reply(400, { error: "The screenshot capture time is invalid." });
    }
    let png;
    try { png = await readBoundedBody(req, maxBytes, "The PNG screenshot exceeds 32 MiB.", { binary: true }); }
    catch (error) { return reply(400, { error: error.message }); }
    if (png.length < 45 || !png.subarray(0, 8).equals(pngSignature) || !png.subarray(-12).equals(pngEnd)) {
      return reply(400, { error: "The PNG screenshot is incomplete." });
    }
    try {
      const chartId = query.get("chartId");
      const chart = chartId && findChart(chartId);
      if (chartId && !chart) return reply(404, { error: "The captured chart is no longer available." });
      const instrument = [chart?.broker, chart?.symbol].map(safeInstrumentPart).filter(Boolean).join("_") || "CHART";
      const timestamp = formatTehranFileTime(Math.floor(capturedAt / 1000));
      const date = timestamp.slice(0, 10);
      const directory = path.join(pictures ?? await getPicturesDirectory(), "QG chart workstation", date);
      await mkdir(directory, { recursive: true });
      const filename = await saveScreenshot(directory, `${instrument}_${timestamp.replace(/[ -]/g, "_")}`, png);
      reply(201, { date, filename });
    } catch {
      reply(500, { error: "Could not save the PNG in Pictures / QG chart workstation." });
    }
  };
}
