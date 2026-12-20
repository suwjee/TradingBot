const tehranExactClock = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Tehran", hourCycle: "h23",
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit",
});

export function formatTehranTimestamp(seconds, separator = " ") {
  const date = new Date(seconds * 1000);
  if (!Number.isFinite(date.getTime())) return "—";
  const fields = Object.fromEntries(tehranExactClock.formatToParts(date)
    .filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
  return `${fields.year}-${fields.month}-${fields.day}${separator}${fields.hour}:${fields.minute}:${fields.second}`;
}

export function formatInventoryDateTime(value) {
  const text = String(value ?? "");
  if (/^\d{9,12}$/.test(text) && Number.isSafeInteger(Number(text))) {
    return formatTehranTimestamp(Number(text));
  }
  return text.replace(
    /^(\d{4}-\d{2}-\d{2}[ T])(\d{2})-(\d{2})-(\d{2})(.*)$/,
    "$1$2:$3:$4$5",
  );
}

export function formatSymbolUpdateAge(updatedAt, now = Date.now()) {
  const timestamp = typeof updatedAt === "number" ? updatedAt : Date.parse(updatedAt);
  if (!Number.isFinite(timestamp)) return "";
  const minutes = Math.floor(Math.max(0, now - timestamp) / 60_000);
  if (minutes === 0) return "<1m  ago";
  const parts = [[Math.floor(minutes / 1440), "d"], [Math.floor(minutes / 60) % 24, "h"], [minutes % 60, "m"]];
  return [...parts.filter(([value]) => value).map(([value, unit]) => `${value}${unit}`), "ago"].join("  ");
}

export function formatSymbolWithBroker(item = {}) {
  const broker = String(item.broker || "").trim().replaceAll("_", ":");
  const symbol = String(item.symbol || "").trim().replaceAll("_", ":");
  if (!broker || !symbol || symbol.includes(":")) return symbol || broker || "—";
  return `${broker}:${symbol}`;
}

export function shortChartId(id) {
  return typeof id === "string" && id ? id.slice(0, 8).toUpperCase() : "—";
}

const fxCurrencies = new Set("AUD CAD CHF CNH CZK DKK EUR GBP HKD HUF JPY MXN NOK NZD PLN SAR SEK SGD THB TRY USD ZAR".split(" "));
const commodityPipSizes = new Map([
  ["XAUUSD", 0.01],
  ["XAGUSD", 0.01],
  ["USOIL", 0.01],
  ["USOILSPOT", 0.01],
  ["UKOIL", 0.01],
  ["UKOILSPOT", 0.01],
  ["XTIUSD", 0.01],
  ["XBRUSD", 0.01],
]);

export function symbolPipSize(symbol) {
  const ticker = String(symbol ?? "").trim().toUpperCase().split(":").at(-1).replace("/", "");
  const commoditySize = commodityPipSizes.get(ticker);
  if (commoditySize != null) return commoditySize;
  const base = ticker.slice(0, 3), quote = ticker.slice(3);
  if (fxCurrencies.has(base) && fxCurrencies.has(quote) && base !== quote) {
    return quote === "JPY" ? 0.01 : 0.0001;
  }
  return null;
}
