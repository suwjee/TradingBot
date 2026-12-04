export const rawApplyPaused = Object.freeze({
  code: "RAW_APPLY_PAUSED",
  error: "Candle updates are paused while Apply is calculating this RAW.",
});

export function createRawUpdateGate() {
  const pauses = new Map();
  const updates = new Map();

  function pause(chartId) {
    pauses.set(chartId, (pauses.get(chartId) ?? 0) + 1);
    const active = updates.get(chartId);
    if (active && !active.done) {
      active.done = new Promise(resolve => { active.finish = resolve; });
      active.controller.abort(rawApplyPaused);
    }
    return {
      drained: active?.done,
      release() {
        const remaining = pauses.get(chartId) - 1;
        if (remaining > 0) pauses.set(chartId, remaining);
        else pauses.delete(chartId);
      },
    };
  }

  function startUpdate(chartId, controller) {
    const active = { controller };
    updates.set(chartId, active);
    return () => {
      updates.delete(chartId);
      active.finish?.();
    };
  }

  return {
    pause,
    startUpdate,
    isPaused: chartId => pauses.has(chartId),
    hasPauses: () => pauses.size > 0,
    isUpdating: chartId => updates.has(chartId),
    hasUpdates: () => updates.size > 0,
    abortUpdates() {
      for (const { controller } of updates.values()) controller.abort();
    },
  };
}
