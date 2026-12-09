import { PLAN_INCLUDED_CREDITS, PLAN_PRICE } from "@carl/config";
import { memberId, orgId, usd, workspaceId } from "@carl/core";
import type { OrgId } from "@carl/core";
import { createDb } from "@carl/db";
import {
  signStripeWebhook,
  stripeCheckoutEvent,
  stripeInvoiceEvent,
  stripePlanCheckoutEvent,
  stripeSubscription,
  stripeSubscriptionEvent,
} from "@carl/testing";
import { env } from "cloudflare:workers";
import Stripe from "stripe";
import { afterEach, expect, it, vi } from "vitest";
import {
  D1LedgerRepository,
  HostedAccess,
  PlanBilling,
  createPlanCheckout,
  createPlanPortal,
  handleStripeWebhook,
  planStatus,
} from "../src/index.js";

const stripe = new Stripe("sk_test_fixture", { httpClient: Stripe.createFetchHttpClient() });
const secret = "whsec_fixture";
const url = "https://example.test/webhooks/stripe";
const db = createDb(env.DB);
const ledger = new D1LedgerRepository(env.DB);
const logger = { error: vi.fn() };
const NOW = 1_800_000_000_000;
const plan = new PlanBilling({
  stripe,
  db,
  ledger,
  logger,
  planPriceId: "price_plan",
  now: () => NOW,
});
const credit = vi.fn(() => Promise.resolve());

afterEach(() => {
  vi.restoreAllMocks();
  logger.error.mockClear();
  credit.mockClear();
});

async function seed(name: string, topUp = 0) {
  const org = orgId.parse(name);
  await env.DB.prepare("INSERT INTO orgs (id, created_at, stripe_customer_id) VALUES (?, 0, ?)")
    .bind(org, `cus_${name}`)
    .run();
  if (topUp) {
    await ledger.append(org, {
      kind: "topup",
      amount: usd(topUp),
      idempotencyKey: "start",
      createdAt: 0,
    });
  }
  return { org, customer: `cus_${name}` };
}

async function deliver(event: object) {
  const request = await signStripeWebhook(url, event, secret);
  const response = await handleStripeWebhook(request, {
    stripe,
    webhookSecret: secret,
    credit,
    plan,
    logger,
  });
  expect(response.status).toBe(200);
}

const buckets = async (org: OrgId) => {
  const { included, purchased } = await ledger.balances(org);
  return [included, purchased];
};

function stripeKnows(sub: object, country: string | null = null) {
  vi.spyOn(stripe.subscriptions, "retrieve").mockResolvedValue(sub as never);
  vi.spyOn(stripe.customers, "retrieve").mockResolvedValue({
    id: "cus",
    address: country ? { country } : null,
  } as never);
}

const included = usd(39);

/** What Stripe lists for the customer: its subscriptions and its open Checkout sessions. */
function stripeLists(subscriptions: object[] = [], sessions: object[] = []) {
  const listed = vi
    .spyOn(stripe.subscriptions, "list")
    .mockResolvedValue({ data: subscriptions } as never);
  vi.spyOn(stripe.checkout.sessions, "list").mockResolvedValue({ data: sessions } as never);
  return listed;
}

it("grants the plan's credits once per paid invoice and keeps the subscription current", async () => {
  expect(PLAN_INCLUDED_CREDITS).toBe(included);
  const { org, customer } = await seed("plan-grant", 10);
  stripeKnows(stripeSubscription({ id: "sub_grant", customerId: customer }));
  const invoice = (eventId: string, legacy = false) =>
    stripeInvoiceEvent({
      eventId,
      invoiceId: "in_grant",
      customerId: customer,
      subscriptionId: "sub_grant",
      legacy,
    });
  await deliver(invoice("evt_a"));
  expect(await buckets(org)).toEqual([included, usd(10)]);
  // The same event again, and the same invoice under a new event id (older API shape).
  await deliver(invoice("evt_a"));
  await deliver(invoice("evt_b", true));
  expect(await buckets(org)).toEqual([included, usd(10)]);

  const status = await planStatus(db, org);
  expect(status).toEqual({
    state: "active",
    status: "active",
    periodEnd: 1_799_000_000_000,
    cancelsAtPeriodEnd: false,
  });
});

