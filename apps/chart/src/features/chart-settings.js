import { desktopSiteRequested, workstationScale } from "../platform/layout-mode.js";

export const CHART_SETTINGS_KEY = "market-canvas:chart-settings:v1";
export const chartSettingsPreference = "chart-settings";

export const chartSettingsDefaults = {
  zoom: 100, priceDecimals: 2, timeFormat: "compact", labelTimeFormat: "full",
  backgroundColor: "#ffffff", axisTextColor: "#5f636e", axisFontSize: 10,
  upColor: "#089981", downColor: "#f23645", wickUpColor: "#089981", wickDownColor: "#f23645",
  crosshair: true, crosshairMode: "free", crosshairStyle: "dot", crosshairWidth: 1,
  crosshairColor: "#9598a1", crosshairLabelColor: "#2962ff", gridVisible: false, gridColor: "#eceef2",
  priceBorder: true, timeBorder: true, rightPadding: 25, watermark: false,
  newsMinutes: 60, notifyInfo: true, notifySuccess: true, notifyError: true,
  notifyTrading: true, notifySystem: true, notifySound: true,
  logLevel: "info", logInterval: 30, logIntervalUnit: "seconds", logRetentionDays: 7,
  logChart: true, logIndicator: true, logData: true, logAlerts: true, logRuntime: true,
};

const row = (label, input, description = "") =>
  `<label class="chart-pref"><span><strong>${label}</strong>${description ? `<small>${description}</small>` : ""}</span>${input}</label>`;
const control = (key, type, extra = "") => `<input id="${key}" data-chart-setting="${key}" type="${type}" ${extra}>`;
const toggle = (key, label, description) => row(label, control(key, "checkbox", 'role="switch"'), description);
const color = (key, label) => row(label, control(key, "color", "data-native-color"));
const number = (key, label, min, max, description) =>
  row(label, control(key, "number", `min="${min}" max="${max}" step="1"`), description);
const select = (key, label, options, description) => row(label,
  `<select id="${key}" data-chart-setting="${key}">${options.map(([value, name]) =>
    `<option value="${value}">${name}</option>`).join("")}</select>`, description);
const options = values => values.map(value => [value, value]);
const formats = [["compact", "DD MMM HH:mm"], ["numeric", "DD/MM HH:mm"], ["time", "HH:mm:ss"], ["full", "YYYY-MM-DD HH:mm:ss"]];
const group = (title, ...rows) => `<section class="chart-pref-group"><h3>${title}</h3><div>${rows.join("")}</div></section>`;

const pages = [
  ["display", "Display", group("Workstation",
    select("zoom", "Interface scale", Array.from({ length: 10 }, (_, i) => [60 + i * 10, `${60 + i * 10}%`]),
      "Scale text, icons, panels and chart together.")) +
    group("Price and time",
      select("priceDecimals", "Price decimals", options([0, 1, 2, 3, 4, 5, 6, 7, 8])),
      select("timeFormat", "Time axis format", formats),
      select("labelTimeFormat", "Chart label time format", formats, "Crosshair and drawing timestamps use Tehran time."),
      number("axisFontSize", "Axis font size (px)", 8, 24),
      toggle("priceBorder", "Price scale border"), toggle("timeBorder", "Time scale border"),
      number("rightPadding", "Right-side space on load (%)", 0, 60))],
  ["canvas", "Canvas", group("Chart surface",
    color("backgroundColor", "Background"), color("axisTextColor", "Axis text"), toggle("gridVisible", "Grid lines"), color("gridColor", "Grid color")) +
    group("Candles", color("upColor", "Bullish body and border"), color("downColor", "Bearish body and border"),
      color("wickUpColor", "Bullish wick"), color("wickDownColor", "Bearish wick"))],
  ["crosshair", "Crosshair", group("Tracking guides",
    toggle("crosshair", "Show crosshair in Cursor mode", "Drawing tools always show both guides and labels."),
    select("crosshairMode", "Cursor tracking", [["free", "Free"], ["magnet", "Snap to candle close"]]),
    select("crosshairStyle", "Line style", [["solid", "Solid"], ["dash", "Dashed"], ["dot", "Dotted"]]),
    select("crosshairWidth", "Line width (px)", options([1, 2, 3, 4])),
    color("crosshairColor", "Guide color"), color("crosshairLabelColor", "Price and time label color"))],
  ["news", "News", group("Forex news",
    number("newsMinutes", "Keep chart markers after release (minutes)", 0, 1440, "Zero hides markers when their scheduled release time passes."))],
  ["notifications", "Notifications", group("Workstation messages",
    toggle("notifyInfo", "Information"), toggle("notifySuccess", "Success"), toggle("notifyError", "Errors")) +
    group("Trading alerts", toggle("notifyTrading", "In-app alerts"), toggle("notifySystem", "Desktop notifications"),
      toggle("notifySound", "Alert sound"))],
  ["logs", "Log levels", '<p class="chart-pref-note">Preview · Preferences are saved for a future logging release.</p>' +
    group("Collection",
      select("logLevel", "Minimum severity", [["trace", "Trace"], ["debug", "Debug"], ["info", "Information"], ["warn", "Warning"], ["error", "Error"], ["fatal", "Fatal"]]),
      number("logInterval", "Collection interval", 1, 1440),
      select("logIntervalUnit", "Interval unit", options(["seconds", "minutes"])),
      number("logRetentionDays", "Retention (days)", 1, 365)) +
    group("Sources", toggle("logChart", "Chart and drawings"), toggle("logIndicator", "Indicator and Engine"),
      toggle("logData", "RAW and FARAZ"), toggle("logAlerts", "Alerts"), toggle("logRuntime", "Local runtime"))],
];

