import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

const isDigest = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const isRawName = value => typeof value === "string" && /^[^/\\:]+\.json$/i.test(value)
  && !value.startsWith(".") && !value.endsWith(".meta.json");
const logName = /^\.update-[a-f0-9-]{36}\.commit$/;

export function recordRawPublication(stagingPath, dataPath, dataSha256, previousPath, previousSha256) {
  const marker = `${stagingPath}.commit`;
  fs.writeFileSync(marker, JSON.stringify({
    filename: path.basename(dataPath), dataSha256,
    previousFilename: previousPath ? path.basename(previousPath) : undefined, previousSha256,
  }), { encoding: "utf8", flag: "wx", flush: true });
  return marker;
}

function matchesDigest(file, sha256) {
  return fs.lstatSync(file, { throwIfNoEntry: false })?.isFile()
    && createHash("sha256").update(fs.readFileSync(file)).digest("hex") === sha256;
}

function matchingSidecar(file, filename, dataSha256) {
  if (!fs.lstatSync(file, { throwIfNoEntry: false })?.isFile()) return false;
  try {
    const meta = JSON.parse(fs.readFileSync(file, "utf8"));
    return meta?.filename === filename && meta.dataSha256 === dataSha256 && Boolean(meta.chartId);
  } catch (error) {
    if (error instanceof SyntaxError) return false;
    throw error;
  }
}

function recoverPublication(directory, name) {
  const marker = path.join(directory, name);
  const { filename, dataSha256, previousFilename, previousSha256 } = JSON.parse(fs.readFileSync(marker, "utf8"));
  if (!isRawName(filename) || !isDigest(dataSha256) || (previousSha256 !== undefined && !isDigest(previousSha256))
    || (previousFilename !== undefined && (!isRawName(previousFilename) || !isDigest(previousSha256)
      || previousFilename === filename))) return;
  const staging = marker.slice(0, -".commit".length);
  const stagedData = `${staging}.data.tmp`;
  const stagedMeta = `${staging}.meta.tmp`;
  const data = path.join(directory, filename);
  const meta = `${data}.meta.json`;
  const installed = matchesDigest(data, dataSha256);
  const metadataInstalled = matchingSidecar(meta, filename, dataSha256);
  if ((!installed && !matchesDigest(stagedData, dataSha256))
    || (!metadataInstalled && !matchingSidecar(stagedMeta, filename, dataSha256))) return;
  if (!installed && fs.existsSync(data) && (previousFilename || !matchesDigest(data, previousSha256))) return;
  if (!metadataInstalled) fs.renameSync(stagedMeta, meta);
  if (!installed) fs.renameSync(stagedData, data);
  if (previousFilename) {
    const previous = path.join(directory, previousFilename);
    if (matchesDigest(previous, previousSha256)) fs.unlinkSync(previous);
    if (!fs.existsSync(previous)) fs.rmSync(`${previous}.meta.json`, { force: true });
  }
  for (const file of [stagedData, stagedMeta, marker]) fs.rmSync(file, { force: true });
}

export function recoverRawPublications(root) {
  function walk(directory) {
    let entries;
    try { entries = fs.readdirSync(directory, { withFileTypes: true }); }
    catch (error) {
      if (error.code !== "ENOENT") console.warn("Could not inspect a RAW directory for pending publications.", error.code ?? error.name);
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) walk(path.join(directory, entry.name));
      if (!entry.isFile() || !logName.test(entry.name)) continue;
      try { recoverPublication(directory, entry.name); }
      catch (error) { console.warn("Could not recover a pending RAW publication.", error.code ?? error.name); }
    }
  }
  walk(root);
}
