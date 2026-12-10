// End to end against Stripe's TEST mode: real Stripe objects, Carl's real webhook handlers and a
// local D1. The plan runs on its own Stripe account (STRIPE_E2E_KEY and its $39 price) and credits
// on another (STRIPE_E2E_CREDITS_KEY), as in production. Skipped unless the keys are test keys:
//   STRIPE_E2E_KEY=sk_test_... STRIPE_E2E_PRICE_ID=price_... STRIPE_E2E_CREDITS_KEY=sk_test_... \
//     pnpm --filter @carl/billing exec vitest run test/stripe-e2e.test.ts --coverage.enabled=false
import { PLAN_INCLUDED_CREDITS, PLAN_PRICE } from "@carl/config";
import { memberId, orgId, usd, workspaceId } from "@carl/core";
import type { OrgId } from "@carl/core";
import { createDb } from "@carl/db";
import { signStripeWebhook } from "@carl/testing";
import { env } from "cloudflare:workers";
import Stripe from "stripe";
import { expect, it } from "vitest";
import {
  AutoTopUpCharger,
  AutoTopUps,
  D1LedgerRepository,
  HostedAccess,
  HostedBillingGate,
  PaymentReversals,
  PlanBilling,
  createCreditCheckout,
  createPlanCheckout,
  createPlanPortal,
  handleStripeWebhook,
  planStatus,
} from "../src/index.js";

/** The workspace whose admins flip the own-key switch for `org` in these tests. */
const teamOf = (org: OrgId) => workspaceId.parse(`T_${org}`);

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

    // Carl's own refund of the duplicate is not a customer's reversal: the plan, its credits and
    // auto-reload are untouched.
    const duplicate = await paymentIntentOf(second.invoiceId);
    const refunded = (await stripe.charges.list({ payment_intent: duplicate, limit: 1 })).data[0];
    await reversals.handle("charge.refunded", refunded);
    expect(stopped).not.toContain(org);
    expect(await buckets(org)).toEqual([included, 0]);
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
    await access.setOwnKey(org, teamOf(org), true, admin, Date.now());
    await advance(clock.id, 32);
    await invoicePaid(await cycleInvoice(customer));
    expect(await buckets(org)).toEqual([0, 0]);
    await access.setOwnKey(org, teamOf(org), false, admin, Date.now());
    expect(await buckets(org)).toEqual([included, 0]);
    await access.setOwnKey(org, teamOf(org), true, admin, Date.now());
    await access.setOwnKey(org, teamOf(org), false, admin, Date.now());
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

e2e(
  "on own key a double checkout keeps the oldest subscription and refunds the other, in either order",
  async () => {
    const { org, customer } = await person("ownkey-double");
    await new HostedAccess(env.DB).setOwnKey(
      org,
      teamOf(org),
      true,
      memberId.parse("e2e-admin"),
      Date.now(),
    );
    const older = await subscribe(org, customer);
    await sleep(1_100);
    const newer = await subscribe(org, customer);
    // The newer one's invoice is processed first, then the older one arrives and replaces it.
    await invoicePaid(newer.invoiceId);
    expect((await stripe.subscriptions.retrieve(newer.id)).status).toBe("active");
    await invoicePaid(older.invoiceId);
    expect((await stripe.subscriptions.retrieve(older.id)).status).toBe("active");
    expect((await stripe.subscriptions.retrieve(newer.id)).status).toBe("canceled");
    const refunds = await stripe.refunds.list({
      payment_intent: await paymentIntentOf(newer.invoiceId),
    });
    expect(refunds.data.map(({ amount, status }) => [amount, status])).toEqual([
      [3_900, "succeeded"],
    ]);
    expect(await buckets(org)).toEqual([0, 0]);
    expect((await planStatus(db, org)).state).toBe("active");
  },
  TIMEOUT,
);

e2e(
  "grants a period's credits once even when the mode is flipped before the renewal invoice",
  async () => {
    const clock = await stripe.testHelpers.testClocks.create({
      frozen_time: Math.floor(Date.now() / 1000),
      name: `e2e ${run} flip`,
    });
    const { org, customer } = await person("flip", { clock: clock.id });
    const access = new HostedAccess(env.DB);
    const admin = memberId.parse("e2e-admin");
    const { id, invoiceId } = await subscribe(org, customer);
    await invoicePaid(invoiceId);
    await advance(clock.id, 32);
    // Stripe has rolled the subscription to the new period; the cycle invoice is in Stripe but
    // Carl has not processed it yet.
    await plan.handle(
      stamp("customer.subscription.updated"),
      await stripe.subscriptions.retrieve(id),
    );
    await access.setOwnKey(org, teamOf(org), true, admin, Date.now());
    await access.setOwnKey(org, teamOf(org), false, admin, Date.now());
    expect(await buckets(org)).toEqual([included, 0]);
    await invoicePaid(await cycleInvoice(customer));
    expect(await buckets(org)).toEqual([included, 0]);
  },
  TIMEOUT,
);

