export function sendApiJson(response, status, body, headers = {}) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...headers,
  });
  response.end(JSON.stringify(body));
}

export function useExactApi(middleware, path, handler) {
  middleware.use(path, (request, response, next) => {
    const originalPath = request.originalUrl?.split("?")[0];
    const requestPath = originalPath || request.url?.split("?")[0];
    const exact = requestPath === path || requestPath === `${path}/`;
    const stripped = !originalPath && (!requestPath || requestPath === "/");
    if (!exact && !stripped) return next();
    try { return handler(request, response, next)?.catch?.(next); }
    catch (error) { return next(error); }
  });
}

export function apiNotFound() {
  return {
    name: "local-api-not-found",
    configureServer(server) {
      server.middlewares.use("/api", (_request, response) =>
        sendApiJson(response, 404, { error: "API route not found." }));
    },
  };
}
