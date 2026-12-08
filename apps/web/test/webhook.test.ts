import { signStripeWebhook, stripeCheckoutEvent } from "@carl/testing";
import { env } from "cloudflare:workers";
import { beforeAll, expect, it } from "vitest";

import { wireWeb } from "../src/index.js";

const app = wireWeb(() => new Response(null, { status: 404 }));
const org = "webhook-org";
const url = "https://example.test/webhooks/stripe";

beforeAll(async () => {
  await env.DB.prepare("INSERT INTO orgs(id, created_at) VALUES (?, ?)")
    .bind(org, Date.now())
    .run();
});

it("serves health checks without billing configuration", async () => {
  const response = await app.fetch(new Request("https://example.test/healthz"), {});
  expect(response.status).toBe(200);
  expect(await response.text()).toBe("OK");
});

it("credits a signed Stripe delivery once through the Worker route", async () => {
  const event = stripeCheckoutEvent({ eventId: "evt_web", sessionId: "cs_web", orgId: org });
  for (let i = 0; i < 2; i++) {
    const request = await signStripeWebhook(url, event, "whsec_fixture");
    expect((await app.fetch(request, env)).status).toBe(200);
  }
  const balance = await env.DB.prepare("SELECT available_micro_usd FROM balances WHERE org_id = ?")
    .bind(org)
    .first<number>("available_micro_usd");
  expect(balance).toBe(10_000_000);
});

it("rejects an incorrectly signed delivery", async () => {
  const request = await signStripeWebhook(url, { id: "evt_bad" }, "wrong-secret");
  expect((await app.fetch(request, env)).status).toBe(400);
});
