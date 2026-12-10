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
  PaymentReversals,
  PlanBilling,
  createPlanCheckout,
  createPlanPortal,
  handleStripeWebhook,
  planStatus,
} from "../src/index.js";

/** The workspace whose admins flip the own-key switch for `org` in these tests. */
const teamOf = (org: OrgId) => workspaceId.parse(`T_${org}`);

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
  // Every paid invoice tags its payment so a later refund is known as the plan's.
  vi.spyOn(stripe.invoicePayments, "list").mockResolvedValue({
    data: [{ invoice: "in_any", payment: { type: "payment_intent", payment_intent: "pi_any" } }],
  } as never);
  vi.spyOn(stripe.paymentIntents, "update").mockResolvedValue({} as never);
  vi.spyOn(stripe.customers, "retrieve").mockResolvedValue({
    id: "cus",
    address: country ? { country } : null,
  } as never);
}

const included = usd(39);
// A refund of the whole payment, or a dispute.
const fullCharge = { amountCents: 3_900, refundedCents: 3_900, dispute: false };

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

it("grants no credits on the workspace's own key, keeps the plan active, and still ends the cycle", async () => {
  const { org, customer } = await seed("plan-own-key", 5);
  const access = new HostedAccess(env.DB);
  const cycle = (periodEnd: number) => {
    stripeKnows(stripeSubscription({ id: "sub_own", customerId: customer, periodEnd }));
  };
  const invoice = (eventId: string, invoiceId: string) =>
    stripeInvoiceEvent({ eventId, invoiceId, customerId: customer, subscriptionId: "sub_own" });
  // The first cycle is paid on Carl's credits; switching mid-cycle takes nothing away.
  // Cycles are a month apart, as Stripe's are, and the clock stands at NOW.
  const month = 30 * 24 * 60 * 60;
  const first = NOW / 1_000 + 5 * 24 * 60 * 60;
  cycle(first);
  await deliver(invoice("evt_o1", "in_o1"));
  expect(await buckets(org)).toEqual([included, usd(5)]);
  await access.setOwnKey(org, teamOf(org), true, memberId.parse("admin"), NOW);
  expect(await buckets(org)).toEqual([included, usd(5)]);
  // The next paid invoice wipes the old cycle and grants nothing. Purchased credits stay.
  cycle(first + month);
  await deliver(invoice("evt_o2", "in_o2"));
  expect(await buckets(org)).toEqual([0, usd(5)]);
  expect((await planStatus(db, org)).state).toBe("active");
  // Switching back grants this cycle's credits at once, and only once however often it flips.
  await access.setOwnKey(org, teamOf(org), false, memberId.parse("admin"), NOW);
  expect(await buckets(org)).toEqual([included, usd(5)]);
  await access.setOwnKey(org, teamOf(org), true, memberId.parse("admin"), NOW);
  await access.setOwnKey(org, teamOf(org), false, memberId.parse("admin"), NOW);
  expect(await buckets(org)).toEqual([included, usd(5)]);
  // The renewal after that is a normal grant again.
  cycle(first + 2 * month);
  await deliver(invoice("evt_o3", "in_o3"));
  expect(await buckets(org)).toEqual([included, usd(5)]);
});

it("grants nothing at a switch when the cycle already granted its credits", async () => {
  const { org, customer } = await seed("plan-switch-none");
  const access = new HostedAccess(env.DB);
  stripeKnows(stripeSubscription({ id: "sub_sw", customerId: customer }));
  await deliver(
    stripeInvoiceEvent({
      eventId: "evt_sw",
      invoiceId: "in_sw",
      customerId: customer,
      subscriptionId: "sub_sw",
    }),
  );
  await access.setOwnKey(org, teamOf(org), true, memberId.parse("admin"), NOW);
  await access.setOwnKey(org, teamOf(org), false, memberId.parse("admin"), NOW);
  expect(await buckets(org)).toEqual([included, 0]);
  // No plan, or one that is not paid, grants nothing at a switch either.
  const { org: bare } = await seed("plan-switch-bare");
  await access.setOwnKey(bare, teamOf(bare), true, memberId.parse("admin"), NOW);
  await access.setOwnKey(bare, teamOf(bare), false, memberId.parse("admin"), NOW);
  expect(await buckets(bare)).toEqual([0, 0]);
});