export function chartSettingsMarkup(icon) {
  return `<div id="chartSettings" class="settings-backdrop hidden">
    <section class="settings-panel modern-chart-settings" role="dialog" aria-modal="true" aria-labelledby="chartSettingsTitle">
      <header><span class="chart-pref-icon">${icon("chartSettings", 19)}</span><strong id="chartSettingsTitle">Chart settings</strong>
        <button id="closeSettings" class="icon-btn" type="button" aria-label="Close settings">${icon("close", 18)}</button></header>
      <div class="chart-pref-layout" id="chartPrefLayout">
        <div class="chart-pref-tabs" role="tablist" aria-label="Chart settings categories">${pages.map(([id, title], index) =>
          `<button id="chart-tab-${id}" type="button" role="tab" data-chart-tab="${id}" aria-selected="${index === 0}"
            aria-controls="chart-prefs-${id}" tabindex="${index ? -1 : 0}">${title}</button>`).join("")}</div>
        <div class="chart-pref-body">${pages.map(([id, , content], index) =>
          `<div id="chart-prefs-${id}" role="tabpanel" aria-labelledby="chart-tab-${id}"${index ? " hidden" : ""}>${content}</div>`).join("")}</div>
      </div>
      <footer><button type="button" id="resetChartSettings">Restore defaults</button><button type="button" id="doneChartSettings" class="primary">Done</button></footer>
    </section>
  </div>`;
}

let requestedScale = 100;
let desktopResizeListener = false;

function updateInterfaceScale() {
  const scale = workstationScale(requestedScale, document.documentElement.clientWidth, desktopSiteRequested);
  document.documentElement.style.zoom = scale;
  document.documentElement.style.setProperty("--app-viewport-height", `${100 / scale}dvh`);
}

export function applyInterfaceScale(zoom) {
  requestedScale = zoom;
  updateInterfaceScale();
  if (desktopSiteRequested && !desktopResizeListener) {
    desktopResizeListener = true;
    window.addEventListener("resize", updateInterfaceScale, { passive: true });
  }
}

export function readChartSettings(storage = globalThis.localStorage) {
  let saved;
  try { saved = JSON.parse(storage.getItem(CHART_SETTINGS_KEY) || "{}"); }
  catch { saved = {}; }
  return normalizeChartSettings(saved);
}

const numericSettings = {
  zoom: [60, 150, 10], priceDecimals: [0, 8], axisFontSize: [8, 24], crosshairWidth: [1, 4],
  rightPadding: [0, 60], newsMinutes: [0, 1440], logInterval: [1, 1440], logRetentionDays: [1, 365],
};
const enumSettings = {
  timeFormat: formats.map(([id]) => id), labelTimeFormat: formats.map(([id]) => id),
  crosshairMode: ["free", "magnet"], crosshairStyle: ["solid", "dash", "dot"],
  logLevel: ["trace", "debug", "info", "warn", "error", "fatal"], logIntervalUnit: ["seconds", "minutes"],
};

function validSetting(key, value) {
  const bounds = numericSettings[key];
  if (bounds) return Number.isSafeInteger(value) && value >= bounds[0] && value <= bounds[1] && value % (bounds[2] || 1) === 0;
  if (Object.hasOwn(enumSettings, key)) return enumSettings[key].includes(value);
  const fallback = chartSettingsDefaults[key];
  return typeof fallback === "boolean" ? typeof value === "boolean"
    : typeof fallback === "string" && typeof value === "string" && /^#[a-f0-9]{6}$/i.test(value);
}

export function normalizeChartSettings(saved) {
  return Object.fromEntries(Object.entries(chartSettingsDefaults).map(([key, fallback]) =>
    [key, validSetting(key, saved?.[key]) ? saved[key] : fallback]));
}

export function validChartSettings(value) {
  return value && typeof value === "object" && !Array.isArray(value) &&
    Object.entries(value).every(([key, setting]) => Object.hasOwn(chartSettingsDefaults, key) && validSetting(key, setting));
}
