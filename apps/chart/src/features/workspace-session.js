const WORKSPACES = new Set(["chart", "faraz", "alert", "cooking"]);
const INDEPENDENT_WORKSPACES = new Set(["faraz", "alert"]);
const LEGACY_ALGORITHM_HASH = /^#algorithm-[a-z0-9_-]+$/i;
const WORKSPACE_PANELS = new Set(["news", "errors", "cache", "cache-current", "cache-app"]);

export function workspacePanel(currentUrl) {
  const panel = new URL(String(currentUrl || "/"), "http://localhost").searchParams.get("panel");
  return WORKSPACE_PANELS.has(panel) ? panel : null;
}

export function workspacePanelUrl(currentUrl, panel) {
  const url = new URL(String(currentUrl || "/"), "http://localhost");
  if (WORKSPACE_PANELS.has(panel)) url.searchParams.set("panel", panel);
  else url.searchParams.delete("panel");
  return `${url.pathname}${url.search}${url.hash}`;
}

export function workspaceFromUrl(currentUrl) {
  const url = new URL(String(currentUrl || "/"), "http://localhost");
  const workspace = url.pathname.replace(/^\/|\/$/g, "");
  if (workspace === "advanced-alert" || workspace === "advance-alert") return "alert";
  if (WORKSPACES.has(workspace)) return workspace;
  return workspace === "algorithm" || LEGACY_ALGORITHM_HASH.test(url.hash) ? "chart" : null;
}

export function workspaceTabUrl(currentUrl, workspace) {
  const url = new URL(String(currentUrl || "/"), "http://localhost");
  if (WORKSPACES.has(workspace)) {
    url.pathname = workspace === "alert" ? "/advanced-alert" : `/${workspace}`;
    if (INDEPENDENT_WORKSPACES.has(workspace)) {
      url.searchParams.delete("chartId");
      url.searchParams.delete("tf");
    }
    if (LEGACY_ALGORITHM_HASH.test(url.hash)) url.hash = "";
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

export function resolveChartTabState(search, { inventory = [], timeframes = [] } = {}) {
  const params = new URLSearchParams(String(search || "").replace(/^[^?]*\?/, ""));
  const requestedChartId = params.get("chartId") || "";
  const item = inventory.find((candidate) => String(candidate?.chartId || "") === requestedChartId);
  const requestedTimeframe = Number(params.get("tf"));
  return {
    chartId: item?.chartId || null,
    fileId: item?.id || null,
    timeframe: timeframes.includes(requestedTimeframe) ? requestedTimeframe : null,
  };
}

export function chartTabUrl(currentUrl, { chartId = null, timeframe = null } = {}) {
  const url = new URL(String(currentUrl || "/"), "http://localhost");
  if (INDEPENDENT_WORKSPACES.has(workspaceFromUrl(currentUrl))) return workspaceTabUrl(currentUrl, workspaceFromUrl(currentUrl));
  if (chartId) url.searchParams.set("chartId", String(chartId));
  else url.searchParams.delete("chartId");
  if (Number.isSafeInteger(Number(timeframe)) && Number(timeframe) > 0) {
    url.searchParams.set("tf", String(Number(timeframe)));
  } else {
    url.searchParams.delete("tf");
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

export function resolveWorkspaceRefreshState(saved, { fileIds = [], timeframes = [] } = {}) {
  const value = saved && typeof saved === "object" ? saved : {};
  const workspace = WORKSPACES.has(value.workspace) ? value.workspace : "chart";
  const fileId = fileIds.includes(value.fileId) ? value.fileId : null;
  const timeframe = timeframes.includes(Number(value.timeframe)) ? Number(value.timeframe) : null;
  return { workspace, fileId, timeframe };
}
