import { PLAN_INCLUDED_CREDITS } from "@carl/config";
import { memberId, orgId, usd, workspaceId } from "@carl/core";
import type { OrgId } from "@carl/core";
import { createDb } from "@carl/db";
import {
  signStripeWebhook,
  stripeInvoiceEvent,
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
  handleStripeWebhook,
  planStatus,
} from "../src/index.js";

/** The workspace whose admins flip the own-key switch for `org` in these tests. */
const teamOf = (org: OrgId) => workspaceId.parse(`T_${org}`);

// Round 2 of the billing bug hunt: once-per-period grants, one plan per workspace, Carl's own
// refunds, partial refunds and won disputes.
const stripe = new Stripe("sk_test_fixture", { httpClient: Stripe.createFetchHttpClient() });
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
const day = 24 * 60 * 60;
const included = PLAN_INCLUDED_CREDITS;

afterEach(() => {
  vi.restoreAllMocks();
  logger.error.mockClear();
});

async function deliver(event: object) {
  const request = await signStripeWebhook("https://x.test/w", event, "whsec_fixture");
  const response = await handleStripeWebhook(request, {
    stripe,
    webhookSecret: "whsec_fixture",
    credit: () => Promise.resolve(),
    plan,
    logger,
  });
  expect(response.status).toBe(200);
}

async function seed(name: string) {
  const org = orgId.parse(name);
  await env.DB.prepare("INSERT INTO orgs (id, created_at, stripe_customer_id) VALUES (?, 0, ?)")
    .bind(org, `cus_${name}`)
    .run();
  return { org, customer: `cus_${name}` };
}

const buckets = async (org: OrgId) => {
  const { included: i, purchased } = await ledger.balances(org);
  return [i, purchased];
};

/** Stripe answers with these subscriptions and pays every invoice with `pi_<invoice>`. */
function stripeKnows(subs: Record<string, object>) {
  vi.spyOn(stripe.subscriptions, "retrieve").mockImplementation(((id: string) =>
    Promise.resolve(subs[id])) as never);
  vi.spyOn(stripe.invoicePayments, "list").mockImplementation(((query: { invoice?: string }) =>
    Promise.resolve({
      data: [
        {
          invoice: query.invoice,
          payment: { type: "payment_intent", payment_intent: `pi_${String(query.invoice)}` },
        },
      ],
    })) as never);
  vi.spyOn(stripe.paymentIntents, "update").mockResolvedValue({} as never);
  vi.spyOn(stripe.customers, "retrieve").mockResolvedValue({ id: "cus", address: null } as never);
}

const paid = (name: string, invoice: string, sub: string, reason = "subscription_create") =>
  stripeInvoiceEvent({
    eventId: `evt_${invoice}`,
    invoiceId: invoice,
    customerId: `cus_${name}`,
    subscriptionId: sub,
    reason,
  });

const rows = (org: OrgId) =>
  env.DB.prepare(
    "SELECT stripe_subscription_id AS id, status FROM subscriptions WHERE org_id = ? ORDER BY id",
  )
    .bind(org)
    .all();

it("A: flipping the AI mode before the renewal invoice is paid never grants a second $39", async () => {
  const { org, customer } = await seed("r2a");
  const access = new HostedAccess(env.DB);
  const admin = memberId.parse("admin");
  const p1 = NOW / 1000 + 5 * day;
  const p2 = p1 + 30 * day;
  stripeKnows({ sub_a: stripeSubscription({ id: "sub_a", customerId: customer, periodEnd: p1 }) });
  await deliver(paid("r2a", "in_1", "sub_a"));
  expect(await buckets(org)).toEqual([included, 0]);
  // Stripe rolls the period about an hour before the renewal invoice is paid.
  await deliver(
    stripeSubscriptionEvent(
      "customer.subscription.updated",
      stripeSubscription({ id: "sub_a", customerId: customer, periodEnd: p2 }),
      { eventId: "e2", created: 2 },
    ),
  );
  await access.setOwnKey(org, teamOf(org), true, admin, NOW);
  await access.setOwnKey(org, teamOf(org), false, admin, NOW);
  expect(await buckets(org)).toEqual([included, 0]);
  stripeKnows({ sub_a: stripeSubscription({ id: "sub_a", customerId: customer, periodEnd: p2 }) });
  await deliver(paid("r2a", "in_2", "sub_a", "subscription_cycle"));
  expect(await buckets(org)).toEqual([included, 0]);
});

