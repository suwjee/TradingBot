import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_FARAZ_SYMBOLS, isQualifiedFarazSymbol, normalizeFarazSymbol, parseFarazSymbolInput } from "../../src/features/faraz-symbol.js";

test("FARAZ symbols reject persisted placeholders and use the selected RAW identity", () => {
  assert.equal(isQualifiedFarazSymbol("—"), false);
  assert.equal(normalizeFarazSymbol("—", "FXCM:USOIL"), "FXCM:USOIL");
  assert.equal(normalizeFarazSymbol("USOIL", "FXCM:USOIL"), "FXCM:USOIL");
});

test("FARAZ Dashboard symbols keep Binance futures suffixes and separate broker prefixes", () => {
  for (const [wire, saved] of [["CAKEUSDT_FUTURES", "CAKEUSDT_FUTURES"], ["BTCUSDT", "BTCUSDT"],
    ["ETHUSDT_FUTURES", "ETHUSDT_FUTURES"], ["FXCM_USOIL", "FXCM:USOIL"],
    ...["XAUUSD", "USDJPY", "USDCAD"].map(symbol => [`FOREXCOM_${symbol}`, `FOREXCOM:${symbol}`])]) {
    assert.equal(parseFarazSymbolInput(`https://faraz.io/dashboard?s=${wire}&i=30S&adj=2`), saved);
  }
  assert.equal(parseFarazSymbolInput(" btcusdt "), "BTCUSDT");
  assert.equal(parseFarazSymbolInput(" forexcom:xauusd "), "FOREXCOM:XAUUSD");
  assert.ok(DEFAULT_FARAZ_SYMBOLS.includes("BTCUSDT"));
  assert.throws(() => parseFarazSymbolInput("https://example.com/dashboard?s=BTCUSDT"));
  assert.throws(() => parseFarazSymbolInput("https://faraz.io/dashboard?i=30S"));
});

test("FARAZ symbols preserve valid qualified custom identities", () => {
  assert.equal(isQualifiedFarazSymbol("forexcom:xauusd"), true);
  assert.equal(normalizeFarazSymbol("forexcom:xauusd", "FXCM:USOIL"), "FOREXCOM:XAUUSD");
});
