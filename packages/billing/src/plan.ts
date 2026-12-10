import { PLAN_INCLUDED_CREDITS } from "@carl/config";
import { microUsd, orgId } from "@carl/core";
import type { Logger, OrgId } from "@carl/core";
import { orgs, subscriptions } from "@carl/db";
import type { createDb } from "@carl/db";
import { and, eq, ne, or, sql } from "drizzle-orm";
import Stripe from "stripe";
import { z } from "zod";
import { STRIPE_PRODUCT_TAG, stripeCustomerDetails } from "./checkout.js";
import { isBlockedCheckoutCountry, normalizeCountryCode } from "./country.js";
import type { D1LedgerRepository } from "./d1-ledger.js";
import { orgRunsOnOwnKey } from "./own-key.js";

/** Stripe events that carry the plan's state. Checkout sessions are routed by the webhook. */
export const PLAN_WEBHOOK_EVENTS = [
  "invoice.paid",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
] as const;

/** The charge a refund or dispute is about, in cents. */
export interface PlanCharge {
  readonly amountCents: number;
  readonly refundedCents: number;
  /** A dispute takes the whole payment back, whatever it was for. */
  readonly dispute: boolean;
}

export interface PlanEvent {
  readonly id: string;
  readonly type: string;
  /** Stripe's event time in epoch seconds. */
  readonly created: number;
}

interface PlanDeps {
  readonly stripe: Stripe;
  readonly db: ReturnType<typeof createDb>;
  readonly ledger: Pick<
    D1LedgerRepository,
    "renewIncluded" | "renewed" | "clawbackIncluded" | "restoreIncluded"
  >;
  readonly logger: Pick<Logger, "error">;
  /** The plan's Stripe Price, when configured. Checked next to the product tag. */
  readonly planPriceId?: string | undefined;
  readonly now?: () => number;
  /** A verified, fulfilled paid invoice of the plan (the first and every renewal). Never throws. */
  readonly onPaid?: (
    orgId: OrgId,
    paid: { readonly invoiceId: string; readonly amountCents: number },
  ) => Promise<void>;
}

const stripeId = z
  .union([z.string().min(1), z.object({ id: z.string().min(1) })])
  .transform((value) => (typeof value === "string" ? value : value.id));
const tags = z.record(z.string(), z.string());

const subscription = z.object({
  id: z.string().min(1),
  object: z.literal("subscription"),
  customer: stripeId,
  status: z.enum(subscriptions.status.enumValues),
  created: z.int().nullish(),
  cancel_at_period_end: z.boolean(),
  // Newer API versions only report the period on the subscription items.
  current_period_end: z.int().nullish(),
  items: z
    .object({
      data: z.array(
        z.object({
          current_period_end: z.int().nullish(),
          price: z.object({ id: z.string() }).nullish(),
        }),
      ),
    })
    .nullish(),
  metadata: tags.nullish(),
  latest_invoice: stripeId.nullish(),
});
type StripeSubscription = z.infer<typeof subscription>;

// The first invoice of a Checkout and every renewal. Plan changes and one-off invoices have
// other reasons and never grant credits.
const GRANTING_REASONS = ["subscription_create", "subscription_cycle"];
const invoice = z.object({
  id: z.string().min(1),
  object: z.literal("invoice"),
  customer: stripeId,
  billing_reason: z.string(),
  amount_paid: z.int().nonnegative().nullish(),
  currency: z.string().nullish(),
  customer_address: z.object({ country: z.string().nullish() }).nullish(),
  // Newer API versions put the subscription under `parent`, older ones at the top.
  parent: z
    .object({ subscription_details: z.object({ subscription: stripeId }).nullish() })
    .nullish(),
  subscription: stripeId.nullish(),
});
const checkoutSession = z.object({
  id: z.string().min(1),
  object: z.literal("checkout.session"),
  customer: stripeId.nullish(),
  subscription: stripeId.nullish(),
  invoice: stripeId.nullish(),
  customer_details: z
    .object({ address: z.object({ country: z.string().nullish() }).nullish() })
    .nullish(),
});
const invoicePayments = z.object({
  data: z.array(
    z.object({
      invoice: stripeId.nullish(),
      payment: z.object({ payment_intent: stripeId.nullish() }),
    }),
  ),
});

function periodEnd(sub: StripeSubscription): number | null {
  const seconds = [
    sub.current_period_end,
    ...(sub.items?.data.map((item) => item.current_period_end) ?? []),
  ].filter((value) => typeof value === "number");
  return seconds.length ? Math.max(...seconds) * 1000 : null;
}