async function install(org: OrgId, team: string) {
  await env.DB.prepare(
    "INSERT INTO slack_installations (team_id, org_id, bot_user_id, bot_token_sealed, installed_by, installed_at) VALUES (?, ?, 'B1', 'sealed', 'U1', 0)",
  )
    .bind(team, org)
    .run();
  return workspaceId.parse(team);
}

const admin = memberId.parse("admin");

it("grants no credits once every workspace is on its own key, keeps the plan active, and still ends the cycle", async () => {
  const { org, customer } = await seed("plan-own-key", 5);
  const first = await install(org, "TOWNKEY1");
  const second = await install(org, "TOWNKEY2");
  const access = new HostedAccess(env.DB);
  stripeKnows(stripeSubscription({ id: "sub_own", customerId: customer }));
  const invoice = (eventId: string, invoiceId: string) =>
    stripeInvoiceEvent({ eventId, invoiceId, customerId: customer, subscriptionId: "sub_own" });
  // The first cycle is paid on Carl's credits; switching mid-cycle takes nothing away.
  await deliver(invoice("evt_o1", "in_o1"));
  expect(await buckets(org)).toEqual([included, usd(5)]);
  await access.setOwnKey(org, first, true, admin, NOW);
  expect(await buckets(org)).toEqual([included, usd(5)]);
  // One workspace still on credits keeps the included credits for the organization.
  await deliver(invoice("evt_o2", "in_o2"));
  expect(await buckets(org)).toEqual([included, usd(5)]);
  // With every workspace on its own key the next invoice grants nothing. Purchased credits stay.
  await access.setOwnKey(org, second, true, admin, NOW);
  await deliver(invoice("evt_o3", "in_o3"));
  expect(await buckets(org)).toEqual([0, usd(5)]);
  expect((await planStatus(db, org)).state).toBe("active");
  // Switching back lands credits again from the next invoice.
  await access.setOwnKey(org, first, false, admin, NOW);
  await deliver(invoice("evt_o4", "in_o4"));
  expect(await buckets(org)).toEqual([included, usd(5)]);
});

it("keeps who is on their own key per workspace, and forgets it when the workspace moves org", async () => {
  const { org } = await seed("own-key-flag");
  const { org: other } = await seed("own-key-other");
  const team = await install(org, "TOWNFLAG");
  const neighbour = await install(org, "TOWNFLAG2");
  const access = new HostedAccess(env.DB);
  expect(await access.ownKey(org, team)).toBe(false);
  await access.setOwnKey(org, team, true, admin, NOW);
  expect(await access.ownKey(org, team)).toBe(true);
  // One workspace's admins never switch another workspace of the organization.
  expect(await access.ownKey(org, neighbour)).toBe(false);
  // A row written for one organization means nothing once the workspace is linked to another.
  expect(await access.ownKey(other, team)).toBe(false);
  expect((await access.plan(org)).state).toBe("none");
  await access.setOwnKey(org, team, false, admin, NOW + 1);
  expect(await access.ownKey(org, team)).toBe(false);
});

it("wipes what is left of the last cycle at renewal and leaves purchased credits alone", async () => {
  const { org, customer } = await seed("plan-renew", 5);
  stripeKnows(stripeSubscription({ id: "sub_renew", customerId: customer }));
  await deliver(
    stripeInvoiceEvent({
      eventId: "evt_r1",
      invoiceId: "in_r1",
      customerId: customer,
      subscriptionId: "sub_renew",
    }),
  );
  await ledger.append(org, {
    kind: "reserve",
    reservationId: "r" as never,
    memberId: "m" as never,
    taskId: "t" as never,
    spendKind: "model",
    priceTableVersion: "test",
    amount: usd(4),
    idempotencyKey: "reserve:r",
    createdAt: 1,
  });
  expect(await buckets(org)).toEqual([usd(35), usd(5)]);
  await deliver(
    stripeInvoiceEvent({
      eventId: "evt_r2",
      invoiceId: "in_r2",
      customerId: customer,
      subscriptionId: "sub_renew",
      reason: "subscription_cycle",
    }),
  );
  expect(await buckets(org)).toEqual([included, usd(5)]);
  const kinds = (await ledger.entries(org, {})).map(({ kind }) => kind);
  expect(kinds.filter((kind) => kind === "expire")).toHaveLength(2);
});

