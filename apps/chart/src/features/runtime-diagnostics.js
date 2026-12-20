import { errorDetails, scrubDiagnostic } from "./diagnostic-details.js";

const quietApi = new Set(["/api/error-journal", "/api/runtime", "/api/forex-calendar"]);
const synchronizationCodes = new Set(["RAW_SNAPSHOT_SUPERSEDED", "RAW_APPLY_PAUSED", "NO_SAVED_CALCULATION"]);

export function isLocalTransportFailure(error) {
  return error instanceof TypeError || error?.name === "TimeoutError";
}

export function installRuntimeDiagnostics(record, {
  target = window, console: output = console, handlesRoute = () => false, isRuntimeAvailable,
} = {}) {
  const native = { error: output.error.bind(output), warn: output.warn.bind(output) };
  const fetcher = target.fetch.bind(target);
  const recent = new Map();
  const emittedRequests = new Set();
  const printedEntries = new Set();

  function print(entry) {
    native[entry.level === "WARN" ? "warn" : "error"](
      `[${entry.scope}] [${entry.level}] ${entry.event}${entry.error ? ` · ${entry.error}` : ""}`, entry,
    );
  }

  function emit(scope, level, event, details, store = true) {
    const entry = scrubDiagnostic({ ...details, scope, level, event, time: new Date().toISOString() });
    print(entry);
    if (store && level === "ERROR") record(entry);
  }

  for (const method of ["info", "debug", "log"]) output[method] = () => {};
  for (const [method, level] of [["warn", "WARN"], ["error", "ERROR"]]) {
    output[method] = (...args) => {
      const error = args.find(arg => arg instanceof Error);
      const message = error?.message || (typeof args[0] === "string" ? args[0] : "A browser component reported a diagnostic.");
      // Vite's optional hot-update connection is independent of the Chart HTTP API.
      if (message.startsWith("[vite] failed to connect to websocket.")) {
        emit("VITE", "WARN", "UI_UPDATE_CHANNEL_UNAVAILABLE", { error: message });
        return;
      }
      emit("BROWSER", level, "CONSOLE_DIAGNOSTIC", {
        error: message,
        stack: error?.stack || new Error().stack,
        details: args.map(arg => arg instanceof Error ? errorDetails(arg) : arg),
      });
    };
  }

  target.addEventListener("error", event => {
    if (event.target === target) event.preventDefault?.();
    emit("BROWSER", "ERROR", "UNCAUGHT_ERROR", {
      ...errorDetails(event.error || event.message || "Resource failed to load"),
      source: event.filename || event.target?.currentSrc || event.target?.src || event.target?.href,
      line: event.lineno, column: event.colno,
    });
  }, true);
  target.addEventListener("unhandledrejection", event => {
    event.preventDefault?.();
    emit("BROWSER", "ERROR", "UNHANDLED_PROMISE_REJECTION", errorDetails(event.reason));
  });

  function repeated(key, windowMs) {
    const now = Date.now();
    const before = recent.get(key) || 0;
    if (now - before < windowMs) return true;
    if (recent.size > 200) recent.clear();
    recent.set(key, now);
    return false;
  }

  target.fetch = async (input, options) => {
    const url = new URL(input?.url ?? input, target.location.href);
    const route = url.pathname;
    if (url.origin !== target.location.origin || !/^\/api(?:\/|$)/.test(route) || quietApi.has(route) || handlesRoute(route)) {
      return fetcher(input, options);
    }
    const method = options?.method || input?.method || "GET";
    try {
      const response = await fetcher(input, options);
      if (response.status < 400) return response;
      const requestId = response.headers.get("X-TradingBot-Request");
      void (async () => {
        const body = response.headers.get("Content-Type")?.includes("json")
          ? await response.clone().json().catch(() => null) : null;
        if (synchronizationCodes.has(body?.code) || repeated(`${method} ${route} ${response.status} ${body?.code || body?.error || ""}`, 15_000)) return;
        if (requestId) {
          if (emittedRequests.size > 500) emittedRequests.clear();
          emittedRequests.add(requestId);
        }
        const level = response.status >= 500 ? "ERROR" : "WARN";
        const time = new Date().toISOString();
        const action = level === "ERROR" ? "Check Error log for the server cause." : "Check the operation, route and required inputs.";
        print(scrubDiagnostic({ scope: "API", level, event: "API_REQUEST_FAILED", time,
          method, route, requestId, status: response.status, code: body?.code,
          error: body?.error || `HTTP ${response.status} ${response.statusText}`, action }));
        if (level === "ERROR" && !requestId) {
          record({ scope: "API", level, event: "API_REQUEST_FAILED", time,
            status: response.status, error: `Local API request failed with HTTP ${response.status}.`, action });
        }
      })();
      return response;
    } catch (error) {
      const passiveFaraz = route === "/api/faraz/auth/status" && url.searchParams.get("passive") === "1";
      // These callers own their transport retries and final user-facing state.
      const handlesTransport = options?.reportTransportFailure === false
        || passiveFaraz || route === "/api/candle-files/realtime"
        || (route === "/api/workspace-preferences" && ["GET", "PATCH"].includes(method));
      if (!handlesTransport && error?.name !== "AbortError") {
        void (async () => {
          if (isLocalTransportFailure(error) && isRuntimeAvailable && !(await isRuntimeAvailable())) return;
          if (repeated(`${method} ${route} transport`, 60_000)) return;
          const time = new Date().toISOString();
          const action = "Retry the operation and check whether the local API is responding.";
          print(scrubDiagnostic({ scope: "API", level: "ERROR", event: "API_CONNECTION_FAILED", time,
            method, route, ...errorDetails(error), action }));
          record({ scope: "API", level: "ERROR", event: "API_CONNECTION_FAILED", time,
            error: "Could not connect to the local API.", action });
        })();
      }
      throw error;
    }
  };

  return {
    emit,
    print,
    publishNewServerDiagnostics(entries) {
      for (const entry of entries) {
        if (entry.scope !== "SERVER" || printedEntries.has(entry.id)) continue;
        printedEntries.add(entry.id);
        if (entry.event !== "API_REQUEST_FAILED" || !emittedRequests.has(entry.requestId)) print(entry);
      }
    },
  };
}