e2e(
  "a partial refund claws back only its share and keeps the plan",
  async () => {
    const { org, customer } = await person("partial");
    const { id, invoiceId } = await subscribe(org, customer);
    await invoicePaid(invoiceId);
    const paymentIntent = await paymentIntentOf(invoiceId);
    await stripe.refunds.create({ payment_intent: paymentIntent, amount: 500 });
    const charge = (await stripe.charges.list({ payment_intent: paymentIntent, limit: 1 })).data[0];
    await reversals.handle("charge.refunded", charge);
    expect(await buckets(org)).toEqual([usd(34), 0]);
    expect(stopped).not.toContain(org);
    expect((await stripe.subscriptions.retrieve(id)).status).toBe("active");
    expect((await planStatus(db, org)).state).toBe("active");
  },
  TIMEOUT,
);

e2e(
  "a won dispute restores the plan and the credits that were clawed back",
  async () => {
    const { org, customer } = await person("won", { card: "pm_card_createDispute" });
    const { invoiceId } = await subscribe(org, customer);
    await invoicePaid(invoiceId);
    const paymentIntent = await paymentIntentOf(invoiceId);
    let found: Stripe.Dispute | undefined;
    for (let attempt = 0; attempt < 40 && !found; attempt++) {
      found = (await stripe.disputes.list({ payment_intent: paymentIntent, limit: 1 })).data[0];
      if (!found) await sleep(3_000);
    }
    if (!found) throw new Error("No dispute");
    await reversals.handle("charge.dispute.created", found);
    expect(await buckets(org)).toEqual([0, 0]);
    expect((await planStatus(db, org)).state).toBe("inactive");
    // Stripe's test card for a won dispute: the evidence string decides the outcome.
    await stripe.disputes.update(found.id, {
      evidence: { uncategorized_text: "winning_evidence" },
      submit: true,
    });
    let closed = found;
    for (let attempt = 0; attempt < 40 && closed.status !== "won"; attempt++) {
      await sleep(3_000);
      closed = await stripe.disputes.retrieve(found.id);
    }
    expect(closed.status).toBe("won");
    await reversals.handle("charge.dispute.closed", closed);
    expect(await buckets(org)).toEqual([included, 0]);
    expect(await planStatus(db, org)).toMatchObject({ state: "active", status: "active" });
  },
  TIMEOUT,
);

e2e(
  "creates plan Checkout sessions with Adaptive Pricing off",
  async () => {
    const { org, customer } = await person("adaptive");
    const result = await createPlanCheckout(stripe, db, {
      orgId: org,
      customerId: customer,
      priceId: PRICE,
      successUrl: "https://example.test/app?plan=success",
      cancelUrl: "https://example.test/app?plan=cancelled",
      ipCountry: "US",
    });
    expect(result.kind).toBe("created");
    const sessions = await stripe.checkout.sessions.list({ customer, limit: 1 });
    expect(sessions.data[0]?.adaptive_pricing?.enabled).toBe(false);
    expect(sessions.data[0]?.currency).toBe("usd");
  },
  TIMEOUT,
);

// Credits live on another Stripe account (CHGroup Credits in production).
const creditsKey = env.STRIPE_E2E_CREDITS_KEY;
const credits = it.skipIf(!/^[sr]k_test_/.test(creditsKey));
const creditsStripe = new Stripe(creditsKey || "sk_test_unused", {
  httpClient: Stripe.createFetchHttpClient(),
});
const creditsHook = "whsec_e2e_credits";

async function deliverCredits(event: object, autoTopUp?: AutoTopUpCharger) {
  const request = await signStripeWebhook("https://x.test/w", event, creditsHook);
  const response = await handleStripeWebhook(request, {
    stripe: creditsStripe,
    scope: "credits",
    webhookSecret: creditsHook,
    credit: (org, payment) =>
      new HostedBillingGate({ orgId: org, ledger, feeBps: 2_000, logger }).credit(payment),
    ...(autoTopUp ? { autoTopUp } : {}),
    reversals: new PaymentReversals({
      stripe: creditsStripe,
      d1: env.DB,
      ledger,
      stopAutoTopUp: (org) => {
        stopped.push(org);
        return Promise.resolve();
      },
      logger,
      scope: "credits",
    }),
    logger,
  });
  expect(response.status).toBe(200);
}

