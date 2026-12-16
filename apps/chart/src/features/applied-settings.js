// Settings are reset independently of user content such as drawings, alerts and templates.
const general = new Set([
  "chart-settings", "chart-timeframe", "timeframe-pins", "panel-widths", "drawing-order", "drawing-style",
  "drawing-toolbar-position", "drawing-text-size", "indicator-default", "indicator-enabled",
  "forex-news-filters", "realtime-default",
]);
const perChart = /^(?:indicator|realtime|viewport):/;

export function isAppliedWorkspacePreference(key) {
  return general.has(key) || perChart.test(key);
}

export const appliedSettingsResetEventKey = "qg:applied-settings-reset";
const legacyKeys = new Set([
  "market-canvas:chart-settings:v1", "market-canvas:reaction-indicator", "qg:last-chart-timeframe:v1",
  "qg:pinned-timeframes:v1", "qg:drawing-tool-order:v1", "qg:workspace-refresh:v1",
  "qg:object-tree-width:v2", "qg:indicator-panel-width:v2",
]);

export function clearAppliedBrowserSettings(...stores) {
  for (const storage of stores) {
    try {
      const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index));
      for (const key of keys) {
        if (legacyKeys.has(key) || /^chart-visible-bars:|^market-canvas:.+:indicator-(?:runtime|overrides):v1$/.test(key))
          storage.removeItem(key);
      }
    } catch { /* The project reset still applies when browser storage is disabled. */ }
  }
}
