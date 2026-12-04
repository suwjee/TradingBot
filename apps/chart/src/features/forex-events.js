const common = [
  "federal funds rate", "fomc statement", "fomc press conference", "non-farm employment change",
  "cpi m/m", "cpi y/y", "core cpi m/m", "advance gdp q/q", "ism manufacturing pmi",
];
const gold = new Set([...common, "fomc economic projections", "core pce price index m/m",
  "fed chair * speaks", "fed chair * testifies", "fomc meeting minutes", "unemployment rate",
  "average hourly earnings m/m", "ism services pmi", "ppi m/m", "core ppi m/m",
  "retail sales m/m", "core retail sales m/m"]);
const directOil = new Map([
  ["crude oil inventories", "USD"], ["opec meetings", "All"], ["opec-jmmc meetings", "All"],
  ["api weekly statistical bulletin", "USD"],
]);
const china = new Set(["gdp q/y", "manufacturing pmi", "ratingdog manufacturing pmi", "industrial production y/y"]);

export const NEWS_GRACE_MS = 60 * 60 * 1000;
export const NEWS_ALERT_MS = 5 * 60 * 1000;

export function newsInstrument(instrument) {
  const symbol = String(instrument?.symbol ?? instrument ?? "").toUpperCase().split(":").at(-1).trim();
  if (/^(?:XAUUSD|GOLD)(?:[._-][A-Z0-9]+|[MR])?$/.test(symbol)) return "gold";
  if (/^(?:USOIL|USCRUDE|WTI|WTIUSD|XTIUSD|CL1!)(?:[._-][A-Z0-9]+|[MR])?$/.test(symbol)) return "oil";
  return null;
}

export function newsImpact(asset, { title, currency, impact }) {
  const name = title.toLowerCase().trim().replace(/\s+/g, " ")
    .replace(/ \(nfp\)$/, "")
    .replace(/^fed chair(?: .+)? (speaks|testifies)$/, "fed chair * $1");
  if (asset === "oil" && directOil.get(name) === currency) return impact === "Medium" ? "medium" : "high";
  if (impact !== "High" && impact !== "Medium") return null;
  const allowed = asset === "gold" ? currency === "USD" && gold.has(name)
    : asset === "oil" && ((currency === "USD" && common.includes(name)) || (currency === "CNY" && china.has(name)));
  return allowed ? impact.toLowerCase() : null;
}

export function relevantForexEvents(events, asset) {
  return events.flatMap(event => {
    const severity = newsImpact(asset, event);
    return severity ? [{ ...event, severity }] : [];
  });
}
