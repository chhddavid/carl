import { analyticsClients, analyticsEvents } from "@carl/db";
import type { createDb } from "@carl/db";
import type { OrgId } from "@carl/core";
import { eq } from "drizzle-orm";
import { billingLogger } from "./log.js";

/**
 * Hosted Google Analytics 4. Off unless the Worker has `GA4_MEASUREMENT_ID` (hosted config, never
 * a default), so self-hosted and local copies load no Google script and send nothing.
 *
 * Conversions come only from the server, after the thing they count really happened: a first
 * Slack sign-in, a persisted workspace link, a webhook-confirmed Stripe payment. Clicks and
 * success URLs are never counted. They go through the Measurement Protocol, which also needs
 * `GA4_API_SECRET`; without it the events are skipped and the page tag still works.
 */
export interface AnalyticsEnv {
  readonly GA4_MEASUREMENT_ID?: string;
  readonly GA4_API_SECRET?: string;
}

const measurementPattern = /^G-[A-Z0-9]{4,20}$/;
const collectUrl = "https://www.google-analytics.com/mp/collect";

/** The GA4 measurement ID to tag pages with, when hosted config sets a valid one. */
export function measurementId(env: AnalyticsEnv): string | undefined {
  const id = env.GA4_MEASUREMENT_ID?.trim();
  return id && measurementPattern.test(id) ? id : undefined;
}

/** CSP sources gtag.js needs. Empty when analytics is off. */
export function analyticsSources(env: AnalyticsEnv) {
  const on = measurementId(env) !== undefined;
  return {
    script: on ? ["https://www.googletagmanager.com"] : [],
    connect: on
      ? [
          "https://www.googletagmanager.com",
          "https://*.google-analytics.com",
          "https://*.analytics.google.com",
        ]
      : [],
    img: on ? ["https://www.googletagmanager.com", "https://*.google-analytics.com"] : [],
  };
}

function cookie(headers: Headers | undefined, name: string): string | undefined {
  for (const part of headers?.get("cookie")?.split(";") ?? []) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return value.join("=");
  }
  return undefined;
}

/** The browser's GA client ID from the `_ga` cookie (`GA1.1.<random>.<time>`). */
export function gaClientId(headers: Headers | undefined): string | undefined {
  const match = /^GA\d\.\d+\.(\d+\.\d+)$/.exec(cookie(headers, "_ga") ?? "");
  return match?.[1];
}

/** The current GA session from the `_ga_<stream>` cookie, in either of its two formats. */
function gaSessionId(headers: Headers | undefined, id: string): string | undefined {
  const value = cookie(headers, `_ga_${id.slice(2)}`);
  if (!value) return undefined;
  const legacy = /^GS1\.\d+\.(\d+)\./.exec(value);
  if (legacy) return legacy[1];
  return /^GS2\.\d+\.s(\d+)/.exec(value)?.[1];
}

/** A stable stand-in when no browser was involved, such as an off-session auto top-up. */
async function serverClientId(seed: string): Promise<string> {
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`carl:${seed}`)),
  );
  const view = new DataView(digest.buffer);
  return `${String(view.getUint32(0))}.${String(view.getUint32(4))}`;
}

type Params = Readonly<Record<string, string | number | readonly Record<string, unknown>[]>>;

interface Conversion {
  /** Sent at most once per key, ever. */
  readonly key: string;
  readonly name: "sign_up" | "add_to_slack" | "purchase";
  readonly params?: Params;
  /** The request that caused it, for the visitor's GA client and session. */
  readonly headers?: Headers | undefined;
  /** The organization, for a client ID saved at Checkout or a stand-in. */
  readonly orgId?: OrgId | undefined;
}

export function serverAnalytics(
  env: AnalyticsEnv,
  db: ReturnType<typeof createDb>,
  now: () => number = Date.now,
) {
  const id = measurementId(env);
  const secret = env.GA4_API_SECRET?.trim();
  const enabled = id !== undefined && Boolean(secret);

  async function clientFor(conversion: Conversion): Promise<string> {
    const fromBrowser = gaClientId(conversion.headers);
    if (fromBrowser) return fromBrowser;
    if (conversion.orgId) {
      const saved = await db
        .select({ clientId: analyticsClients.clientId })
        .from(analyticsClients)
        .where(eq(analyticsClients.orgId, conversion.orgId))
        .get();
      if (saved) return saved.clientId;
    }
    return serverClientId(conversion.orgId ?? conversion.key);
  }

  async function send(conversion: Conversion): Promise<void> {
    if (!enabled) return;
    const claimed = await db
      .insert(analyticsEvents)
      .values({ key: conversion.key, createdAt: now() })
      .onConflictDoNothing()
      .returning({ key: analyticsEvents.key })
      .all();
    if (claimed.length === 0) return;
    try {
      const session = gaSessionId(conversion.headers, id);
      const url = new URL(collectUrl);
      url.searchParams.set("measurement_id", id);
      url.searchParams.set("api_secret", secret ?? "");
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_id: await clientFor(conversion),
          timestamp_micros: now() * 1000,
          events: [
            {
              name: conversion.name,
              params: {
                ...conversion.params,
                ...(session ? { session_id: session, engagement_time_msec: 1 } : {}),
              },
            },
          ],
        }),
        signal: AbortSignal.timeout(3000),
      });
      if (!response.ok) throw new Error(`GA4 responded ${String(response.status)}`);
    } catch {
      // Let a later delivery of the same conversion try again.
      await db.delete(analyticsEvents).where(eq(analyticsEvents.key, conversion.key)).run();
      billingLogger.error("analytics_send_failed", { event: conversion.name });
    }
  }

  return {
    enabled,
    /** Never throws: analytics must not break sign-in, installs or billing. */
    async track(conversion: Conversion): Promise<void> {
      try {
        await send(conversion);
      } catch {
        billingLogger.error("analytics_send_failed", { event: conversion.name });
      }
    },
    /** Remembers the browser starting a Checkout, for the purchase the webhook confirms later. */
    async rememberClient(orgId: OrgId, headers: Headers): Promise<void> {
      const clientId = gaClientId(headers);
      if (id === undefined || !clientId) return;
      try {
        await db
          .insert(analyticsClients)
          .values({ orgId, clientId, updatedAt: now() })
          .onConflictDoUpdate({
            target: analyticsClients.orgId,
            set: { clientId, updatedAt: now() },
          })
          .run();
      } catch {
        billingLogger.error("analytics_client_failed", {});
      }
    },
  };
}

/** A GA4 `purchase`: dollars from cents, in USD, one item. */
export function purchaseParams(
  transactionId: string,
  cents: number,
  item: { readonly id: string; readonly name: string },
): Params {
  const value = Math.round(cents) / 100;
  return {
    transaction_id: transactionId,
    value,
    currency: "USD",
    items: [{ item_id: item.id, item_name: item.name, price: value, quantity: 1 }],
  };
}