it("tags the plan's payment so a refund or dispute is known as the plan's", async () => {
  const { customer } = await seed("plan-tag");
  stripeKnows(stripeSubscription({ id: "sub_tag", customerId: customer }));
  const update = vi.spyOn(stripe.paymentIntents, "update");
  await deliver(
    stripeInvoiceEvent({
      eventId: "evt_tag",
      invoiceId: "in_tag",
      customerId: customer,
      subscriptionId: "sub_tag",
    }),
  );
  expect(update).toHaveBeenCalledWith("pi_any", {
    metadata: { product: "carl", org_id: "plan-tag", purpose: "plan", invoice_id: "in_tag" },
  });
  // A tagging failure never blocks the credits.
  update.mockRejectedValueOnce(new Error("stripe is down"));
  await deliver(
    stripeInvoiceEvent({
      eventId: "evt_tag2",
      invoiceId: "in_tag2",
      customerId: customer,
      subscriptionId: "sub_tag",
    }),
  );
  expect(logger.error).toHaveBeenCalledWith("plan_payment_tag_failed", { invoiceId: "in_tag2" });
});

function reversing(customer: string, subscriptionId: string, invoiceId: string) {
  vi.spyOn(stripe.invoicePayments, "list").mockResolvedValue({
    data: [{ invoice: invoiceId, payment: { type: "payment_intent", payment_intent: "pi_rev" } }],
  } as never);
  vi.spyOn(stripe.invoices, "retrieve").mockResolvedValue(
    stripeInvoiceEvent({ eventId: "x", invoiceId, customerId: customer, subscriptionId }).data
      .object as never,
  );
  return vi.spyOn(stripe.subscriptions, "cancel").mockResolvedValue({} as never);
}

async function spendIncluded(org: OrgId, amount: number, name: string) {
  const reservation = {
    kind: "reserve" as const,
    reservationId: `res-${name}` as never,
    memberId: "m" as never,
    taskId: `task-${name}` as never,
    spendKind: "model" as const,
    priceTableVersion: "test",
    amount: usd(amount),
    createdAt: 1,
  };
  await ledger.append(org, { ...reservation, idempotencyKey: `reserve:${name}` });
  await ledger.append(org, {
    ...reservation,
    kind: "settle",
    idempotencyKey: `settle:${name}`,
  });
}

it("takes back the cycle's included credits when its payment is refunded or disputed, never below zero", async () => {
  const { org, customer } = await seed("plan-reversal", 7);
  stripeKnows(stripeSubscription({ id: "sub_rev", customerId: customer }));
  await deliver(
    stripeInvoiceEvent({
      eventId: "evt_rv",
      invoiceId: "in_rev",
      customerId: customer,
      subscriptionId: "sub_rev",
    }),
  );
  await spendIncluded(org, 30, "rev");
  expect(await buckets(org)).toEqual([usd(9), usd(7)]);

  const cancel = reversing(customer, "sub_rev", "in_rev");
  expect(await plan.reverse("pi_rev", fullCharge)).toBe(org);
  // It takes what is left of the cycle (9 of 39), and purchased credits stay.
  expect(await buckets(org)).toEqual([0, usd(7)]);
  expect(await planStatus(db, org)).toMatchObject({ state: "inactive", status: "reversed" });
  expect(cancel).toHaveBeenCalledWith(
    "sub_rev",
    { invoice_now: false, prorate: false },
    { idempotencyKey: "carl-plan-reversed-cancel:sub_rev" },
  );
  // A replay changes nothing, and a later Stripe event cannot bring the plan back.
  expect(await plan.reverse("pi_rev", fullCharge)).toBe(org);
  await deliver(
    stripeSubscriptionEvent(
      "customer.subscription.updated",
      stripeSubscription({ id: "sub_rev", customerId: customer }),
      { eventId: "evt_rv_up", created: 1_796_000_900 },
    ),
  );
  expect(await buckets(org)).toEqual([0, usd(7)]);
  expect((await planStatus(db, org)).state).toBe("inactive");
  // And a paid invoice that arrives afterwards grants nothing.
  await deliver(
    stripeInvoiceEvent({
      eventId: "evt_rv_late",
      invoiceId: "in_rev_late",
      customerId: customer,
      subscriptionId: "sub_rev",
      reason: "subscription_cycle",
    }),
  );
  expect(await buckets(org)).toEqual([0, usd(7)]);
});

