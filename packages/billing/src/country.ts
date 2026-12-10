import { z } from "zod";

// Hosted checkout is not offered in these countries. The check uses the visitor's IP
// country and the billing address country, never the card's issuing country.
export const BLOCKED_CHECKOUT_COUNTRIES: readonly string[] = ["AE"];

export function normalizeCountryCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = value.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) ? code : null;
}

export function isBlockedCheckoutCountry(value: unknown): boolean {
  const code = normalizeCountryCode(value);
  return code !== null && BLOCKED_CHECKOUT_COUNTRIES.includes(code);
}

// Cloudflare sets request.cf.country on every request and the CF-IPCountry header on
// proxied zones. "XX" and "T1" are Cloudflare's unknown and Tor values.
const cfCountry = z.object({ cf: z.object({ country: z.string() }) });

// The public edge Worker sits in front of this one, so Cloudflare reports its own egress here.
// The edge passes the visitor's country and IP in X-Visitor-Country and X-Visitor-IP together
// with the shared secret in X-Edge-Secret. They are believed only when the secret matches.
function sameSecret(given: string, expected: string): boolean {
  const encoder = new TextEncoder();
  const a = encoder.encode(given);
  const b = encoder.encode(expected);
  let difference = a.length ^ b.length;
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    difference |= (a[index] ?? 0) ^ (b[index] ?? 0);
  }
  return difference === 0;
}

export function isTrustedEdge(request: Request, edgeSecret: string | undefined): boolean {
  const given = request.headers.get("x-edge-secret");
  return Boolean(edgeSecret) && given !== null && sameSecret(given, edgeSecret ?? "");
}

/** A copy of the request whose cf-connecting-ip is the visitor's IP, when the edge vouches for it. */
export function withTrustedVisitorIp(request: Request, edgeSecret: string | undefined): Request {
  const ip = request.headers.get("x-visitor-ip");
  if (!ip || !isTrustedEdge(request, edgeSecret)) return request;
  const headers = new Headers(request.headers);
  headers.set("cf-connecting-ip", ip);
  return new Request(request, { headers });
}

/** The visitor's country, or null when unknown (missing, XX, or T1 for Tor). */
export function requestCountry(request: Request, edgeSecret?: string): string | null {
  if (isTrustedEdge(request, edgeSecret)) {
    const code = normalizeCountryCode(request.headers.get("x-visitor-country"));
    return code && code !== "XX" && code !== "T1" ? code : null;
  }
  // When Cloudflare reports a country for the request, only that value counts. An unknown or
  // Tor result must not fall back to the CF-IPCountry header a visitor can set themselves.
  const cf = cfCountry.safeParse(request);
  const source = cf.success ? cf.data.cf.country : request.headers.get("cf-ipcountry");
  const code = normalizeCountryCode(source);
  return code && code !== "XX" && code !== "T1" ? code : null;
}
