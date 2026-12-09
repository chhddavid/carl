import { PLAN_INCLUDED_CREDITS } from "@carl/config";
import { microUsd, orgId } from "@carl/core";
import type { Logger, OrgId } from "@carl/core";
import { orgs, subscriptions } from "@carl/db";
import type { createDb } from "@carl/db";
import { and, eq, ne, sql } from "drizzle-orm";
import Stripe from "stripe";
import { z } from "zod";
import { STRIPE_PRODUCT_TAG, stripeCustomerDetails } from "./checkout.js";
import { isBlockedCheckoutCountry, normalizeCountryCode } from "./country.js";
import type { D1LedgerRepository } from "./d1-ledger.js";
import { ownKeyEnabled } from "./own-key.js";

/** Stripe events that carry the plan's state. Checkout sessions are routed by the webhook. */
export const PLAN_WEBHOOK_EVENTS = [
  "invoice.paid",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
] as const;

export interface PlanEvent {
  readonly id: string;
  readonly type: string;
  /** Stripe's event time in epoch seconds. */
  readonly created: number;
}

interface PlanDeps {
  readonly stripe: Stripe;
  readonly db: ReturnType<typeof createDb>;
  readonly ledger: Pick<D1LedgerRepository, "renewIncluded" | "clawbackIncluded">;
  readonly logger: Pick<Logger, "error">;
  /** The plan's Stripe Price, when configured. Checked next to the product tag. */
  readonly planPriceId?: string | undefined;
  readonly now?: () => number;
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
    if (row?.blockedCountry || row?.reversedAt) return;
    if (paid.billing_reason === "subscription_create" && (await this.isDuplicate(org, sub.id))) {
      await this.refuseDuplicate(org, sub, paid.id, event);
      return;
    }
    // Wipes what is left of the last cycle, then grants the plan's credits. Keyed by invoice.
    // A workspace on its own key gets none: the plan is the whole fee and its AI bill is its own.
    // Switching to credits mid-cycle grants the cycle's credits then (see HostedAccess).
    const grant = (await ownKeyEnabled(this.deps.db, org)) ? microUsd(0) : PLAN_INCLUDED_CREDITS;
    await this.deps.ledger.renewIncluded(org, {
      eventId: event.id,
      invoiceId: paid.id,
      amount: grant,
      createdAt: this.now(),
    });
    if (grant > 0) {
      await this.deps.db
        .update(subscriptions)
        .set({ creditedPeriodEnd: periodEnd(sub) })
        .where(eq(subscriptions.stripeSubscriptionId, sub.id))
        .run();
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

  // Another working subscription of the organization already holds the plan: the one that was
  // granted first stays, and by id when neither was granted yet.
  private async isDuplicate(org: OrgId, subscriptionId: string): Promise<boolean> {
    const others = await this.deps.db
      .select()
      .from(subscriptions)
      .where(
        and(eq(subscriptions.orgId, org), ne(subscriptions.stripeSubscriptionId, subscriptionId)),
      )
      .all();
    return others
      .filter(
        (other) =>
          !other.blockedCountry &&
          !other.reversedAt &&
          ["active", "trialing", "past_due"].includes(other.status),
      )
      .some(
        (other) => other.creditedPeriodEnd !== null || other.stripeSubscriptionId < subscriptionId,
      );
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
    await this.deps.db
      .update(subscriptions)
      .set({ status: "canceled", updatedAt: this.now() })
      .where(eq(subscriptions.stripeSubscriptionId, sub.id))
      .run();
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
   * A refund or dispute on a plan payment. Takes back what is left of that cycle's included
   * credits (never below zero), ends the plan and cancels the subscription so nothing more is
   * billed. Returns the organization, or undefined when the payment is not a plan payment.
   */
  async reverse(paymentIntentId: string): Promise<OrgId | undefined> {
    const invoicePaid = await this.invoiceOf(paymentIntentId);
    if (!invoicePaid) return undefined;
    const subscriptionId =
      invoicePaid.parent?.subscription_details?.subscription ?? invoicePaid.subscription;
    if (!subscriptionId) return undefined;
    const sub = await this.retrieve(subscriptionId);
    if (!this.isOurs(sub)) return undefined;
    const org = await this.orgFor(sub.customer);
    if (!org) return undefined;
    const now = this.now();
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
    const row = await this.deps.db
      .select({ id: orgs.id })
      .from(orgs)
      .where(eq(orgs.stripeCustomerId, customer))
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
