const HEARTBEAT_MS = 3_000;
const RETRY_MS = 450;
const OUTAGE_KEY = "qg:launcher-outage:v1";

export function mountLauncherHealth({ shell, logger, onRestored, onHealthy, publishWarnings, createId }) {
  shell.insertAdjacentHTML("beforeend", `<section class="launcher-disconnected" role="alert" hidden>
    <strong>Launcher disconnected</strong><p>Start the TradingBot launcher to reconnect this chart.</p>
  </section>`);
  const warning = shell.querySelector(".launcher-disconnected");
  let online = null;
  let pending;
  let version;

  async function probe() {
    const response = await fetch("/api/runtime", { cache: "no-store", signal: AbortSignal.timeout(2_500) });
    if (!response.ok) throw new Error(`The local runtime returned HTTP ${response.status}.`);
    const result = await response.json();
    if (typeof result.ready !== "boolean") throw new Error("The local runtime returned an invalid health response.");
    return result;
  }

  function outage(error, launcherStopped) {
    const isNew = online !== false;
    online = false;
    shell.dataset.launcher = "offline";
    warning.hidden = false;
    if (isNew) {
      let id = createId();
      let recordedAt = Date.now();
      try {
        const shared = JSON.parse(localStorage.getItem(OUTAGE_KEY));
        if (typeof shared?.id === "string" && Number.isSafeInteger(shared.recordedAt)) ({ id, recordedAt } = shared);
        else localStorage.setItem(OUTAGE_KEY, JSON.stringify({ id, recordedAt }));
      } catch { /* The browser still has the in-memory diagnostic queue. */ }
      const message = launcherStopped ? "The TradingBot launcher process has stopped."
        : `Chart could not reach its local service at ${location.origin} after two checks.`;
      logger.error("LAUNCHER_DISCONNECTED", new Error(message, { cause: error }), { id, recordedAt, route: "/api/runtime",
        action: "Start the TradingBot launcher or wait for its restart. This chart reconnects automatically." });
    }
    return false;
  }

  async function runCheck() {
    let result;
    try { result = await probe(); }
    catch {
      if (online === false) return false;
      await new Promise(resolve => setTimeout(resolve, RETRY_MS));
      try { result = await probe(); }
      catch (error) { return outage(error, false); }
    }
    if (!result.ready || result.launcherAlive === false) return outage(undefined, true);
    const restored = online === false;
    if (online !== true) {
      try { localStorage.removeItem(OUTAGE_KEY); } catch { /* Local storage may be disabled. */ }
    }
    online = true;
    delete shell.dataset.launcher;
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

  for (const event of ["online", "offline", "focus"]) window.addEventListener(event, check);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) void check(); });
  setInterval(check, HEARTBEAT_MS);
  void check();
  return { check, isDisconnected: () => online === false };
}