it("leaves a newer cycle's credits alone when an older payment is refunded", async () => {
  const { org, customer } = await seed("plan-reversal-old");
  stripeKnows(stripeSubscription({ id: "sub_old", customerId: customer }));
  for (const [event, invoice, reason] of [
    ["evt_ro1", "in_ro1", "subscription_create"],
    ["evt_ro2", "in_ro2", "subscription_cycle"],
  ] as const) {
    stripeKnows(
      stripeSubscription({
        id: "sub_old",
        customerId: customer,
        periodEnd: reason === "subscription_create" ? 1_799_000_000 : 1_801_600_000,
      }),
    );
    await deliver(
      stripeInvoiceEvent({
        eventId: event,
        invoiceId: invoice,
        customerId: customer,
        subscriptionId: "sub_old",
        reason,
      }),
    );
  }
  reversing(customer, "sub_old", "in_ro1");
  await plan.reverse("pi_rev", fullCharge);
  expect(await buckets(org)).toEqual([included, 0]);
  expect((await planStatus(db, org)).status).toBe("reversed");
});

it("ignores payments that are not the plan's when asked to reverse one", async () => {
  vi.spyOn(stripe.invoicePayments, "list").mockResolvedValue({ data: [] } as never);
  expect(await plan.reverse("pi_pack", fullCharge)).toBeUndefined();
  vi.spyOn(stripe.invoicePayments, "list").mockResolvedValue({
    data: [{ invoice: "in_x", payment: { type: "payment_intent", payment_intent: "pi_x" } }],
  } as never);
  vi.spyOn(stripe.invoices, "retrieve").mockResolvedValue(
    stripeInvoiceEvent({
      eventId: "x",
      invoiceId: "in_x",
      customerId: "cus_nobody",
      subscriptionId: null,
    }).data.object as never,
  );
  expect(await plan.reverse("pi_x", fullCharge)).toBeUndefined();
  vi.spyOn(stripe.invoices, "retrieve").mockResolvedValue(
    stripeInvoiceEvent({
      eventId: "x",
      invoiceId: "in_x",
      customerId: "cus_nobody",
      subscriptionId: "sub_other",
    }).data.object as never,
  );
  vi.spyOn(stripe.subscriptions, "retrieve").mockResolvedValue(
    stripeSubscription({
      id: "sub_other",
      customerId: "cus_nobody",
      product: "other",
      priceId: "price_other",
    }) as never,
  );
  expect(await plan.reverse("pi_x", fullCharge)).toBeUndefined();
  stripeKnows(stripeSubscription({ id: "sub_other", customerId: "cus_nobody" }));
  expect(await plan.reverse("pi_x", fullCharge)).toBeUndefined();
});

it("grants nothing on a paid invoice of a subscription already refused for the UAE, in either order", async () => {
  const { org, customer } = await seed("plan-ae-order");
  stripeKnows(stripeSubscription({ id: "sub_aeo", customerId: customer, latestInvoice: "in_aeo" }));
  refundsAndCancels();
  // The Checkout session blocks first; the invoice's own address is clean.
  await deliver(
    stripePlanCheckoutEvent({
      eventId: "evt_aeo_s",
      sessionId: "cs_aeo",
      customerId: customer,
      subscriptionId: "sub_aeo",
      invoiceId: "in_aeo",
      country: "AE",
    }),
  );
  await deliver(
    stripeInvoiceEvent({
      eventId: "evt_aeo_i",
      invoiceId: "in_aeo",
      customerId: customer,
      subscriptionId: "sub_aeo",
    }),
  );
  expect(await buckets(org)).toEqual([0, 0]);
  expect(await planStatus(db, org)).toMatchObject({ state: "inactive", status: "blocked_region" });
});

