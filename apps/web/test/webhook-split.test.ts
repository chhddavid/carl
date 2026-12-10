import { signStripeWebhook, stripeCheckoutEvent, stripeInvoiceEvent } from "@carl/testing";
import { env } from "cloudflare:workers";
import { beforeAll, expect, it } from "vitest";
import { wireWeb } from "../src/index.js";

// The plan on its own Stripe account: each account's endpoint takes only its own events.
const app = wireWeb(() => new Response(null, { status: 404 }));
const org = "split-org";
const split = {
  ...env,
  STRIPE_PLAN_SECRET_KEY: "sk_test_plan_fixture",
  STRIPE_PLAN_WEBHOOK_SECRET: "whsec_plan_fixture",
};
const post = (path: string, event: object, secret: string, bindings: object) =>
  signStripeWebhook(`https://example.test${path}`, event, secret).then((request) =>
    app.fetch(request, bindings as typeof env),
  );
const purchased = () =>
  env.DB.prepare("SELECT purchased_micro_usd AS amount FROM balances WHERE org_id = ?")
    .bind(org)
    .first<number>("amount");

beforeAll(async () => {
  await env.DB.prepare("INSERT INTO orgs(id, created_at) VALUES (?, ?)")
    .bind(org, Date.now())
    .run();
});

it("credits packs on the credits endpoint, which uses the credits secret only", async () => {
  const event = stripeCheckoutEvent({
    eventId: "evt_split_pack",
    sessionId: "cs_split",
    orgId: org,
  });
  expect((await post("/webhooks/stripe", event, "whsec_plan_fixture", split)).status).toBe(400);
  expect((await post("/webhooks/stripe", event, "whsec_fixture", split)).status).toBe(200);
  expect(await purchased()).toBe(10_000_000);
});

it("keeps the plan endpoint away from credit events and the credits endpoint away from plan events", async () => {
  // A pack delivered to the plan endpoint is acknowledged and credits nothing.
  const pack = stripeCheckoutEvent({
    eventId: "evt_split_pack2",
    sessionId: "cs_split2",
    orgId: org,
  });
  expect((await post("/webhooks/stripe-plan", pack, "whsec_plan_fixture", split)).status).toBe(200);
  expect(await purchased()).toBe(10_000_000);
  // A plan invoice delivered to the credits endpoint is acknowledged without any Stripe call.
  const invoice = stripeInvoiceEvent({
    eventId: "evt_split_inv",
    invoiceId: "in_split",
    customerId: "cus_split",
    subscriptionId: "sub_split",
  });
  expect((await post("/webhooks/stripe", invoice, "whsec_fixture", split)).status).toBe(200);
  // A credits-account refund on the plan endpoint is ignored too.
  const refund = { id: "evt_split_ref", type: "charge.refunded", data: { object: {} } };
  expect((await post("/webhooks/stripe-plan", refund, "whsec_plan_fixture", split)).status).toBe(
    200,
  );
});

it("has no plan endpoint on a single account, and refuses half a plan account", async () => {
  const event = { id: "evt_none", type: "invoice.paid", data: { object: {} } };
  expect((await post("/webhooks/stripe-plan", event, "whsec_fixture", env)).status).toBe(404);
  const half = { ...env, STRIPE_PLAN_SECRET_KEY: "sk_test_plan_fixture" };
  expect((await post("/webhooks/stripe", event, "whsec_fixture", half)).status).toBe(503);
});