/**
 * Keeps the `subscriptions` table current and, on a verified paid invoice, starts the billing
 * cycle's included credits. Every write is idempotent, so Stripe may redeliver or reorder.
 */
export class PlanBilling {
  private readonly now: () => number;

  constructor(private readonly deps: PlanDeps) {
    this.now = deps.now ?? Date.now;
  }

  async handle(event: PlanEvent, object: unknown): Promise<void> {
    switch (event.type) {
      case "invoice.paid":
        return this.invoicePaid(event, object);
      case "checkout.session.completed":
        return this.checkoutCompleted(event, object);
      default:
        return this.subscriptionChanged(event, object);
    }
  }

  private async subscriptionChanged(event: PlanEvent, object: unknown): Promise<void> {
    const parsed = subscription.safeParse(object);
    if (!parsed.success) {
      this.invalid(event);
      return;
    }
    const org = await this.orgFor(parsed.data.customer);
    if (!org || !this.isOurs(parsed.data)) return;
    const status = event.type === "customer.subscription.deleted" ? "canceled" : parsed.data.status;
    await this.record(org, { ...parsed.data, status }, event.created);
  }

  private async invoicePaid(event: PlanEvent, object: unknown): Promise<void> {
    const parsed = invoice.safeParse(object);
    if (!parsed.success) {
      this.invalid(event);
      return;
    }
    const paid = parsed.data;
    const subscriptionId = paid.parent?.subscription_details?.subscription ?? paid.subscription;
    if (!subscriptionId || !GRANTING_REASONS.includes(paid.billing_reason)) return;
    const org = await this.orgFor(paid.customer);
    if (!org) return;
    const sub = await this.retrieve(subscriptionId);
    if (!this.isOurs(sub)) return;

    // The address on the invoice, else the one Stripe keeps for the customer.
    const country =
      normalizeCountryCode(paid.customer_address?.country) ??
      (await stripeCustomerDetails(this.deps.stripe, paid.customer)).country;
    if (isBlockedCheckoutCountry(country)) {
      await this.block(org, sub, paid.id, country, event);
      return;
    }
    await this.record(org, sub, event.created);
    // A subscription that was refused or reversed never earns credits, whatever order Stripe's
    // events arrive in.
    const row = await this.row(sub.id);
    if (row?.blockedCountry || row?.reversedAt || row?.refusedAt) return;
    if (paid.billing_reason === "subscription_create" && (await this.keepOldest(org, sub, event))) {
      await this.refuseDuplicate(org, sub, paid.id, event);
      return;
    }
    const end = periodEnd(sub);
    // An org whose workspaces all run on their own key gets none: the plan is the whole fee and
    // its AI bill is its own. One workspace still on credits keeps them for the org.
    // Switching to credits mid-cycle grants the cycle's credits then (see HostedAccess).
    const grant = (await orgRunsOnOwnKey(this.deps.db, org)) ? microUsd(0) : PLAN_INCLUDED_CREDITS;
    // A redelivered invoice changes nothing, even after the subscription moved to a later
    // period. A period's credits are granted once, whichever path gets there first.
    const done =
      (await this.deps.ledger.renewed(org, paid.id)) ||
      (grant > 0 && end !== null && row?.creditedPeriodEnd === end);
    if (!done) {
      // Recorded first, so a retry after a crash finds the bookkeeping in place. The invoice is
      // in for this period even when it grants nothing.
      await this.deps.db
        .update(subscriptions)
        .set({ paidPeriodEnd: end, ...(grant > 0 ? { creditedPeriodEnd: end } : {}) })
        .where(eq(subscriptions.stripeSubscriptionId, sub.id))
        .run();
      // Wipes what is left of the last cycle, then grants the plan's credits. Keyed by invoice.
      await this.deps.ledger.renewIncluded(org, {
        eventId: event.id,
        invoiceId: paid.id,
        amount: grant,
        createdAt: this.now(),
      });
    }
    if (paid.amount_paid && (paid.currency ?? "usd") === "usd") {
      await this.deps.onPaid?.(org, { invoiceId: paid.id, amountCents: paid.amount_paid });
    }
    await this.tagPayment(paid.id, org);
  }

  /**
   * Stripe does not copy subscription metadata to an invoice's payment, so the payment is tagged
   * here: a later refund or dispute is then known as the plan's. Failing to tag is logged and
   * never blocks the grant; the reversal also finds the plan through the invoice.
   */
  private async tagPayment(invoiceId: string, org: OrgId): Promise<void> {
    try {
      const paymentIntent = await this.paymentIntentOf(invoiceId);
      if (!paymentIntent) return;
      await this.deps.stripe.paymentIntents.update(paymentIntent, {
        metadata: {
          product: STRIPE_PRODUCT_TAG,
          org_id: org,
          purpose: "plan",
          invoice_id: invoiceId,
        },
      });
    } catch {
      this.deps.logger.error("plan_payment_tag_failed", { invoiceId });
    }
  }

