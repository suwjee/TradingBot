const QUALIFIED_FARAZ_SYMBOL = /^[A-Z0-9][A-Z0-9._-]*:[A-Z0-9][A-Z0-9._-]*$/;
const BARE_FARAZ_SYMBOL = /^[A-Z0-9][A-Z0-9._-]*$/;

export function isQualifiedFarazSymbol(value) {
  return QUALIFIED_FARAZ_SYMBOL.test(String(value || "").trim().toUpperCase());
}

export const DEFAULT_FARAZ_SYMBOLS = ["FOREXCOM:XAUUSD", "FXCM:USOIL", "BTCUSDT"];

export function parseFarazSymbolInput(value) {
  let token = String(value || "").trim();
  if (/^https?:\/\//i.test(token)) {
    const url = new URL(token);
    if (!/^(?:faraz\.io|ir[34]\.faraz\.io)$/i.test(url.hostname) || url.pathname !== "/dashboard")
      throw new Error("Use a FARAZ dashboard link.");
    token = url.searchParams.get("s") || "";
    const qualifiedFutures = /^(?:BINANCE|FOREXCOM|FXCM)_/i.test(token);
    if (!token.includes(":") && (qualifiedFutures || !/_FUTURES$/i.test(token))) token = token.replace("_", ":");
  }
  const symbol = normalizeFarazSymbol(token);
  if (!symbol) throw new Error("Enter a FARAZ dashboard link or a valid symbol.");
  return symbol;
}

export function normalizeFarazSymbol(value, fallback = "") {
  const requested = String(value || "").trim().toUpperCase();
  const defaultSymbol = String(fallback || "").trim().toUpperCase();
  if (isQualifiedFarazSymbol(requested)) return requested;
  if (BARE_FARAZ_SYMBOL.test(requested)) {
    if (isQualifiedFarazSymbol(defaultSymbol) && defaultSymbol.split(":").at(-1) === requested) return defaultSymbol;
    return requested;
  }
  return isQualifiedFarazSymbol(defaultSymbol) ? defaultSymbol : "";
}