it("cancels and fully refunds a second paid subscription for the same workspace, and grants nothing", async () => {
  const { org, customer } = await seed("plan-dup");
  stripeKnows(stripeSubscription({ id: "sub_first", customerId: customer }));
  await deliver(
    stripeInvoiceEvent({
      eventId: "evt_d1",
      invoiceId: "in_d1",
      customerId: customer,
      subscriptionId: "sub_first",
    }),
  );
  expect(await buckets(org)).toEqual([included, 0]);
  await spendIncluded(org, 4, "dup");

  stripeKnows(stripeSubscription({ id: "sub_second", customerId: customer }));
  const { cancel, refund } = refundsAndCancels();
  await deliver(
    stripeInvoiceEvent({
      eventId: "evt_d2",
      invoiceId: "in_d2",
      customerId: customer,
      subscriptionId: "sub_second",
    }),
  );
  // The second one's payment is refunded; the first one's credits are not wiped.
  expect(await buckets(org)).toEqual([usd(35), 0]);
  expect(cancel).toHaveBeenCalledWith(
    "sub_second",
    { invoice_now: false, prorate: false },
    { idempotencyKey: "carl-plan-duplicate-cancel:sub_second" },
  );
  expect(refund).toHaveBeenCalledWith(
    { payment_intent: "pi_first", metadata: { reason: "duplicate_plan" } },
    { idempotencyKey: "carl-plan-duplicate-refund:pi_first" },
  );
  expect(logger.error).toHaveBeenCalledWith(
    "plan_duplicate_refunded",
    expect.objectContaining({ subscriptionId: "sub_second" }),
  );
  expect((await planStatus(db, org)).state).toBe("active");
  const second = await env.DB.prepare(
    "SELECT status FROM subscriptions WHERE stripe_subscription_id = 'sub_second'",
  ).first();
  expect(second).toEqual({ status: "canceled" });
});

it("keeps one of two subscriptions that were never granted, by id, whatever order they arrive in", async () => {
  const { org, customer } = await seed("plan-dup-race");
  // Both are recorded before either invoice is handled.
  for (const id of ["sub_b", "sub_a"]) {
    await deliver(
      stripeSubscriptionEvent(
        "customer.subscription.created",
        stripeSubscription({ id, customerId: customer }),
        {
          eventId: `evt_${id}`,
          created: 100,
        },
      ),
    );
  }
  refundsAndCancels();
  stripeKnows(stripeSubscription({ id: "sub_b", customerId: customer }));
  await deliver(
    stripeInvoiceEvent({
      eventId: "evt_rb",
      invoiceId: "in_rb",
      customerId: customer,
      subscriptionId: "sub_b",
    }),
  );
  // sub_a sorts first, so it is the keeper and sub_b is the duplicate.
  expect(await buckets(org)).toEqual([0, 0]);
});

async function install(org: OrgId, team: string) {
  await env.DB.prepare(
    "INSERT INTO slack_installations (team_id, org_id, bot_user_id, bot_token_sealed, installed_by, installed_at) VALUES (?, ?, 'B1', 'sealed', 'U1', 0)",
  )
    .bind(team, org)
    .run();
  return workspaceId.parse(team);
}

it("keeps who is on their own key per workspace, and forgets it when the workspace moves org", async () => {
  const { org } = await seed("own-key-flag");
  const { org: other } = await seed("own-key-other");
  const team = await install(org, "T_FLAG_A");
  const neighbour = await install(org, "T_FLAG_B");
  const access = new HostedAccess(env.DB);
  expect(await access.ownKey(org, team)).toBe(false);
  await access.setOwnKey(org, team, true, memberId.parse("admin"), NOW);
  expect(await access.ownKey(org, team)).toBe(true);
  // One workspace's admins never switch another workspace of the organization.
  expect(await access.ownKey(org, neighbour)).toBe(false);
  // A row made for one organization means nothing once the workspace is linked to another.
  expect(await access.ownKey(other, team)).toBe(false);
  expect((await access.plan(org)).state).toBe("none");
  await access.setOwnKey(org, team, false, memberId.parse("admin"), NOW + 1);
  expect(await access.ownKey(org, team)).toBe(false);
});

