import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { createChartScreenshotApi, getPicturesDirectory } from "../../server/chart-screenshot.js";
import { formatTehranFileTime } from "../../src/features/raw-file-contract.js";

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=", "base64");

test("the screenshot destination uses the current Windows Pictures location", {
  skip: process.platform !== "win32",
}, async () => {
  const command = "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; " +
    "[Environment]::GetFolderPath('MyPictures', 'DoNotVerify')";
  const expected = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", command], {
    encoding: "utf8", windowsHide: true, timeout: 15_000,
  }).trim();
  assert.ok(path.isAbsolute(expected));
  assert.equal(await getPicturesDirectory(), expected);
});

test("chart screenshot writes identical PNG bytes and gives simultaneous captures unique names", async t => {
  const pictures = await mkdtemp(path.join(tmpdir(), "qg-screenshot-"));
  const server = createServer(createChartScreenshotApi({
    pictures, findChart: id => id === "gold" ? { broker: "FOREXCOM", symbol: "XAUUSD" } : null,
  }));
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await rm(pictures, { recursive: true, force: true });
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const now = Date.now();
  const url = `${origin}/api/chart-screenshot?chartId=gold&at=${now}`;
  const send = (body, headers = {}) => fetch(url, {
    method: "POST", headers: { Origin: origin, "Content-Type": "image/png", ...headers }, body,
  });
  assert.equal((await send(png, { Origin: "https://example.test" })).status, 403);
  assert.equal((await send(png.subarray(0, -6))).status, 400);
  assert.deepEqual(await readdir(pictures), []);
  const results = await Promise.all([send(png), send(png)]);
  assert.deepEqual(results.map(response => response.status), [201, 201]);
  const captured = await Promise.all(results.map(response => response.json()));
  const timestamp = formatTehranFileTime(Math.floor(now / 1000));
  const directory = timestamp.slice(0, 10);
  const stem = `FOREXCOM_XAUUSD_${timestamp.replace(/[ -]/g, "_")}`;
  assert.deepEqual(captured.map(item => item.filename).sort(), [`${stem}.png`, `${stem}_2.png`]);
  for (const item of captured) {
    assert.equal(item.date, directory);
    assert.deepEqual(await readFile(path.join(pictures, "QG chart workstation", directory, item.filename)), png);
  }
});
