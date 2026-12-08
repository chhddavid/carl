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

export function requestCountry(request: Request): string | null {
  const cf = cfCountry.safeParse(request);
  for (const value of [cf.data?.cf.country, request.headers.get("cf-ipcountry")]) {
    const code = normalizeCountryCode(value);
    if (code && code !== "XX" && code !== "T1") return code;
  }
  return null;
}
