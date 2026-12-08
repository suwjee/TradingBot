// Hidden Chart tabs share a single HTTP connection so their clock cannot fill
// the browser's connection pool and block candles, progress, or health probes.
const clients = new Map();
let stream;
let nextWake;

function syncClock() {
  let earliest = Infinity;
  for (const wakeAt of clients.values()) {
    if (wakeAt === null) {
      earliest = null;
      break;
    }
    earliest = Math.min(earliest, wakeAt);
  }
  if (earliest === nextWake) return;
  nextWake = earliest;
  stream?.close();
  if (earliest === Infinity) {
    stream = undefined;
    return;
  }
  const source = new EventSource(earliest === null ? "/api/candle-files/clock"
    : `/api/candle-files/clock?wakeAt=${earliest}`);
  stream = source;
  function notify(active) {
    if (stream !== source) return;
    for (const port of clients.keys()) port.postMessage(active);
  }
  source.onopen = source.onmessage = () => notify(true);
  source.onerror = () => notify(false);
}

self.onconnect = ({ ports: [port] }) => {
  port.onmessage = ({ data }) => {
    if (data === false) {
      clients.delete(port);
      port.close();
    } else {
      clients.set(port, data);
    }
    syncClock();
    if (data !== false && stream?.readyState === EventSource.OPEN) port.postMessage(true);
  };
};
