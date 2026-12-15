import test from "node:test";
import assert from "node:assert/strict";

import { formatInventoryDateTime, formatSymbolUpdateAge, formatSymbolWithBroker, symbolPipSize } from "../../src/ui/symbol-format.js";

test("symbol inventory times use colon separators without changing the date", () => {
  assert.equal(
    formatInventoryDateTime("2026-09-03 19-05-48"),
    "2026-09-03 19:05:48",
  );
  assert.equal(
    formatInventoryDateTime("2026-09-03 19:05:48"),
    "2026-09-03 19:05:48",
  );
});

test("numeric RAW bounds display complete Tehran dates in symbol selection", () => {
  const epochSeconds = Date.UTC(2026, 9, 9, 19, 2, 6) / 1000;
  assert.equal(formatInventoryDateTime(epochSeconds), "2026-10-09 22:32:06");
});

test("symbol inventory formatting leaves unknown values intact", () => {
  assert.equal(formatInventoryDateTime("unknown"), "unknown");
  assert.equal(formatInventoryDateTime(""), "");
});

test("symbol update age uses elapsed days, hours and minutes from the current clock", () => {
  const updated = "2026-12-13T10:00:00Z";
  assert.equal(formatSymbolUpdateAge(updated, Date.parse("2026-12-16T07:33:00Z")), "2d  21h  33m  ago");
  assert.equal(formatSymbolUpdateAge(updated, Date.parse("2026-12-14T10:29:59Z")), "1d  29m  ago");
  assert.equal(formatSymbolUpdateAge(updated, Date.parse("2026-12-13T13:02:00Z")), "3h  2m  ago");
  assert.equal(formatSymbolUpdateAge(updated, Date.parse(updated)), "<1m  ago");
  assert.equal(formatSymbolUpdateAge(undefined), "");
});

test("symbol labels include their broker exactly once", () => {
  assert.equal(formatSymbolWithBroker({ broker: "FXCM", symbol: "USOIL" }), "FXCM:USOIL");
  assert.equal(formatSymbolWithBroker({ broker: "FOREXCOM", symbol: "FOREXCOM:XAUUSD" }), "FOREXCOM:XAUUSD");
});

test("Measure resolves pip sizes from the instrument and leaves unrecognized sizes unknown", () => {
  assert.equal(symbolPipSize("FOREXCOM:XAUUSD"), 0.01);
  assert.equal(symbolPipSize("FXCM:USOIL"), 0.01);
  assert.equal(symbolPipSize("FXCM:USOILSPOT"), 0.01);
  assert.equal(symbolPipSize("fxcm:USD/JPY"), 0.01);
  assert.equal(symbolPipSize("fxcm:eurusd"), 0.0001);
  assert.equal(symbolPipSize("COINBASE:BTCUSD"), null);
});