it("ignores invoices that are not the plan's: other reasons, products, customers", async () => {
  const { org, customer } = await seed("plan-ignore");
  const base = { customerId: customer, subscriptionId: "sub_ignore" };
  const retrieve = vi.spyOn(stripe.subscriptions, "retrieve");
  stripeKnows(stripeSubscription({ id: "sub_ignore", customerId: customer }));
  await deliver(
    stripeInvoiceEvent({
      eventId: "e1",
      invoiceId: "in_1",
      reason: "subscription_update",
      ...base,
    }),
  );
  await deliver(
    stripeInvoiceEvent({ eventId: "e2", invoiceId: "in_2", ...base, subscriptionId: null }),
  );
  await deliver(
    stripeInvoiceEvent({ eventId: "e3", invoiceId: "in_3", ...base, customerId: "cus_other" }),
  );
  expect(retrieve).not.toHaveBeenCalled();

  stripeKnows(
    stripeSubscription({
      id: "sub_ignore",
      customerId: customer,
      product: "other",
      priceId: "price_other",
    }),
  );
  await deliver(stripeInvoiceEvent({ eventId: "e4", invoiceId: "in_4", ...base }));
  // The price id alone also marks Carl's plan.
  stripeKnows(stripeSubscription({ id: "sub_ignore", customerId: customer, product: null }));
  await deliver(stripeInvoiceEvent({ eventId: "e5", invoiceId: "in_5", ...base }));
  expect(await buckets(org)).toEqual([included, 0]);
  expect((await planStatus(db, org)).state).toBe("active");
});

it("keeps the subscriptions table current: newest event wins, cancel works to period end", async () => {
  const { org, customer } = await seed("plan-events");
  const sub = (fields: object) =>
    stripeSubscription({ id: "sub_events", customerId: customer, ...fields });
  const event = (type: string, subscription: object, eventId: string, created: number) =>
    deliver(stripeSubscriptionEvent(type, subscription, { eventId, created }));

  await event("customer.subscription.created", sub({ status: "incomplete" }), "e1", 100);
  expect((await planStatus(db, org)).state).toBe("none");

  await event("customer.subscription.updated", sub({ status: "active" }), "e2", 200);
  expect((await planStatus(db, org)).state).toBe("active");

  await event(
    "customer.subscription.updated",
    sub({ cancelAtPeriodEnd: true, periodEnd: 1_800_100_000 }),
    "e3",
    300,
  );
  expect(await planStatus(db, org)).toEqual({
    state: "active",
    status: "active",
    periodEnd: 1_800_100_000_000,
    cancelsAtPeriodEnd: true,
  });

  // A late, older event cannot roll the row back.
  await event("customer.subscription.updated", sub({ status: "unpaid" }), "e4", 250);
  expect((await planStatus(db, org)).status).toBe("active");

  await event("customer.subscription.updated", sub({ status: "past_due" }), "e5", 400);
  expect(await planStatus(db, org)).toMatchObject({ state: "active", status: "past_due" });

  await event("customer.subscription.updated", sub({ status: "unpaid" }), "e6", 500);
  expect(await planStatus(db, org)).toMatchObject({ state: "inactive", status: "unpaid" });

  await event("customer.subscription.updated", sub({ status: "active" }), "e7", 600);
  await event("customer.subscription.deleted", sub({ status: "active" }), "e8", 700);
  expect(await planStatus(db, org)).toMatchObject({ state: "inactive", status: "canceled" });

  // Other products' subscriptions and unknown customers change nothing.
  await event(
    "customer.subscription.updated",
    stripeSubscription({ id: "sub_x", customerId: "cus_nobody" }),
    "e9",
    800,
  );
  await event(
    "customer.subscription.updated",
    sub({ id: "sub_y", product: "other", priceId: "price_other" }),
    "e10",
    800,
  );
  await event("customer.subscription.updated", { id: "broken" }, "e11", 800);
  expect(logger.error).toHaveBeenCalledWith("plan_event_invalid", {
    eventId: "e11",
    type: "customer.subscription.updated",
  });
  const rows = await env.DB.prepare("SELECT COUNT(*) AS n FROM subscriptions WHERE org_id = ?")
    .bind(org)
    .first<{ n: number }>();
  expect(rows?.n).toBe(1);
});

