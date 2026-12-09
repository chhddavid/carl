// End to end against Stripe's TEST mode: real Stripe objects, Carl's real webhook handlers and a
// local D1. Skipped unless STRIPE_E2E_KEY is a test key:
//   STRIPE_E2E_KEY=sk_test_... STRIPE_E2E_PRICE_ID=price_... pnpm --filter @carl/billing exec vitest run test/stripe-e2e.test.ts --coverage.enabled=false
import { PLAN_INCLUDED_CREDITS, PLAN_PRICE } from "@carl/config";
import { memberId, orgId, usd } from "@carl/core";
import type { OrgId } from "@carl/core";
import { createDb } from "@carl/db";
import { env } from "cloudflare:workers";
import Stripe from "stripe";
import { expect, it } from "vitest";
import {
  D1LedgerRepository,
  HostedAccess,
  PaymentReversals,
  PlanBilling,
  createPlanCheckout,
  createPlanPortal,
  planStatus,
} from "../src/index.js";

const key = env.STRIPE_E2E_KEY;
const PRICE = env.STRIPE_E2E_PRICE_ID;
const e2e = it.skipIf(!/^[sr]k_test_/.test(key) || !PRICE);
const TIMEOUT = 240_000;

const stripe = new Stripe(key || "sk_test_unused", { httpClient: Stripe.createFetchHttpClient() });
const db = createDb(env.DB);
const ledger = new D1LedgerRepository(env.DB);
const logger = { error: () => undefined };
const plan = new PlanBilling({ stripe, db, ledger, logger, planPriceId: PRICE });
const stopped: OrgId[] = [];
const reversals = new PaymentReversals({
  stripe,
  d1: env.DB,
  ledger,
  stopAutoTopUp: (org) => {
    stopped.push(org);
    return Promise.resolve();
  },
  logger,
  plan,
});
const run = crypto.randomUUID().slice(0, 8);
let sequence = 0;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const included = PLAN_INCLUDED_CREDITS;

const stamp = (type: string) => {
  sequence += 1;
  return {
    id: `evt_e2e_${run}_${String(sequence)}`,
    type,
    created: Math.floor(Date.now() / 1000) + sequence,
  };
};

async function person(
  name: string,
  options: { card?: string; country?: string; clock?: string } = {},
) {
  const org = orgId.parse(`e2e-${run}-${name}`);
  const customer = await stripe.customers.create({
    name: org,
    ...(options.country ? { address: { country: options.country } } : {}),
    ...(options.clock ? { test_clock: options.clock } : {}),
  });
  await stripe.paymentMethods.attach(options.card ?? "pm_card_visa", { customer: customer.id });
  const methods = await stripe.paymentMethods.list({ customer: customer.id });
  await stripe.customers.update(customer.id, {
    invoice_settings: { default_payment_method: methods.data[0]?.id ?? "" },
  });
  await env.DB.prepare("INSERT INTO orgs (id, created_at, stripe_customer_id) VALUES (?, 0, ?)")
    .bind(org, customer.id)
    .run();
  return { org, customer: customer.id };
}

async function subscribe(org: OrgId, customer: string) {
  const sub = await stripe.subscriptions.create({
    customer,
    items: [{ price: PRICE }],
    metadata: { product: "carl", org_id: org },
    expand: ["latest_invoice"],
  });
  const latest = sub.latest_invoice;
  if (latest === null || typeof latest === "string") throw new Error("Expected an invoice");
  return { id: sub.id, invoiceId: latest.id };
}

async function invoicePaid(invoiceId: string) {
  await plan.handle(stamp("invoice.paid"), await stripe.invoices.retrieve(invoiceId));
}

async function paymentIntentOf(invoiceId: string) {
  const payments = await stripe.invoicePayments.list({ invoice: invoiceId, limit: 1 });
  const intent = payments.data[0]?.payment.payment_intent;
  if (typeof intent !== "string") throw new Error("Expected a payment intent");
  return intent;
}

async function buckets(org: OrgId) {
  const { included: left, purchased } = await ledger.balances(org);
  return [left, purchased];
}

async function advance(clock: string, days: number) {
  const current = await stripe.testHelpers.testClocks.retrieve(clock);
  await stripe.testHelpers.testClocks.advance(clock, {
    frozen_time: current.frozen_time + days * 24 * 60 * 60,
  });
  for (let attempt = 0; attempt < 60; attempt++) {
    if ((await stripe.testHelpers.testClocks.retrieve(clock)).status === "ready") return;
    await sleep(2_000);
  }
  throw new Error("The test clock did not become ready");
}

async function cycleInvoice(customer: string) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const invoices = await stripe.invoices.list({ customer, limit: 10 });
    const found = invoices.data.find(
      ({ billing_reason: reason, status }) => reason === "subscription_cycle" && status === "paid",
    );
    if (found) return found.id;
    await sleep(2_000);
  }
  throw new Error("No renewal invoice");
}