it("A: a period's $39 is granted once across the invoice and the mid-cycle switch, however often it flips", async () => {
  const { org, customer } = await seed("r2a-once");
  const access = new HostedAccess(env.DB);
  const admin = memberId.parse("admin");
  const p1 = NOW / 1000 + 5 * day;
  const sub = stripeSubscription({ id: "sub_once", customerId: customer, periodEnd: p1 });
  stripeKnows({ sub_once: sub });
  await access.setOwnKey(org, teamOf(org), true, admin, NOW);
  // The first invoice is paid on the own key: nothing lands.
  await deliver(paid("r2a-once", "in_o1", "sub_once"));
  expect(await buckets(org)).toEqual([0, 0]);
  // Switching to credits grants this period's $39 once.
  await access.setOwnKey(org, teamOf(org), false, admin, NOW);
  await access.setOwnKey(org, teamOf(org), true, admin, NOW);
  await access.setOwnKey(org, teamOf(org), false, admin, NOW);
  expect(await buckets(org)).toEqual([included, 0]);
  // A redelivered invoice changes nothing.
  await deliver(paid("r2a-once", "in_o1", "sub_once"));
  expect(await buckets(org)).toEqual([included, 0]);
  // Next period the invoice grants again (and wipes the leftover).
  stripeKnows({
    sub_once: stripeSubscription({
      id: "sub_once",
      customerId: customer,
      periodEnd: p1 + 30 * day,
    }),
  });
  await deliver(paid("r2a-once", "in_o2", "sub_once", "subscription_cycle"));
  expect(await buckets(org)).toEqual([included, 0]);
});

it("B: on own key a double checkout keeps the oldest subscription, cancels and refunds the other, grants nothing", async () => {
  const { org, customer } = await seed("r2b");
  await new HostedAccess(env.DB).setOwnKey(org, teamOf(org), true, memberId.parse("admin"), NOW);
  const cancel = vi.spyOn(stripe.subscriptions, "cancel").mockResolvedValue({} as never);
  const refund = vi.spyOn(stripe.refunds, "create").mockResolvedValue({} as never);
  // The newer subscription has the lower id: the oldest wins, not the id.
  stripeKnows({
    sub_bz: stripeSubscription({ id: "sub_bz", customerId: customer, created: 100 }),
    sub_ba: stripeSubscription({ id: "sub_ba", customerId: customer, created: 200 }),
  });
  await deliver(paid("r2b", "in_bz", "sub_bz"));
  await deliver(paid("r2b", "in_ba", "sub_ba"));
  expect(await rows(org)).toMatchObject({
    results: [
      { id: "sub_ba", status: "canceled" },
      { id: "sub_bz", status: "active" },
    ],
  });
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(cancel.mock.calls[0]?.[0]).toBe("sub_ba");
  expect(refund).toHaveBeenCalledWith(
    expect.objectContaining({ payment_intent: "pi_in_ba" }),
    expect.anything(),
  );
  expect(await buckets(org)).toEqual([0, 0]);
  expect((await planStatus(db, org)).state).toBe("active");
});

it("B: an older subscription that arrives second replaces the newer one that got in first", async () => {
  const { org, customer } = await seed("r2b-late");
  const cancel = vi.spyOn(stripe.subscriptions, "cancel").mockResolvedValue({} as never);
  const refund = vi.spyOn(stripe.refunds, "create").mockResolvedValue({} as never);
  stripeKnows({
    sub_new: stripeSubscription({
      id: "sub_new",
      customerId: customer,
      created: 300,
      latestInvoice: "in_new",
    }),
    sub_old: stripeSubscription({ id: "sub_old", customerId: customer, created: 100 }),
  });
  await deliver(paid("r2b-late", "in_new", "sub_new"));
  expect(await buckets(org)).toEqual([included, 0]);
  await deliver(paid("r2b-late", "in_old", "sub_old"));
  expect(await rows(org)).toMatchObject({
    results: [
      { id: "sub_new", status: "canceled" },
      { id: "sub_old", status: "active" },
    ],
  });
  expect(cancel.mock.calls.map(([id]) => id)).toEqual(["sub_new"]);
  expect(refund).toHaveBeenCalledWith(
    expect.objectContaining({ payment_intent: "pi_in_new" }),
    expect.anything(),
  );
  // One plan, one $39.
  expect(await buckets(org)).toEqual([included, 0]);
});