it("prefers a working subscription over an ended one", async () => {
  const { org, customer } = await seed("plan-two");
  const sub = (id: string, status: string) =>
    stripeSubscription({ id, customerId: customer, status });
  await deliver(
    stripeSubscriptionEvent("customer.subscription.updated", sub("sub_old", "canceled"), {
      eventId: "o1",
      created: 100,
    }),
  );
  await deliver(
    stripeSubscriptionEvent("customer.subscription.updated", sub("sub_new", "active"), {
      eventId: "o2",
      created: 200,
    }),
  );
  expect((await planStatus(db, org)).state).toBe("active");
  expect((await planStatus(db, orgId.parse("nobody"))).state).toBe("none");
});

function refundsAndCancels() {
  return {
    cancel: vi.spyOn(stripe.subscriptions, "cancel").mockResolvedValue({} as never),
    refund: vi.spyOn(stripe.refunds, "create").mockResolvedValue({ id: "re_1" } as never),
    payments: vi.spyOn(stripe.invoicePayments, "list").mockResolvedValue({
      data: [{ payment: { type: "payment_intent", payment_intent: "pi_first" } }],
    } as never),
  };
}

it("cancels and refunds a first invoice with a UAE billing address, and grants nothing", async () => {
  const { org, customer } = await seed("plan-ae");
  stripeKnows(stripeSubscription({ id: "sub_ae", customerId: customer }));
  const { cancel, refund, payments } = refundsAndCancels();
  await deliver(
    stripeInvoiceEvent({
      eventId: "evt_ae",
      invoiceId: "in_ae",
      customerId: customer,
      subscriptionId: "sub_ae",
      country: "AE",
    }),
  );
  expect(await buckets(org)).toEqual([0, 0]);
  expect(cancel).toHaveBeenCalledWith(
    "sub_ae",
    { invoice_now: false, prorate: false },
    { idempotencyKey: "carl-plan-blocked-cancel:sub_ae" },
  );
  expect(payments).toHaveBeenCalledWith({ invoice: "in_ae", status: "paid", limit: 1 });
  expect(refund).toHaveBeenCalledWith(
    {
      payment_intent: "pi_first",
      metadata: { reason: "blocked_billing_country", billing_country: "AE" },
    },
    { idempotencyKey: "carl-plan-blocked-refund:pi_first" },
  );
  expect(await planStatus(db, org)).toMatchObject({ state: "inactive", status: "blocked_region" });
  // The subscription-deleted event that follows keeps it blocked.
  await deliver(
    stripeSubscriptionEvent(
      "customer.subscription.deleted",
      stripeSubscription({ id: "sub_ae", customerId: customer }),
      { eventId: "evt_ae_del", created: 1_796_000_100 },
    ),
  );
  expect(await planStatus(db, org)).toMatchObject({ state: "inactive", status: "blocked_region" });
  expect(logger.error).toHaveBeenCalledWith("plan_blocked_country_refunded", {
    subscriptionId: "sub_ae",
    country: "AE",
  });
});