async function spend(org: OrgId, name: string, amount: number) {
  const hold = {
    kind: "reserve" as const,
    reservationId: `res-${name}` as never,
    memberId: "e2e" as never,
    taskId: `task-${name}` as never,
    spendKind: "model" as const,
    priceTableVersion: "e2e",
    amount: usd(amount),
    createdAt: 1,
  };
  await ledger.append(org, { ...hold, idempotencyKey: `reserve:${name}` });
  await ledger.append(org, { ...hold, kind: "settle", idempotencyKey: `settle:${name}` });
}

e2e(
  "grants on the first invoice, resets at renewal, and cancels at period end",
  async () => {
    const clock = await stripe.testHelpers.testClocks.create({
      frozen_time: Math.floor(Date.now() / 1000),
      name: `e2e ${run} cycle`,
    });
    const { org, customer } = await person("cycle", { clock: clock.id });
    await ledger.append(org, {
      kind: "topup",
      amount: usd(5),
      idempotencyKey: "start",
      createdAt: 0,
    });
    const { id, invoiceId } = await subscribe(org, customer);
    await invoicePaid(invoiceId);
    expect(await buckets(org)).toEqual([included, usd(5)]);
    // The payment is tagged as the plan's, and replaying the event changes nothing.
    const intent = await stripe.paymentIntents.retrieve(await paymentIntentOf(invoiceId));
    expect(intent.metadata).toMatchObject({
      product: "carl",
      purpose: "plan",
      invoice_id: invoiceId,
    });
    await invoicePaid(invoiceId);
    expect(await buckets(org)).toEqual([included, usd(5)]);

    await spend(org, "cycle", 4);
    await advance(clock.id, 32);
    await invoicePaid(await cycleInvoice(customer));
    expect(await buckets(org)).toEqual([included, usd(5)]);

    await stripe.subscriptions.update(id, { cancel_at_period_end: true });
    await plan.handle(
      stamp("customer.subscription.updated"),
      await stripe.subscriptions.retrieve(id),
    );
    expect(await planStatus(db, org)).toMatchObject({ state: "active", cancelsAtPeriodEnd: true });
    await stripe.subscriptions.cancel(id);
    await plan.handle(
      stamp("customer.subscription.deleted"),
      await stripe.subscriptions.retrieve(id),
    );
    expect(await planStatus(db, org)).toMatchObject({ state: "inactive", status: "canceled" });
    expect(await buckets(org)).toEqual([included, usd(5)]);
  },
  TIMEOUT,
);

e2e(
  "refuses a UAE billing address: cancels, refunds in full, grants nothing",
  async () => {
    const { org, customer } = await person("ae", { country: "AE" });
    const { id, invoiceId } = await subscribe(org, customer);
    await invoicePaid(invoiceId);
    expect(await buckets(org)).toEqual([0, 0]);
    expect((await stripe.subscriptions.retrieve(id)).status).toBe("canceled");
    const refunds = await stripe.refunds.list({ payment_intent: await paymentIntentOf(invoiceId) });
    expect(refunds.data.map(({ amount, status }) => [amount, status])).toEqual([
      [3_900, "succeeded"],
    ]);
    expect(await planStatus(db, org)).toMatchObject({
      state: "inactive",
      status: "blocked_region",
    });
  },
  TIMEOUT,
);

e2e(
  "takes the cycle's credits back when the plan payment is refunded",
  async () => {
    const { org, customer } = await person("refund");
    await ledger.append(org, {
      kind: "topup",
      amount: usd(3),
      idempotencyKey: "start",
      createdAt: 0,
    });
    const { id, invoiceId } = await subscribe(org, customer);
    await invoicePaid(invoiceId);
    await spend(org, "refund", 30);
    expect(await buckets(org)).toEqual([usd(9), usd(3)]);

    const paymentIntent = await paymentIntentOf(invoiceId);
    await stripe.refunds.create({ payment_intent: paymentIntent });
    const charge = (await stripe.charges.list({ payment_intent: paymentIntent, limit: 1 })).data[0];
    await reversals.handle("charge.refunded", charge);
    // What was left of the cycle (9 of 39) is taken, never below zero; bought credits stay.
    expect(await buckets(org)).toEqual([0, usd(3)]);
    expect(stopped).toContain(org);
    expect(await planStatus(db, org)).toMatchObject({ state: "inactive", status: "reversed" });
    expect((await stripe.subscriptions.retrieve(id)).status).toBe("canceled");
    await reversals.handle("charge.refunded", charge);
    expect(await buckets(org)).toEqual([0, usd(3)]);
  },
  TIMEOUT,
);