const refundedCharge = (cents: number) => ({
  object: "charge",
  id: "ch_x",
  amount: 3_900,
  amount_refunded: cents,
  currency: "usd",
  payment_intent: "pi_x",
});

function reversals(stopAutoTopUp = vi.fn(() => Promise.resolve())) {
  return {
    stopAutoTopUp,
    handler: new PaymentReversals({ stripe, d1: env.DB, ledger, stopAutoTopUp, logger, plan }),
  };
}

/** Stripe resolves payment `pi_x` to this invoice and subscription. */
function paymentOf(name: string, invoice: string, sub: string, subs: Record<string, object>) {
  stripeKnows(subs);
  vi.spyOn(stripe.invoicePayments, "list").mockResolvedValue({
    data: [{ invoice, payment: { type: "payment_intent", payment_intent: "pi_x" } }],
  } as never);
  vi.spyOn(stripe.invoices, "retrieve").mockResolvedValue(
    paid(name, invoice, sub).data.object as never,
  );
  vi.spyOn(stripe.paymentIntents, "retrieve").mockResolvedValue({
    id: "pi_x",
    metadata: {},
  } as never);
  const cancel = vi.spyOn(stripe.subscriptions, "cancel").mockResolvedValue({} as never);
  cancel.mockClear();
  return cancel;
}

it("C: Carl's own refund of a duplicate plan stops no auto-reload, drops no hold and ends no plan", async () => {
  const { org, customer } = await seed("r2c");
  vi.spyOn(stripe.refunds, "create").mockResolvedValue({} as never);
  const subs = {
    sub_keep: stripeSubscription({ id: "sub_keep", customerId: customer, created: 100 }),
    sub_dup: stripeSubscription({ id: "sub_dup", customerId: customer, created: 200 }),
  };
  vi.spyOn(stripe.subscriptions, "cancel").mockResolvedValue({} as never);
  stripeKnows(subs);
  await deliver(paid("r2c", "in_keep", "sub_keep"));
  await deliver(paid("r2c", "in_dup", "sub_dup"));
  // A task holds included credits when the refund's event arrives.
  await ledger.append(org, {
    kind: "reserve",
    reservationId: "r-c" as never,
    memberId: "m" as never,
    taskId: "t-c" as never,
    spendKind: "model",
    priceTableVersion: "test",
    amount: usd(4),
    idempotencyKey: "reserve:c",
    createdAt: 1,
  });
  const cancel = paymentOf("r2c", "in_dup", "sub_dup", subs);
  const { stopAutoTopUp, handler } = reversals();
  await handler.handle("charge.refunded", refundedCharge(3_900));
  expect(stopAutoTopUp).not.toHaveBeenCalled();
  expect(cancel).not.toHaveBeenCalled();
  expect((await planStatus(db, org)).state).toBe("active");
  const reversed = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM subscriptions WHERE org_id = ? AND reversed_at IS NOT NULL",
  )
    .bind(org)
    .first();
  expect(reversed).toEqual({ n: 0 });
  // The hold keeps its included credits: settling it at zero returns them all.
  await ledger.append(org, {
    kind: "release",
    reservationId: "r-c" as never,
    memberId: "m" as never,
    taskId: "t-c" as never,
    spendKind: "model",
    priceTableVersion: "test",
    amount: usd(0),
    idempotencyKey: "release:c",
    createdAt: 2,
  });
  expect(await buckets(org)).toEqual([included, 0]);
});

