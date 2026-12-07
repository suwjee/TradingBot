export const rawApplyPaused = Object.freeze({
  code: "RAW_APPLY_PAUSED",
  error: "Candle updates are paused while Apply is calculating this RAW.",
});

export function createRawUpdateGate() {
  const pauses = new Map();
  const updates = new Map();
  const verifications = new Map();

  function pause(chartId) {
    let pause = pauses.get(chartId);
    if (pause) {
      pause.count++;
    } else {
      const active = [updates.get(chartId), verifications.get(chartId)].filter(Boolean);
      const drained = active.length > 1 ? Promise.all(active.map(operation => operation.done)) : active[0]?.done;
      pause = { count: 1, drained };
      pauses.set(chartId, pause);
      for (const operation of active) operation.controller.abort(rawApplyPaused);
    }
    return {
      drained: pause.drained,
      release() {
        if (--pause.count === 0) pauses.delete(chartId);
      },
    };
  }

  function startUpdate(chartId, controller, verification = false) {
    const lane = verification ? verifications : updates;
    const active = { controller };
    active.done = new Promise(resolve => { active.finish = resolve; });
    lane.set(chartId, active);
    return () => {
      lane.delete(chartId);
      active.finish();
    };
  }

  return {
    pause,
    startUpdate,
    isPaused: chartId => pauses.has(chartId),
    hasPauses: () => pauses.size > 0,
    isUpdating: chartId => updates.has(chartId),
    isVerifying: chartId => verifications.has(chartId),
    currentUpdate: chartId => updates.get(chartId)?.done,
    hasUpdates: () => updates.size > 0 || verifications.size > 0,
    abortUpdates() {
      for (const { controller } of [...updates.values(), ...verifications.values()]) controller.abort();
    },
  };
}
