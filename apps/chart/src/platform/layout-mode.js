/** Desktop Site is communicated by mobile browsers through their desktop identity. */
export function browserRequestsDesktopSite(environment = globalThis) {
  const navigator = environment.navigator;
  if (!navigator) return false;
  const agent = navigator.userAgent || "";
  const coarse = environment.matchMedia?.("(pointer: coarse)").matches ?? false;
  const desktopIdentity = /Windows NT|Macintosh|X11|Linux x86_64|CrOS/i.test(agent);
  const mobileIdentity = /Android|iPhone|iPad|iPod|Mobile/i.test(agent);
  return desktopIdentity && !mobileIdentity && (coarse ||
    (navigator.maxTouchPoints > 0 && /X11|Macintosh|Linux x86_64/i.test(agent)));
}

export const desktopSiteRequested = typeof document !== "undefined" && browserRequestsDesktopSite();
if (typeof document !== "undefined") {
  document.documentElement.toggleAttribute("data-desktop-site", desktopSiteRequested);
}

/** Fit the existing desktop workstation to a browser's smaller virtual viewport. */
export function workstationScale(zoom, viewportWidth, desktopSite) {
  const preferredScale = Number(zoom) / 100;
  const fit = desktopSite && Number.isFinite(viewportWidth) && viewportWidth > 0
    ? Math.min(1, viewportWidth / 1440) : 1;
  return preferredScale * fit;
}