credits(
  "buys a credit pack on the credits account with Adaptive Pricing off, and refuses the UAE",
  async () => {
    const org = orgId.parse(`e2e-${run}-pack`);
    const customer = await creditsStripe.customers.create({ name: org });
    await env.DB.prepare("INSERT INTO orgs (id, created_at, stripe_customer_id) VALUES (?, 0, ?)")
      .bind(org, customer.id)
      .run();
    const checkout = {
      orgId: org,
      customerId: customer.id,
      pack: usd(25),
      successUrl: "https://example.test/app?checkout=success",
      cancelUrl: "https://example.test/app?checkout=cancelled",
      ipCountry: "US",
      saveCard: true,
    };
    expect((await createCreditCheckout(creditsStripe, db, checkout)).kind).toBe("created");
    const session = (
      await creditsStripe.checkout.sessions.list({ customer: customer.id, limit: 1 })
    ).data[0];
    if (!session) throw new Error("No session");
    expect(session).toMatchObject({ mode: "payment", currency: "usd", amount_subtotal: 2_500 });
    expect(session.adaptive_pricing?.enabled).toBe(false);
    expect(
      await createCreditCheckout(creditsStripe, db, { ...checkout, ipCountry: "AE" }),
    ).toMatchObject({ kind: "blocked" });
    // The hosted page cannot be paid here: the paid event is signed locally from the real session.
    const paid = { ...session, payment_status: "paid" };
    const event = {
      id: `evt_e2e_${run}_pack`,
      type: "checkout.session.completed",
      data: { object: paid },
    };
    await deliverCredits(event);
    await deliverCredits(event);
    expect(await buckets(org)).toEqual([0, usd(25)]);
  },
  TIMEOUT,
);

credits(
  "auto top-up charges the saved card on the credits account, credits once, and a refund takes it back",
  async () => {
    const org = orgId.parse(`e2e-${run}-auto`);
    const customer = await creditsStripe.customers.create({ name: org });
    await creditsStripe.paymentMethods.attach("pm_card_visa", { customer: customer.id });
    const method = (await creditsStripe.paymentMethods.list({ customer: customer.id })).data[0];
    if (!method) throw new Error("No card");
    await env.DB.prepare("INSERT INTO orgs (id, created_at, stripe_customer_id) VALUES (?, 0, ?)")
      .bind(org, customer.id)
      .run();
    const store = new AutoTopUps(db);
    await store.saveCard(
      org,
      {
        paymentMethodId: method.id,
        brand: "visa",
        last4: "4242",
        expMonth: 12,
        expYear: 2030,
        billingCountry: "US",
      },
      0,
    );
    const saved = await store.save(
      org,
      { enabled: "on", threshold: "5", amount: "25", monthlyCap: "100" },
      { by: "user_1", ipCountry: "US" },
      0,
    );
    expect(saved.kind).toBe("saved");
    const charger = new AutoTopUpCharger({
      stripe: creditsStripe,
      d1: env.DB,
      credit: (account, payment) =>
        new HostedBillingGate({ orgId: account, ledger, feeBps: 2_000, logger }).credit(payment),
      notify: () => Promise.resolve(),
      logger,
    });
    expect(await charger.consider(org)).toBe("charged");
    const intent = (await creditsStripe.paymentIntents.list({ customer: customer.id, limit: 1 }))
      .data[0];
    if (!intent) throw new Error("No charge");
    expect(intent).toMatchObject({ status: "succeeded", amount: 2_500, currency: "usd" });
    const event = {
      id: `evt_e2e_${run}_auto`,
      type: "payment_intent.succeeded",
      data: { object: intent },
    };
    await deliverCredits(event, charger);
    await deliverCredits(event, charger);
    expect(await buckets(org)).toEqual([0, usd(25)]);

    await creditsStripe.refunds.create({ payment_intent: intent.id });
    const charge = (await creditsStripe.charges.list({ payment_intent: intent.id, limit: 1 }))
      .data[0];
    await deliverCredits({
      id: `evt_e2e_${run}_ref`,
      type: "charge.refunded",
      data: { object: charge },
    });
    expect(await buckets(org)).toEqual([0, 0]);
    expect(stopped).toContain(org);
  },
  TIMEOUT,
);
