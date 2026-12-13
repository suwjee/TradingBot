const apiRoutes = new WeakMap();

export function sendApiJson(response, status, body, headers = {}) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...headers,
  });
  response.end(JSON.stringify(body));
}

export function sendApiMethodNotAllowed(response, allow) {
  return sendApiJson(response, 405, { code: "API_METHOD_NOT_ALLOWED", error: `Use ${allow} for this API route.` }, { Allow: allow });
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

export function useApiRoute(middleware, path, methods, handler, { mount = path, stream = false } = {}) {
  if (!apiRoutes.has(middleware)) apiRoutes.set(middleware, new Map());
  const routes = apiRoutes.get(middleware);
  if (routes.has(path)) throw new Error(`Duplicate local API route: ${path}`);
  routes.set(path, { path, methods: [...methods], ...(stream && { stream: "text/event-stream" }) });
  if (mount === path) {
    const allow = methods.join(", ");
    useExactApi(middleware, path, (request, response, next) => methods.includes(request.method)
      ? handler(request, response, next) : sendApiMethodNotAllowed(response, allow));
    return;
  }
  // The concrete resource determines the allowed methods under this mount.
  middleware.use(mount, (request, response, next) => {
    const requestPath = request.originalUrl?.split("?", 1)[0];
    if (requestPath && requestPath !== mount && !requestPath.startsWith(`${mount}/`)) return next();
    return handler(request, response, next)?.catch?.(next);
  });
}

export function localApiIndex() {
  return {
    name: "local-api-index",
    configureServer(server) {
      useApiRoute(server.middlewares, "/api", ["GET"], (_request, response) => {
        const routes = Array.from(apiRoutes.get(server.middlewares).values())
          .sort((left, right) => left.path.localeCompare(right.path));
        return sendApiJson(response, 200, { routes });
      });
      server.middlewares.use("/api", (_request, response) =>
        sendApiJson(response, 404, { code: "API_ROUTE_NOT_FOUND", error: "API route not found." }));
    },
  };
}