it("E: a partial refund takes only its share of the included credits and keeps the plan", async () => {
  const { org, customer } = await seed("r2e");
  const subs = { sub_e: stripeSubscription({ id: "sub_e", customerId: customer }) };
  stripeKnows(subs);
  await deliver(paid("r2e", "in_e", "sub_e"));
  const cancel = paymentOf("r2e", "in_e", "sub_e", subs);
  const { stopAutoTopUp, handler } = reversals();
  // $5 of $39 back: $5 of credits go.
  await handler.handle("charge.refunded", refundedCharge(500));
  expect(await buckets(org)).toEqual([usd(34), 0]);
  // A replay, then a second partial refund (the charge reports the running total): $5 more.
  await handler.handle("charge.refunded", refundedCharge(500));
  await handler.handle("charge.refunded", refundedCharge(1_000));
  expect(await buckets(org)).toEqual([usd(29), 0]);
  expect(cancel).not.toHaveBeenCalled();
  expect(stopAutoTopUp).not.toHaveBeenCalled();
  expect((await planStatus(db, org)).state).toBe("active");
  // Refunding the rest ends the plan.
  await handler.handle("charge.refunded", refundedCharge(3_900));
  expect(await buckets(org)).toEqual([0, 0]);
  expect((await planStatus(db, org)).status).toBe("reversed");
  expect(stopAutoTopUp).toHaveBeenCalledWith(org, "payment_reversed");
});

it("E: a partial refund never takes more included credits than are left", async () => {
  const { org, customer } = await seed("r2e-spent");
  const subs = { sub_s: stripeSubscription({ id: "sub_s", customerId: customer }) };
  stripeKnows(subs);
  await deliver(paid("r2e-spent", "in_s", "sub_s"));
  await ledger.append(org, {
    kind: "reserve",
    reservationId: "r-s" as never,
    memberId: "m" as never,
    taskId: "t-s" as never,
    spendKind: "model",
    priceTableVersion: "test",
    amount: usd(37),
    idempotencyKey: "reserve:s",
    createdAt: 1,
  });
  paymentOf("r2e-spent", "in_s", "sub_s", subs);
  await reversals().handler.handle("charge.refunded", refundedCharge(1_000));
  expect(await buckets(org)).toEqual([0, 0]);
});

it("E: a won dispute gives back the plan and the credits that were taken", async () => {
  const { org, customer } = await seed("r2e-won");
  const subs = {
    sub_w: stripeSubscription({
      id: "sub_w",
      customerId: customer,
      periodEnd: NOW / 1000 + 9 * day,
    }),
  };
  stripeKnows(subs);
  await deliver(paid("r2e-won", "in_w", "sub_w"));
  paymentOf("r2e-won", "in_w", "sub_w", subs);
  const { handler } = reversals();
  const intactCharge = refundedCharge(0);
  vi.spyOn(stripe.charges, "retrieve").mockResolvedValue(intactCharge as never);
  const dispute = (status: string) => ({
    object: "dispute",
    amount: 3_900,
    currency: "usd",
    charge: "ch_x",
    status,
  });
  await handler.handle("charge.dispute.created", dispute("needs_response"));
  expect(await buckets(org)).toEqual([0, 0]);
  expect((await planStatus(db, org)).state).toBe("inactive");
  // Lost: nothing changes.
  await handler.handle("charge.dispute.closed", dispute("lost"));
  expect((await planStatus(db, org)).state).toBe("inactive");
  // Won: the plan works to the end of the paid period and the $39 is back, once.
  await handler.handle("charge.dispute.closed", dispute("won"));
  await handler.handle("charge.dispute.closed", dispute("won"));
  expect(await buckets(org)).toEqual([included, 0]);
  expect(await planStatus(db, org)).toMatchObject({ state: "active", status: "active" });
});

it("E: a won dispute on a payment that was also refunded restores nothing", async () => {
  const { org, customer } = await seed("r2e-refunded");
  const subs = { sub_r: stripeSubscription({ id: "sub_r", customerId: customer }) };
  stripeKnows(subs);
  await deliver(paid("r2e-refunded", "in_r", "sub_r"));
  paymentOf("r2e-refunded", "in_r", "sub_r", subs);
  const { handler } = reversals();
  await handler.handle("charge.refunded", refundedCharge(3_900));
  vi.spyOn(stripe.charges, "retrieve").mockResolvedValue(refundedCharge(3_900) as never);
  await handler.handle("charge.dispute.closed", {
    object: "dispute",
    amount: 3_900,
    currency: "usd",
    charge: "ch_x",
    status: "won",
  });
  expect(await buckets(org)).toEqual([0, 0]);
  expect((await planStatus(db, org)).state).toBe("inactive");
});
