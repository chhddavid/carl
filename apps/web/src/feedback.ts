// Adapted from the shared feedback module's Pages proxy. Do not forward app credentials,
// Cloudflare edge secrets or OAuth cookies to the collector.
const methodsByPath: Readonly<Record<string, readonly string[]>> = {
  "/w.js": ["GET", "HEAD"],
  "/api/config": ["GET", "HEAD"],
  "/api/e": ["POST"],
  "/api/f": ["POST"],
};

export async function proxyFeedback(
  request: Request,
  origin: string | undefined,
  ip: string | null,
) {
  const url = new URL(request.url);
  const path = url.pathname.slice("/_fb".length);
  const cover = /^\/covers\/[\w-]+\.(svg|png|jpg)$/.test(path);
  const methods = cover ? ["GET", "HEAD"] : methodsByPath[path];
  if (!origin || !Array.isArray(methods)) return new Response("Not found", { status: 404 });
  if (!methods.includes(request.method)) return new Response(null, { status: 405 });

  const headers = new Headers();
  for (const name of ["accept", "content-type", "if-modified-since", "if-none-match", "origin"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const referrer = request.headers.get("referer");
  if (referrer) {
    const source = URL.parse(referrer);
    if (source?.origin === url.origin) headers.set("referer", source.origin + source.pathname);
  }
  if (ip) headers.set("x-fb-ip", ip);
  const quiet = () =>
    path === "/w.js"
      ? new Response("", {
          headers: { "content-type": "text/javascript", "cache-control": "no-store" },
        })
      : path === "/api/f"
        ? Response.json({ error: "unavailable" }, { status: 503 })
        : new Response(null, { status: 204 });
  let upstream: Response;
  try {
    upstream = await fetch(new URL(path + url.search, origin), {
      method: request.method,
      headers,
      body: request.method === "POST" ? request.body : null,
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return quiet();
  }
  if (
    upstream.status >= 500 ||
    (upstream.status >= 300 && upstream.status < 400 && upstream.status !== 304)
  ) {
    return quiet();
  }
  if ((path === "/w.js" || path === "/api/config") && !upstream.ok && upstream.status !== 304) {
    return quiet();
  }
  const response = new Response(upstream.body, upstream);
  for (const name of ["access-control-allow-origin", "set-cookie", "location"]) {
    response.headers.delete(name);
  }
  return response;
}