it("keeps the included credits while any workspace of the org is still on Carl's credits", async () => {
  const { org, customer } = await seed("plan-own-key-mixed", 5);
  const first = await install(org, "T_MIXED_A");
  const second = await install(org, "T_MIXED_B");
  const access = new HostedAccess(env.DB);
  const admin = memberId.parse("admin");
  const month = 30 * 24 * 60 * 60;
  const start = NOW / 1_000 + 5 * 24 * 60 * 60;
  const renew = (n: number) => {
    stripeKnows(
      stripeSubscription({ id: "sub_mixed", customerId: customer, periodEnd: start + n * month }),
    );
    return deliver(
      stripeInvoiceEvent({
        eventId: `evt_mixed_${String(n)}`,
        invoiceId: `in_mixed_${String(n)}`,
        customerId: customer,
        subscriptionId: "sub_mixed",
      }),
    );
  };
  await renew(0);
  await access.setOwnKey(org, first, true, admin, NOW);
  // The second workspace still runs on Carl's AI, so the org keeps its credits.
  await renew(1);
  expect(await buckets(org)).toEqual([included, usd(5)]);
  // Once every workspace is on its own key, the next cycle grants nothing.
  await access.setOwnKey(org, second, true, admin, NOW);
  await renew(2);
  expect(await buckets(org)).toEqual([0, usd(5)]);
  // One workspace moving back grants this cycle's credits at once.
  await access.setOwnKey(org, second, false, admin, NOW);
  expect(await buckets(org)).toEqual([included, usd(5)]);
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
  // Stripe moves the period on at every renewal.
  stripeKnows(
    stripeSubscription({ id: "sub_renew", customerId: customer, periodEnd: 1_801_600_000 }),
  );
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
  payments.mockClear();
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
  vi.spyOn(stripe.customers, "retrieve").mockResolvedValue({
    id: "cus",
    address: { country: "DE" },
  } as never);
  const create = vi.spyOn(stripe.checkout.sessions, "create").mockResolvedValue({
    id: "cs_plan",
    url: "https://checkout.stripe.com/c/pay/cs_plan",
  } as never);
  vi.spyOn(stripe.subscriptions, "list").mockResolvedValue({ data: [] } as never);
  const result = await createPlanCheckout(stripe, db, { ...checkout, orgId: org }, () => NOW);
  expect(result).toEqual({ kind: "created", url: "https://checkout.stripe.com/c/pay/cs_plan" });
  const metadata = { org_id: org, product: "carl", ip_country: "US" };
  expect(create).toHaveBeenCalledWith(
    {
      mode: "subscription",
      line_items: [{ price: "price_plan", quantity: 1 }],
      client_reference_id: org,
      customer: "cus_plan_checkout",
      adaptive_pricing: { enabled: false },
      billing_address_collection: "required",
      customer_update: { address: "auto" },
      subscription_data: { metadata },
      metadata,
      success_url: checkout.successUrl,
      cancel_url: checkout.cancelUrl,
    },
    // One session per workspace within a minute: a double click or a second tab shares it.
    { idempotencyKey: `carl-plan-checkout:${org}:${String(Math.floor(NOW / 60_000))}` },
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

it("refuses a second Checkout while Stripe already holds a plan for the customer", async () => {
  const { org } = await seed("plan-checkout-held");
  vi.spyOn(stripe.customers, "retrieve").mockResolvedValue({ id: "cus", address: null } as never);
  const create = vi.spyOn(stripe.checkout.sessions, "create").mockResolvedValue({
    id: "cs_held",
    url: "https://checkout.stripe.com/c/pay/cs_held",
  } as never);
  const list = vi.spyOn(stripe.subscriptions, "list");
  // Our database has not heard of it yet, but Stripe has.
  for (const status of ["active", "trialing", "past_due", "incomplete"]) {
    list.mockResolvedValueOnce({ data: [{ status }] } as never);
    expect(await createPlanCheckout(stripe, db, { ...checkout, orgId: org })).toEqual({
      kind: "already_active",
    });
  }
  expect(create).not.toHaveBeenCalled();
  // Ended subscriptions do not hold the plan.
  list.mockResolvedValueOnce({
    data: [{ status: "canceled" }, { status: "incomplete_expired" }],
  } as never);
  expect(await createPlanCheckout(stripe, db, { ...checkout, orgId: org })).toMatchObject({
    kind: "created",
  });
  expect(list).toHaveBeenCalledWith({ customer: checkout.customerId, status: "all", limit: 20 });
});

it("opens the portal with the configuration that only allows cancelling at period end", async () => {
  const create = vi.spyOn(stripe.billingPortal.sessions, "create").mockResolvedValue({
    url: "https://billing.stripe.com/p/session/x",
  } as never);
  await createPlanPortal(stripe, "cus_p", "https://example.test/app", "bpc_cancel_only");
  expect(create).toHaveBeenCalledWith({
    customer: "cus_p",
    return_url: "https://example.test/app",
    configuration: "bpc_cancel_only",
  });
  await createPlanPortal(stripe, "cus_p", "https://example.test/app");
  expect(create).toHaveBeenLastCalledWith({
    customer: "cus_p",
    return_url: "https://example.test/app",
  });
});

const charge = {
  object: "charge",
  id: "ch_plan",
  amount: 3_900,
  amount_refunded: 3_900,
  currency: "usd",
  payment_intent: "pi_rev",
};

it.each([
  ["a tagged plan payment", { product: "carl", org_id: "plan-rev-tagged", purpose: "plan" }],
  ["a plan payment Stripe left untagged", {}],
])(
  "takes the plan's credits back and stops auto top-up on a refund of %s",
  async (_name, metadata) => {
    const name = "org_id" in metadata ? metadata.org_id : "plan-rev-untagged";
    const { org, customer } = await seed(name, 3);
    stripeKnows(stripeSubscription({ id: `sub_${name}`, customerId: customer }));
    await deliver(
      stripeInvoiceEvent({
        eventId: `evt_${name}`,
        invoiceId: `in_${name}`,
        customerId: customer,
        subscriptionId: `sub_${name}`,
      }),
    );
    reversing(customer, `sub_${name}`, `in_${name}`);
    vi.spyOn(stripe.paymentIntents, "retrieve").mockResolvedValue({
      id: "pi_rev",
      metadata,
    } as never);
    const stopAutoTopUp = vi.fn(() => Promise.resolve());
    const reversals = new PaymentReversals({
      stripe,
      d1: env.DB,
      ledger,
      stopAutoTopUp,
      logger,
      plan,
    });
    await reversals.handle("charge.refunded", charge);
    expect(await buckets(org)).toEqual([0, usd(3)]);
    expect(stopAutoTopUp).toHaveBeenCalledWith(org, "payment_reversed");
    expect((await planStatus(db, org)).status).toBe("reversed");

    // A dispute on the same payment is handled the same way and takes nothing twice.
    vi.spyOn(stripe.charges, "retrieve").mockResolvedValue(charge as never);
    await reversals.handle("charge.dispute.created", {
      object: "dispute",
      amount: 3_900,
      currency: "usd",
      charge: "ch_plan",
    });
    expect(await buckets(org)).toEqual([0, usd(3)]);
  },
);

it("does not treat another product's payment as the plan's", async () => {
  vi.spyOn(stripe.paymentIntents, "retrieve").mockResolvedValue({
    id: "pi_rev",
    metadata: { product: "other" },
  } as never);
  vi.spyOn(stripe.invoicePayments, "list").mockResolvedValue({ data: [] } as never);
  const stopAutoTopUp = vi.fn(() => Promise.resolve());
  const reversals = new PaymentReversals({
    stripe,
    d1: env.DB,
    ledger,
    stopAutoTopUp,
    logger,
    plan,
  });
  await reversals.handle("charge.refunded", charge);
  expect(stopAutoTopUp).not.toHaveBeenCalled();
});

it("reports each fulfilled paid invoice to analytics with its amount", async () => {
  const onPaid = vi.fn(() => Promise.resolve());
  const reported = new PlanBilling({
    stripe,
    db,
    ledger,
    logger,
    planPriceId: "price_plan",
    now: () => NOW,
    onPaid,
  });
  const { org, customer } = await seed("plan-reported");
  stripeKnows(stripeSubscription({ id: "sub_reported", customerId: customer }));
  const event = stripeInvoiceEvent({
    eventId: "evt_reported",
    invoiceId: "in_reported",
    customerId: customer,
    subscriptionId: "sub_reported",
  });
  await reported.handle(
    { id: event.id, type: event.type, created: event.created },
    event.data.object,
  );
  expect(onPaid).toHaveBeenCalledExactlyOnceWith(org, {
    invoiceId: "in_reported",
    amountCents: 3_900,
  });
});

it("reports nothing for a free or non-USD paid invoice, and USD when the currency is missing", async () => {
  const onPaid = vi.fn(() => Promise.resolve());
  const reported = new PlanBilling({
    stripe,
    db,
    ledger,
    logger,
    planPriceId: "price_plan",
    now: () => NOW,
    onPaid,
  });
  const cases = [
    { name: "plan-free", paid: { amount_paid: 0 }, calls: 0 },
    { name: "plan-eur", paid: { currency: "eur" }, calls: 0 },
    { name: "plan-nocur", paid: { currency: null }, calls: 1 },
  ];
  for (const { name, paid, calls } of cases) {
    onPaid.mockClear();
    const { customer } = await seed(name);
    stripeKnows(stripeSubscription({ id: `sub_${name}`, customerId: customer }));
    const event = stripeInvoiceEvent({
      eventId: `evt_${name}`,
      invoiceId: `in_${name}`,
      customerId: customer,
      subscriptionId: `sub_${name}`,
    });
    await reported.handle(
      { id: event.id, type: event.type, created: event.created },
      { ...event.data.object, ...paid },
    );
    expect(onPaid).toHaveBeenCalledTimes(calls);
  }
});
