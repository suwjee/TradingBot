// Hidden tabs can receive network events even when the browser throttles timers.
export function createRealtimeClock() {
  const listeners = new Set();
  let timer;

  function schedule() {
    if (timer || !listeners.size) return;
    timer = setTimeout(() => {
      timer = undefined;
      for (const response of listeners) {
        if (!response.destroyed && !response.writableNeedDrain) response.write("data: wake\n\n");
      }
      schedule();
    }, 1_000 - Date.now() % 1_000);
    timer.unref();
  }

  return (req, res) => {
    if (req.method !== "GET") {
      res.writeHead(405, { Allow: "GET" }).end();
      return;
    }
    listeners.add(res);
    res.once("close", () => {
      listeners.delete(res);
      if (!listeners.size) {
        clearTimeout(timer);
        timer = undefined;
      }
    });
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.write("retry: 2000\ndata: wake\n\n");
    schedule();
  };
}
