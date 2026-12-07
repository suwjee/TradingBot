import { Agent, EnvHttpProxyAgent } from "undici";

let dispatcher;

function createProviderDispatcher() {
  const nodeOptions = [...(process.env.NODE_OPTIONS ?? "").split(/\s+/), ...process.execArgv];
  const proxyFlag = nodeOptions.findLast(option => option === "--use-env-proxy" || option === "--no-use-env-proxy");
  const useProxy = proxyFlag ? proxyFlag === "--use-env-proxy" : process.env.NODE_USE_ENV_PROXY === "1";
  const options = { allowH2: false };
  return useProxy ? new EnvHttpProxyAgent({ ...options, requestTls: options, proxyTls: options }) : new Agent(options);
}

export function fetchProvider(url, options) {
  // Closing an idle HTTP/2 session in Node's bundled Undici can emit an
  // unhandled ClientHttp2Stream error. Keep provider requests on HTTP/1.1.
  dispatcher ??= createProviderDispatcher();
  return globalThis.fetch(url, { ...options, dispatcher });
}
