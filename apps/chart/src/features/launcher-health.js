const HEARTBEAT_MS = 3_000;
const RETRY_MS = 450;
const OUTAGE_NOTICE_MS = 5 * 60_000;

export function mountLauncherHealth({ shell, reportOutage, onRestored, onHealthy, publishWarnings }) {
  shell.insertAdjacentHTML("beforeend", `<section class="launcher-disconnected" role="alert" hidden>
    <strong>Launcher disconnected</strong><p>Showing the last loaded data. Reconnecting automatically.</p>
  </section>`);
  const warning = shell.querySelector(".launcher-disconnected");
  let outageSince = null;
  let pending;
  let version;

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
    if (warning.hidden && elapsedMs > OUTAGE_NOTICE_MS) {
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
    if (result.launcherAlive === false) return outage(started, "The TradingBot launcher process has been stopped for more than five minutes.");
    if (!result.ready) return outage(started, "The local Chart API has been unready for more than five minutes.");
    const restored = outageSince !== null;
    outageSince = null;
    warning.hidden = true;
    if (result.warnings) publishWarnings?.(result.warnings);
    if (restored) onRestored?.();
    onHealthy?.(restored || result.journalVersion !== version);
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