e2e(
  "takes the cycle's credits back on a dispute",
  async () => {
    const { org, customer } = await person("dispute", { card: "pm_card_createDispute" });
    const { invoiceId } = await subscribe(org, customer);
    await invoicePaid(invoiceId);
    expect(await buckets(org)).toEqual([included, 0]);
    const paymentIntent = await paymentIntentOf(invoiceId);
    let found: Stripe.Dispute | undefined;
    for (let attempt = 0; attempt < 40 && !found; attempt++) {
      found = (await stripe.disputes.list({ payment_intent: paymentIntent, limit: 1 })).data[0];
      if (!found) await sleep(3_000);
    }
    expect(found).toBeDefined();
    await reversals.handle("charge.dispute.created", found);
    expect(await buckets(org)).toEqual([0, 0]);
    expect(stopped).toContain(org);
    expect(await planStatus(db, org)).toMatchObject({ state: "inactive", status: "reversed" });
  },
  TIMEOUT,
);

e2e(
  "cancels and refunds a duplicate subscription for the same workspace",
  async () => {
    const { org, customer } = await person("duplicate");
    const first = await subscribe(org, customer);
    const second = await subscribe(org, customer);
    await invoicePaid(first.invoiceId);
    expect(await buckets(org)).toEqual([included, 0]);
    await invoicePaid(second.invoiceId);
    expect(await buckets(org)).toEqual([included, 0]);
    expect((await stripe.subscriptions.retrieve(second.id)).status).toBe("canceled");
    expect((await stripe.subscriptions.retrieve(first.id)).status).toBe("active");
    const refunds = await stripe.refunds.list({
      payment_intent: await paymentIntentOf(second.invoiceId),
    });
    expect(refunds.data.map(({ amount, status }) => [amount, status])).toEqual([
      [3_900, "succeeded"],
    ]);
    expect((await planStatus(db, org)).state).toBe("active");

    // A third Checkout is refused while Stripe holds a plan for the customer.
    const checkout = {
      orgId: org,
      customerId: customer,
      priceId: PRICE,
      successUrl: "https://example.test/app?plan=success",
      cancelUrl: "https://example.test/app?plan=cancelled",
      ipCountry: "US",
    };
    expect(await createPlanCheckout(stripe, db, checkout)).toEqual({ kind: "already_active" });
  },
  TIMEOUT,
);

e2e(
  "grants the cycle's credits at a switch to credits, once, after a renewal on own key",
  async () => {
    const clock = await stripe.testHelpers.testClocks.create({
      frozen_time: Math.floor(Date.now() / 1000),
      name: `e2e ${run} switch`,
    });
    const { org, customer } = await person("switch", { clock: clock.id });
    const access = new HostedAccess(env.DB);
    const admin = memberId.parse("e2e-admin");
    await invoicePaid((await subscribe(org, customer)).invoiceId);
    expect(await buckets(org)).toEqual([included, 0]);
    await access.setOwnKey(org, true, admin, Date.now());
    await advance(clock.id, 32);
    await invoicePaid(await cycleInvoice(customer));
    expect(await buckets(org)).toEqual([0, 0]);
    await access.setOwnKey(org, false, admin, Date.now());
    expect(await buckets(org)).toEqual([included, 0]);
    await access.setOwnKey(org, true, admin, Date.now());
    await access.setOwnKey(org, false, admin, Date.now());
    expect(await buckets(org)).toEqual([included, 0]);
  },
  TIMEOUT,
);

e2e(
  "opens one plan Checkout per click window, refuses the UAE, and uses the cancel-only portal",
  async () => {
    const { org, customer } = await person("checkout");
    const checkout = {
      orgId: org,
      customerId: customer,
      priceId: PRICE,
      successUrl: "https://example.test/app?plan=success",
      cancelUrl: "https://example.test/app?plan=cancelled",
      ipCountry: "US",
    };
    const now = () => Date.now();
    const one = await createPlanCheckout(stripe, db, checkout, now);
    const two = await createPlanCheckout(stripe, db, checkout, now);
    expect(one.kind).toBe("created");
    expect(two).toEqual(one);
    expect(await createPlanCheckout(stripe, db, { ...checkout, ipCountry: "AE" })).toMatchObject({
      kind: "blocked",
    });
    expect(PLAN_PRICE).toBe(usd(39));

    const configurations = await stripe.billingPortal.configurations.list({ limit: 100 });
    const ours = configurations.data.find(({ metadata }) => metadata?.carl_plan_portal === "1");
    if (!ours) throw new Error("Run scripts/stripe-portal-config.mjs first");
    expect(ours.features.subscription_cancel).toMatchObject({
      enabled: true,
      mode: "at_period_end",
    });
    expect(ours.features.subscription_update.enabled).toBe(false);
    expect(await createPlanPortal(stripe, customer, "https://example.test/app", ours.id)).toMatch(
      /^https:\/\/billing\.stripe\.com\//,
    );
  },
  TIMEOUT,
);