it("reads the billing country from the customer when the invoice has none", async () => {
  const { org, customer } = await seed("plan-ae-customer");
  stripeKnows(stripeSubscription({ id: "sub_aec", customerId: customer }), "AE");
  const { refund } = refundsAndCancels();
  await deliver(
    stripeInvoiceEvent({
      eventId: "evt_aec",
      invoiceId: "in_aec",
      customerId: customer,
      subscriptionId: "sub_aec",
      country: null,
    }),
  );
  expect(refund).toHaveBeenCalledOnce();
  expect(await buckets(org)).toEqual([0, 0]);
});

it("catches a UAE billing address that only the Checkout session reveals", async () => {
  const { org, customer } = await seed("plan-ae-session");
  stripeKnows(stripeSubscription({ id: "sub_aes", customerId: customer, latestInvoice: "in_aes" }));
  // The paid invoice arrived first, with a clean address, so the credits were granted.
  await deliver(
    stripeInvoiceEvent({
      eventId: "evt_aes_inv",
      invoiceId: "in_aes",
      customerId: customer,
      subscriptionId: "sub_aes",
    }),
  );
  expect(await buckets(org)).toEqual([included, 0]);
  const { cancel, refund, payments } = refundsAndCancels();
  cancel.mockRejectedValueOnce(
    new Stripe.errors.StripeInvalidRequestError({
      type: "invalid_request_error",
      code: "resource_missing",
      message: "gone",
    }),
  );
  refund.mockRejectedValueOnce(
    new Stripe.errors.StripeInvalidRequestError({
      type: "invalid_request_error",
      code: "charge_already_refunded",
      message: "done",
    }),
  );
  const session = (eventId: string) =>
    stripePlanCheckoutEvent({
      eventId,
      sessionId: "cs_aes",
      customerId: customer,
      subscriptionId: "sub_aes",
      invoiceId: "in_aes",
      country: "AE",
    });
  await deliver(session("evt_aes"));
  expect(await buckets(org)).toEqual([0, 0]);
  expect(payments).toHaveBeenCalledOnce();
  expect(refund).toHaveBeenCalledOnce();
  // Replays refund and wipe nothing twice.
  await deliver(session("evt_aes"));
  await deliver(session("evt_aes_again"));
  expect(await buckets(org)).toEqual([0, 0]);
});

it("blocks without a refund when no payment is found, and rethrows other Stripe errors", async () => {
  const { customer } = await seed("plan-ae-nopay");
  stripeKnows(stripeSubscription({ id: "sub_nopay", customerId: customer }));
  const { cancel, refund, payments } = refundsAndCancels();
  payments.mockResolvedValue({ data: [] } as never);
  await deliver(
    stripePlanCheckoutEvent({
      eventId: "evt_np",
      sessionId: "cs_np",
      customerId: customer,
      subscriptionId: "sub_nopay",
      invoiceId: "in_np",
      country: "AE",
    }),
  );
  expect(refund).not.toHaveBeenCalled();
  cancel.mockRejectedValueOnce(new Error("stripe is down"));
  const request = await signStripeWebhook(
    url,
    stripePlanCheckoutEvent({
      eventId: "evt_np2",
      sessionId: "cs_np",
      customerId: customer,
      subscriptionId: "sub_nopay",
      invoiceId: "in_np",
      country: "AE",
    }),
    secret,
  );
  await expect(
    handleStripeWebhook(request, { stripe, webhookSecret: secret, credit, plan, logger }),
  ).rejects.toThrow("stripe is down");
});

