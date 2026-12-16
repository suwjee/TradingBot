import "../styles/launcher-health.css";

const HEARTBEAT_MS = 3_000;
const RETRY_MS = 450;
const OUTAGE_NOTICE_MS = 5 * 60_000;

export function mountLauncherHealth({ shell, reportOutage, onRestored, onHealthy, publishWarnings } = {}) {
  shell?.insertAdjacentHTML("beforeend", `<section class="launcher-disconnected" role="alert" hidden>
    <strong>Launcher disconnected</strong><p>Showing the last loaded data. Reconnecting automatically.</p>
  </section>`);
  const warning = shell?.querySelector(".launcher-disconnected");
  document.body.insertAdjacentHTML("beforeend", `<section class="launcher-release-notice" aria-label="Software update" hidden>
    <span class="launcher-release-icon" aria-hidden="true">↑</span>
    <div role="status"><strong>Update is available</strong><p>Current <b data-installed-version></b><span aria-hidden="true"> → </span>New <b data-available-version></b></p></div>
    <button type="button" aria-label="Dismiss update notice">×</button>
  </section>`);
  const releaseNotice = document.querySelector(".launcher-release-notice");
  let releaseRevision, dismissedRevision;
  releaseNotice.querySelector("button").onclick = () => {
    dismissedRevision = releaseRevision;
    releaseNotice.hidden = true;
  };
  function showUpdate(update) {
    if (!update?.revision) {
      releaseNotice.hidden = true;
      return;
    }
    if (update.revision !== releaseRevision) {
      releaseRevision = update.revision;
      releaseNotice.querySelector("[data-installed-version]").textContent = update.currentVersion;
      releaseNotice.querySelector("[data-available-version]").textContent = update.latestVersion;
    }
    releaseNotice.hidden = dismissedRevision === releaseRevision;
  }
  let outageSince = null;
  let pending;
  let version;
  let runtimeInstance;

  async function probe() {
    const response = await fetch("/api/runtime", { cache: "no-store", signal: AbortSignal.timeout(5_000) });
    if (!response.ok) throw new Error(`The local runtime returned HTTP ${response.status}.`);
    const result = await response.json();
    if (typeof result.ready !== "boolean") throw new Error("The local runtime returned an invalid health response.");
    return result;
  }

  function outage(firstFailure, message, cause) {
    outageSince ??= firstFailure;
    const elapsedMs = performance.now() - outageSince;
    if (warning?.hidden && elapsedMs > OUTAGE_NOTICE_MS) {
      warning.hidden = false;
      reportOutage?.(new Error(message, { cause }), { elapsedMs, route: "/api/runtime",
        action: "Check that the launcher is running. This chart reconnects automatically." });
    }
    return false;
  }

  async function runCheck() {
    const started = performance.now();
    let result;
    try { result = await probe(); }
    catch (error) {
      if (outageSince === null) {
        await new Promise(resolve => setTimeout(resolve, RETRY_MS));
        try { result = await probe(); }
        catch (retryError) { error = retryError; }
      }
      if (!result) return outage(started, `Chart has been unable to reach its local service at ${location.origin} for more than five minutes.`, error);
    }
    if (!result.ready) return outage(started, "The local Chart API has been unready for more than five minutes.");
    const restored = outageSince !== null || (runtimeInstance && result.runtimeInstance !== runtimeInstance);
    outageSince = null;
    runtimeInstance = result.runtimeInstance;
    if (warning) warning.hidden = true;
    if (Object.hasOwn(result, "launcherUpdate")) showUpdate(result.launcherUpdate);
    if (result.warnings) publishWarnings?.(result.warnings);
    onHealthy?.(Boolean(restored || result.journalVersion !== version), result.launcherSession);
    if (restored) onRestored?.();
    version = result.journalVersion;
    return true;
  }

  function check() {
    if (!pending) pending = runCheck().finally(() => { pending = null; });
    return pending;
  }

  for (const event of ["online", "focus"]) window.addEventListener(event, check);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) void check(); });
  setInterval(check, HEARTBEAT_MS);
  void check();
  return { check, isDisconnected: () => outageSince !== null };
}
