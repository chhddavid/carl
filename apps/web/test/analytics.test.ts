import { orgId } from "@carl/core";
import { createDb } from "@carl/db";
import { signStripeWebhook, stripeCheckoutEvent } from "@carl/testing";
import { env } from "cloudflare:workers";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { analyticsSources, gaClientId, measurementId, serverAnalytics } from "../src/analytics.js";
import { wireWeb } from "../src/index.js";

const GA = { GA4_MEASUREMENT_ID: "G-TEST123456", GA4_API_SECRET: "fixture-mp-secret" };
const org = orgId.parse("analytics-org");
const db = createDb(env.DB);
const app = wireWeb(() => new Response(null, { status: 404 }));
const browser = new Headers({
  cookie: "_ga=GA1.1.111.222; _ga_TEST123456=GS2.1.s1765000000$o1$g1$t1765000100",
});

beforeAll(async () => {
  await env.DB.prepare("INSERT INTO orgs(id, created_at) VALUES (?, ?)")
    .bind(org, Date.now())
    .run();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Records Measurement Protocol calls and passes anything else through. */
function collector(status = 204) {
  const passthrough = globalThis.fetch;
  const sent: {
    url: URL;
    body: { client_id: string; events: { name: string; params: object }[] };
  }[] = [];
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname !== "www.google-analytics.com") return passthrough(input, init);
    sent.push({ url, body: JSON.parse(init?.body as string) as never });
    return Promise.resolve(new Response(null, { status }));
  });
  return sent;
}

it("is off without a valid hosted measurement ID", () => {
  expect(measurementId({})).toBeUndefined();
  expect(measurementId({ GA4_MEASUREMENT_ID: "UA-1" })).toBeUndefined();
  expect(measurementId(GA)).toBe("G-TEST123456");
  expect(analyticsSources({}).script).toEqual([]);
  expect(analyticsSources(GA).connect).toContain("https://*.google-analytics.com");
  expect(gaClientId(browser)).toBe("111.222");
  expect(gaClientId(new Headers({ cookie: "_ga=junk" }))).toBeUndefined();
});

it("loads no Google script and allows none in the CSP unless hosted config sets an ID", async () => {
  const off = await app.fetch(new Request("https://example.test/healthz"), env);
  expect(off.headers.get("Content-Security-Policy")).not.toContain("googletagmanager");
  const on = await app.fetch(new Request("https://example.test/healthz"), { ...env, ...GA });
  const csp = on.headers.get("Content-Security-Policy") ?? "";
  expect(csp).toMatch(/script-src[^;]*https:\/\/www\.googletagmanager\.com/);
  expect(csp).toMatch(/connect-src[^;]*https:\/\/\*\.analytics\.google\.com/);
});

it("sends a conversion once per key, with the visitor's GA client and session", async () => {
  const sent = collector();
  const analytics = serverAnalytics(GA, db);
  for (let i = 0; i < 2; i++) {
    await analytics.track({ key: "sign_up:user-1", name: "sign_up", headers: browser });
  }
  expect(sent).toHaveLength(1);
  expect(sent[0]?.url.searchParams.get("measurement_id")).toBe("G-TEST123456");
  expect(sent[0]?.body.client_id).toBe("111.222");
  expect(sent[0]?.body.events[0]).toMatchObject({
    name: "sign_up",
    params: { session_id: "1765000000" },
  });
});

it("does nothing without the API secret, and retries a send Google refused", async () => {
  const sent = collector(500);
  await serverAnalytics({ GA4_MEASUREMENT_ID: GA.GA4_MEASUREMENT_ID }, db).track({
    key: "add_to_slack:T-none",
    name: "add_to_slack",
  });
  expect(sent).toHaveLength(0);
  const analytics = serverAnalytics(GA, db);
  await analytics.track({ key: "add_to_slack:T-retry", name: "add_to_slack" });
  await analytics.track({ key: "add_to_slack:T-retry", name: "add_to_slack" });
  expect(sent).toHaveLength(2);
});

it("reports a webhook-verified credit pack as one purchase for the browser that started it", async () => {
  const sent = collector();
  await serverAnalytics(GA, db).rememberClient(org, browser);
  const event = stripeCheckoutEvent({ eventId: "evt_ga", sessionId: "cs_ga", orgId: org });
  for (let i = 0; i < 2; i++) {
    const request = await signStripeWebhook(
      "https://example.test/webhooks/stripe",
      event,
      "whsec_fixture",
    );
    expect((await app.fetch(request, { ...env, ...GA })).status).toBe(200);
  }
  expect(sent).toHaveLength(1);
  expect(sent[0]?.body.client_id).toBe("111.222");
  expect(sent[0]?.body.events[0]).toMatchObject({
    name: "purchase",
    params: { transaction_id: "cs_ga", value: 10, currency: "USD" },
  });
});