it("leaves non-UAE plan sessions and unrelated sessions alone, and never credits a plan session as a pack", async () => {
  const { org, customer } = await seed("plan-session-ok");
  const retrieve = vi.spyOn(stripe.subscriptions, "retrieve");
  const plain = (fields: object) => ({
    ...stripePlanCheckoutEvent({
      eventId: "evt_s",
      sessionId: "cs_s",
      customerId: customer,
      subscriptionId: "sub_s",
      invoiceId: "in_s",
      country: "US",
    }),
    ...fields,
  });
  await deliver(plain({}));
  await deliver(
    stripePlanCheckoutEvent({
      eventId: "evt_s2",
      sessionId: "cs_s",
      customerId: "cus_nobody",
      subscriptionId: "sub_s",
      invoiceId: "in_s",
      country: "AE",
    }),
  );
  await deliver(
    stripePlanCheckoutEvent({
      eventId: "evt_s3",
      sessionId: "cs_s",
      customerId: customer,
      subscriptionId: "sub_s",
      invoiceId: "in_s",
      country: "AE",
      product: "other",
    }),
  );
  const noSubscription = plain({});
  Object.assign(noSubscription.data.object, { subscription: null });
  await deliver(noSubscription);
  const broken = plain({});
  Object.assign(broken.data.object, { id: undefined });
  await deliver(broken);
  expect(retrieve).not.toHaveBeenCalled();
  expect(credit).not.toHaveBeenCalled();
  expect(await buckets(org)).toEqual([0, 0]);

  // A pack session still reaches the credit callback.
  await deliver(stripeCheckoutEvent({ eventId: "evt_pack", orgId: org, sessionId: "cs_pack" }));
  expect(credit).toHaveBeenCalledOnce();
});

it("acknowledges plan events when no plan billing is wired", async () => {
  const request = await signStripeWebhook(
    url,
    stripeSubscriptionEvent(
      "customer.subscription.updated",
      stripeSubscription({ id: "s", customerId: "c" }),
      { eventId: "evt_none" },
    ),
    secret,
  );
  const response = await handleStripeWebhook(request, { stripe, webhookSecret: secret, credit });
  expect(response.status).toBe(200);
});

const checkout = {
  customerId: "cus_plan_checkout",
  priceId: "price_plan",
  successUrl: "https://example.test/app?plan=success",
  cancelUrl: "https://example.test/app?plan=cancelled",
  ipCountry: "us",
};

async function attempts(org: OrgId) {
  const rows = await env.DB.prepare(
    "SELECT kind, pack_micro_usd, outcome, ip_country, billing_country, stripe_session_id FROM checkout_attempts WHERE org_id = ? ORDER BY created_at, rowid",
  )
    .bind(org)
    .all();
  return rows.results;
}

it("opens a subscription Checkout for the configured price and logs the attempt", async () => {
  const { org } = await seed("plan-checkout");
  stripeLists();
  vi.spyOn(stripe.customers, "retrieve").mockResolvedValue({
    id: "cus",
    address: { country: "DE" },
  } as never);
  const create = vi.spyOn(stripe.checkout.sessions, "create").mockResolvedValue({
    id: "cs_plan",
    url: "https://checkout.stripe.com/c/pay/cs_plan",
  } as never);
  const result = await createPlanCheckout(stripe, db, { ...checkout, orgId: org }, () => NOW);
  expect(result).toEqual({ kind: "created", url: "https://checkout.stripe.com/c/pay/cs_plan" });
  const metadata = { org_id: org, product: "carl", ip_country: "US" };
  expect(create).toHaveBeenCalledWith(
    {
      mode: "subscription",
      line_items: [{ price: "price_plan", quantity: 1 }],
      client_reference_id: org,
      customer: "cus_plan_checkout",
      billing_address_collection: "required",
      customer_update: { address: "auto" },
      subscription_data: { metadata },
      metadata,
      success_url: checkout.successUrl,
      cancel_url: checkout.cancelUrl,
    },
    { idempotencyKey: expect.any(String) as string },
  );
  expect(await attempts(org)).toEqual([
    {
      kind: "plan",
      pack_micro_usd: PLAN_PRICE,
      outcome: "created",
      ip_country: "US",
      billing_country: "DE",
      stripe_session_id: "cs_plan",
    },
  ]);

  create.mockResolvedValueOnce({ id: "cs_bad", url: "http://insecure" } as never);
  await expect(createPlanCheckout(stripe, db, { ...checkout, orgId: org })).rejects.toThrow(
    "Checkout URL",
  );
});

