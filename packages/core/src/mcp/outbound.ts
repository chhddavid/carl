import { ValidationError } from "../errors.js";

interface OutboundOptions {
  readonly allowPrivate: boolean;
}

function nonPublicV4(host: string) {
  const [first = 0, second = 0, third = 0] = host.split(".").map(Number);
  return (
    first === 0 ||
    first === 10 ||
    first === 127 ||
    first >= 224 ||
    (first === 100 && second >= 64 && second <= 127) ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && (second === 168 || (second === 0 && (third === 0 || third === 2)))) ||
    (first === 198 && (second === 18 || second === 19 || (second === 51 && third === 100))) ||
    (first === 203 && second === 0 && third === 113)
  );
}

function nonPublicHost(host: string) {
  if (host.startsWith("[")) {
    // URL canonicalizes IPv6, including dotted and hexadecimal mapped IPv4.
    const mapped = /^\[::ffff:([\da-f]+):([\da-f]+)\]$/.exec(host);
    if (mapped?.[1] && mapped[2]) {
      const upper = parseInt(mapped[1], 16);
      const lower = parseInt(mapped[2], 16);
      return nonPublicV4([upper >> 8, upper & 255, lower >> 8, lower & 255].join("."));
    }
    // Only global unicast. Exclude special-purpose, documentation and 6to4 prefixes.
    const first = parseInt(host.slice(1).split(":")[0] ?? "", 16);
    return (
      first < 0x2000 ||
      first >= 0x4000 ||
      Number.isNaN(first) ||
      /^\[(?:2001:(?:|[0-9a-f]{1,2}|1[0-9a-f]{2}|db8):|2002:|3fff:)/.test(host)
    );
  }
  if (/^(?:\d+\.){3}\d+$/.test(host)) return nonPublicV4(host);
  return !host.includes(".") || /\.(?:localhost|local|internal)$/.test(host);
}

export function checkOutboundUrl(input: string | URL, { allowPrivate }: OutboundOptions): URL {
  const url = URL.parse(String(input));
  if (
    !url ||
    url.username ||
    url.password ||
    (url.protocol !== "https:" && !(allowPrivate && url.protocol === "http:")) ||
    (!allowPrivate && nonPublicHost(url.hostname.replace(/\.+$/, "")))
  ) {
    throw new ValidationError("Use a public HTTPS MCP server URL without credentials.");
  }
  return url;
}

const redirects = new Set([301, 302, 303, 307, 308]);

export function guardedMcpFetch(
  options: OutboundOptions,
  fetcher: typeof fetch = fetch,
): typeof fetch {
  return async (input, init) => {
    let request = new Request(input, init);
    for (let hop = 0; ; hop++) {
      const url = checkOutboundUrl(request.url, options);
      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]);
      const response = await fetcher(new Request(request.clone(), { redirect: "manual", signal }));
      const location = response.headers.get("location");
      if (!redirects.has(response.status) || !location) return response;

      await response.body?.cancel();
      if (hop >= 5) throw new ValidationError("MCP server sent too many redirects.");
      const next = checkOutboundUrl(new URL(location, url), options);
      const useGet =
        (response.status === 303 && request.method !== "HEAD") ||
        ((response.status === 301 || response.status === 302) && request.method === "POST");
      if (next.origin !== url.origin) {
        // OAuth POST bodies and MCP headers can carry secrets.
        if (
          next.protocol !== url.protocol ||
          (!useGet && !["GET", "HEAD"].includes(request.method))
        ) {
          throw new ValidationError("MCP server redirected a protected request to another origin.");
        }
        const headers = new Headers();
        const accept = request.headers.get("accept");
        if (accept) headers.set("accept", accept);
        request = new Request(next, { method: useGet ? "GET" : request.method, headers, signal });
      } else if (useGet) {
        request.headers.delete("content-type");
        request.headers.delete("content-length");
        request = new Request(next, { headers: request.headers, signal });
      } else {
        request = new Request(next, request);
      }
    }
  };
}