  private async row(subscriptionId: string) {
    return this.deps.db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.stripeSubscriptionId, subscriptionId))
      .get();
  }

  // Two plans on one workspace: the oldest subscription stays whatever the billing mode, ties by
  // id. A later one is refused as it arrives; an older one that arrives later refuses the
  // working ones that got in before it. Returns whether `sub` is the one to refuse.
  private async keepOldest(
    org: OrgId,
    sub: StripeSubscription,
    event: PlanEvent,
  ): Promise<boolean> {
    const others = (
      await this.deps.db
        .select()
        .from(subscriptions)
        .where(and(eq(subscriptions.orgId, org), ne(subscriptions.stripeSubscriptionId, sub.id)))
        .all()
    ).filter(
      (other) =>
        !other.blockedCountry &&
        !other.reversedAt &&
        !other.refusedAt &&
        ["active", "trialing", "past_due"].includes(other.status),
    );
    const rank = (created: number | null | undefined, id: string) =>
      `${String(created ?? 0).padStart(15, "0")}:${id}`;
    const mine = rank(sub.created, sub.id);
    const older = others.filter(
      (other) => rank(other.stripeCreated, other.stripeSubscriptionId) < mine,
    );
    if (older.length > 0) return true;
    for (const other of others) await this.refuseExisting(org, other.stripeSubscriptionId, event);
    return false;
  }

  // A newer working plan that got in before the older one arrived: cancel it and refund its
  // first payment. Its included credits go with the next grant, which wipes the cycle's leftover.
  private async refuseExisting(
    org: OrgId,
    subscriptionId: string,
    event: PlanEvent,
  ): Promise<void> {
    const other = await this.retrieve(subscriptionId);
    await this.cancelAndRefund(other.id, other.latest_invoice ?? undefined, {
      cancelKey: `carl-plan-duplicate-cancel:${other.id}`,
      refundKey: "carl-plan-duplicate-refund",
      reason: "duplicate_plan",
    });
    await this.markRefused(other.id);
    this.deps.logger.error("plan_duplicate_refunded", {
      subscriptionId: other.id,
      org,
      event: event.id,
    });
  }

  private async markRefused(subscriptionId: string): Promise<void> {
    await this.deps.db
      .update(subscriptions)
      .set({ status: "canceled", refusedAt: this.now(), updatedAt: this.now() })
      .where(eq(subscriptions.stripeSubscriptionId, subscriptionId))
      .run();
  }

  private async refuseDuplicate(
    org: OrgId,
    sub: StripeSubscription,
    invoiceId: string,
    event: PlanEvent,
  ): Promise<void> {
    await this.cancelAndRefund(sub.id, invoiceId, {
      cancelKey: `carl-plan-duplicate-cancel:${sub.id}`,
      refundKey: "carl-plan-duplicate-refund",
      reason: "duplicate_plan",
    });
    await this.markRefused(sub.id);
    this.deps.logger.error("plan_duplicate_refunded", {
      subscriptionId: sub.id,
      org,
      event: event.id,
    });
  }

  /** Cancels without a final invoice and refunds the payment of `invoiceId` in full. */
  private async cancelAndRefund(
    subscriptionId: string,
    invoiceId: string | undefined,
    keys: { cancelKey: string; refundKey: string; reason: string; country?: string },
  ): Promise<void> {
    const { stripe } = this.deps;
    await this.ignoring("resource_missing", () =>
      stripe.subscriptions.cancel(
        subscriptionId,
        { invoice_now: false, prorate: false },
        { idempotencyKey: keys.cancelKey },
      ),
    );
    const paymentIntent = invoiceId ? await this.paymentIntentOf(invoiceId) : undefined;
    if (!paymentIntent) return;
    await this.ignoring("charge_already_refunded", () =>
      stripe.refunds.create(
        {
          payment_intent: paymentIntent,
          metadata: {
            reason: keys.reason,
            ...(keys.country === undefined ? {} : { billing_country: keys.country }),
          },
        },
        { idempotencyKey: `${keys.refundKey}:${paymentIntent}` },
      ),
    );
  }

  /**
   * A refund or dispute on a plan payment. A partial refund takes back only its share of that
   * cycle's included credits and the plan stays. A full refund or a dispute takes back what is
   * left of them (never below zero), ends the plan and cancels the subscription so nothing more
   * is billed. Returns the organization when the plan ended, and undefined when it did not or
   * when the payment is not a plan payment. Carl's own refunds (a duplicate plan, a blocked
   * country) are not a customer's reversal and change nothing.
   */
  async reverse(paymentIntentId: string, charge: PlanCharge): Promise<OrgId | undefined> {
    const found = await this.planPayment(paymentIntentId);
    if (!found) return undefined;
    const { invoicePaid, sub, org } = found;
    const row = await this.row(sub.id);
    if (row?.blockedCountry || row?.refusedAt) return undefined;
    const now = this.now();
    if (!charge.dispute && charge.refundedCents < charge.amountCents) {
      await this.deps.ledger.clawbackIncluded(org, {
        eventId: `reversal:${invoicePaid.id}:${String(charge.refundedCents)}`,
        invoiceId: invoicePaid.id,
        createdAt: now,
        share: { refunded: charge.refundedCents, total: charge.amountCents },
      });
      this.deps.logger.error("plan_payment_part_refunded", {
        subscriptionId: sub.id,
        invoiceId: invoicePaid.id,
      });
      return undefined;
    }
    await this.deps.db
      .update(subscriptions)
      .set({ reversedAt: now })
      .where(eq(subscriptions.stripeSubscriptionId, sub.id))
      .run();
    await this.deps.ledger.clawbackIncluded(org, {
      eventId: `reversal:${invoicePaid.id}`,
      invoiceId: invoicePaid.id,
      createdAt: now,
    });
    await this.ignoring("resource_missing", () =>
      this.deps.stripe.subscriptions.cancel(
        sub.id,
        { invoice_now: false, prorate: false },
        { idempotencyKey: `carl-plan-reversed-cancel:${sub.id}` },
      ),
    );
    this.deps.logger.error("plan_payment_reversed", {
      subscriptionId: sub.id,
      invoiceId: invoicePaid.id,
    });
    return org;
  }

  /**
   * A dispute on a plan payment was won: the plan works again until the end of the period that
   * was paid for, and the included credits taken back are given back. The Stripe subscription
   * was cancelled when the dispute opened, so it does not renew: the workspace subscribes again
   * after that period.
   */
  async restore(paymentIntentId: string): Promise<void> {
    const found = await this.planPayment(paymentIntentId);
    if (!found) return;
    const { invoicePaid, sub, org } = found;
    const row = await this.row(sub.id);
    if (!row?.reversedAt) return;
    const now = this.now();
    await this.deps.db
      .update(subscriptions)
      .set({
        reversedAt: null,
        ...(row.currentPeriodEnd !== null && row.currentPeriodEnd > now
          ? { status: "active" }
          : {}),
        updatedAt: now,
      })
      .where(eq(subscriptions.stripeSubscriptionId, sub.id))
      .run();
    await this.deps.ledger.restoreIncluded(org, {
      eventId: `restore:${invoicePaid.id}`,
      invoiceId: invoicePaid.id,
      createdAt: now,
    });
    this.deps.logger.error("plan_dispute_won", {
      subscriptionId: sub.id,
      invoiceId: invoicePaid.id,
    });
  }

  // The invoice, subscription and organization behind a payment, when it paid Carl's plan.
  private async planPayment(paymentIntentId: string) {
    const invoicePaid = await this.invoiceOf(paymentIntentId);
    if (!invoicePaid) return undefined;
    const subscriptionId =
      invoicePaid.parent?.subscription_details?.subscription ?? invoicePaid.subscription;
    if (!subscriptionId) return undefined;
    const sub = await this.retrieve(subscriptionId);
    if (!this.isOurs(sub)) return undefined;
    const org = await this.orgFor(sub.customer);
    return org && { invoicePaid, sub, org };
  }

  private async invoiceOf(paymentIntentId: string) {
    const found = invoicePayments.parse(
      await this.deps.stripe.invoicePayments.list({
        payment: { type: "payment_intent", payment_intent: paymentIntentId },
        limit: 1,
      }),
    );
    const invoiceId = found.data[0]?.invoice;
    if (!invoiceId) return undefined;
    return invoice.parse(await this.deps.stripe.invoices.retrieve(invoiceId));
  }

  // A first purchase only reveals the billing address inside Checkout. The webhook may reach
  // the invoice before this event, so a blocked session also wipes any credits already granted.
  private async checkoutCompleted(event: PlanEvent, object: unknown): Promise<void> {
    const parsed = checkoutSession.safeParse(object);
    if (!parsed.success) {
      this.invalid(event);
      return;
    }
    const { customer, subscription: subscriptionId, invoice: invoiceId } = parsed.data;
    const country = normalizeCountryCode(parsed.data.customer_details?.address?.country);
    if (!customer || !subscriptionId || !isBlockedCheckoutCountry(country)) return;
    const org = await this.orgFor(customer);
    if (!org) return;
    const sub = await this.retrieve(subscriptionId);
    await this.block(org, sub, invoiceId ?? sub.latest_invoice ?? undefined, country, event);
  }

  /** Cancels without a final invoice, refunds the first payment in full, grants nothing. */
  private async block(
    org: OrgId,
    sub: StripeSubscription,
    invoiceId: string | undefined,
    country: string | null,
    event: PlanEvent,
  ): Promise<void> {
    const { db, ledger, logger } = this.deps;
    await this.record(org, sub, event.created);
    await db
      .update(subscriptions)
      .set({ blockedCountry: country })
      .where(eq(subscriptions.stripeSubscriptionId, sub.id))
      .run();
    await this.cancelAndRefund(sub.id, invoiceId, {
      cancelKey: `carl-plan-blocked-cancel:${sub.id}`,
      refundKey: "carl-plan-blocked-refund",
      reason: "blocked_billing_country",
      country: country ?? "unknown",
    });
    // Credits granted by an invoice event that came first expire with this one.
    await ledger.renewIncluded(org, {
      eventId: `blocked:${event.id}`,
      invoiceId: `blocked:${sub.id}`,
      amount: microUsd(0),
      createdAt: this.now(),
    });
    logger.error("plan_blocked_country_refunded", {
      subscriptionId: sub.id,
      country: country ?? "unknown",
    });
  }

  private async paymentIntentOf(invoiceId: string): Promise<string | undefined> {
    const payments = invoicePayments.parse(
      await this.deps.stripe.invoicePayments.list({ invoice: invoiceId, status: "paid", limit: 1 }),
    );
    return payments.data[0]?.payment.payment_intent ?? undefined;
  }

  private async ignoring<Result>(code: string, call: () => Promise<Result>): Promise<void> {
    try {
      await call();
    } catch (error) {
      if (error instanceof Stripe.errors.StripeError && error.code === code) return;
      throw error;
    }
  }

  private async retrieve(id: string): Promise<StripeSubscription> {
    return subscription.parse(await this.deps.stripe.subscriptions.retrieve(id));
  }

  /** Only subscriptions of Carl's own plan: the Stripe account is shared with other products. */
  private isOurs(sub: StripeSubscription): boolean {
    const { planPriceId } = this.deps;
    return (
      sub.metadata?.product === STRIPE_PRODUCT_TAG ||
      (planPriceId !== undefined &&
        Boolean(sub.items?.data.some((item) => item.price?.id === planPriceId)))
    );
  }

  private async orgFor(customer: string): Promise<OrgId | undefined> {
    // The customer is on the credits account, or on the plan's own account when it is split.
    const row = await this.deps.db
      .select({ id: orgs.id })
      .from(orgs)
      .where(or(eq(orgs.stripeCustomerId, customer), eq(orgs.planStripeCustomerId, customer)))
      .get();
    return row && orgId.parse(row.id);
  }

  // The newest Stripe event wins, so a redelivered or reordered event cannot roll back a status.
  private async record(org: OrgId, sub: StripeSubscription, created: number): Promise<void> {
    const values = {
      stripeSubscriptionId: sub.id,
      orgId: org,
      stripeCustomerId: sub.customer,
      status: sub.status,
      currentPeriodEnd: periodEnd(sub),
      cancelAtPeriodEnd: sub.cancel_at_period_end,
      stripeCreated: sub.created ?? null,
      eventCreated: created,
      updatedAt: this.now(),
    };
    await this.deps.db
      .insert(subscriptions)
      .values(values)
      .onConflictDoUpdate({
        target: subscriptions.stripeSubscriptionId,
        set: {
          stripeCustomerId: values.stripeCustomerId,
          status: values.status,
          currentPeriodEnd: values.currentPeriodEnd,
          cancelAtPeriodEnd: values.cancelAtPeriodEnd,
          ...(values.stripeCreated === null ? {} : { stripeCreated: values.stripeCreated }),
          eventCreated: values.eventCreated,
          updatedAt: values.updatedAt,
        },
        setWhere: sql`excluded.event_created >= ${subscriptions.eventCreated}`,
      })
      .run();
  }

  private invalid(event: PlanEvent): void {
    // Retrying cannot fix a payload we cannot read, so it is logged and acknowledged.
    this.deps.logger.error("plan_event_invalid", { eventId: event.id, type: event.type });
  }
}