it("refuses a UAE IP or billing country before any session, and a second plan", async () => {
  const { org, customer } = await seed("plan-checkout-ae");
  const create = vi.spyOn(stripe.checkout.sessions, "create");
  vi.spyOn(stripe.customers, "retrieve").mockResolvedValue({ id: "cus", address: null } as never);
  expect(
    await createPlanCheckout(stripe, db, { ...checkout, orgId: org, ipCountry: "AE" }),
  ).toEqual({ kind: "blocked", reason: "ip_country" });
  vi.spyOn(stripe.customers, "retrieve").mockResolvedValue({
    id: "cus",
    address: { country: "AE" },
  } as never);
  expect(await createPlanCheckout(stripe, db, { ...checkout, orgId: org })).toEqual({
    kind: "blocked",
    reason: "billing_country",
  });
  expect(create).not.toHaveBeenCalled();
  expect(await attempts(org)).toMatchObject([
    { kind: "plan", outcome: "blocked_ip_country", ip_country: "AE", billing_country: null },
    { kind: "plan", outcome: "blocked_billing_country", ip_country: "US", billing_country: "AE" },
  ]);

  await deliver(
    stripeSubscriptionEvent(
      "customer.subscription.updated",
      stripeSubscription({ id: "sub_dup", customerId: customer }),
      { eventId: "evt_dup" },
    ),
  );
  expect(await createPlanCheckout(stripe, db, { ...checkout, orgId: org })).toEqual({
    kind: "already_active",
  });
});

it("asks Stripe before a second plan: a live subscription refuses, an open Checkout resumes", async () => {
  const { org, customer } = await seed("plan-checkout-pending");
  vi.spyOn(stripe.customers, "retrieve").mockResolvedValue({
    id: "cus",
    address: { country: "DE" },
  } as never);
  const create = vi.spyOn(stripe.checkout.sessions, "create");

  // Paid, but the webhook has not arrived: the database still shows no plan.
  const listed = stripeLists([stripeSubscription({ id: "sub_paid", customerId: customer })]);
  expect(await createPlanCheckout(stripe, db, { ...checkout, orgId: org })).toEqual({
    kind: "already_active",
  });
  expect(listed).toHaveBeenCalledWith({
    customer: checkout.customerId,
    status: "all",
    limit: 100,
  });

  // Matched by price when the metadata is missing.
  stripeLists([stripeSubscription({ id: "sub_price", customerId: customer, product: null })]);
  expect((await createPlanCheckout(stripe, db, { ...checkout, orgId: org })).kind).toBe(
    "already_active",
  );

  const open = "https://checkout.stripe.com/c/pay/cs_open";
  stripeLists(
    [
      stripeSubscription({ id: "sub_old", customerId: customer, status: "canceled" }),
      stripeSubscription({
        id: "sub_other",
        customerId: customer,
        product: "other",
        priceId: "price_x",
      }),
    ],
    [
      {
        id: "cs_pack",
        mode: "payment",
        url: "https://checkout.stripe.com/c/pay/cs_pack",
        metadata: { product: "carl" },
      },
      { id: "cs_open", mode: "subscription", url: open, metadata: { product: "carl" } },
    ],
  );
  expect(await createPlanCheckout(stripe, db, { ...checkout, orgId: org })).toEqual({
    kind: "created",
    url: open,
  });
  expect(create).not.toHaveBeenCalled();
});

it("opens Stripe's billing portal", async () => {
  const create = vi
    .spyOn(stripe.billingPortal.sessions, "create")
    .mockResolvedValue({ url: "https://billing.stripe.com/p/session/x" } as never);
  expect(await createPlanPortal(stripe, "cus_1", "https://example.test/app")).toBe(
    "https://billing.stripe.com/p/session/x",
  );
  expect(create).toHaveBeenCalledWith({
    customer: "cus_1",
    return_url: "https://example.test/app",
  });
  create.mockResolvedValueOnce({ url: null } as never);
  await expect(createPlanPortal(stripe, "cus_1", "https://example.test/app")).rejects.toThrow(
    "portal URL",
  );
});
