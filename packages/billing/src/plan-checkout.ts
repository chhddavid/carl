import { PLAN_PRICE } from "@carl/config";
import { UpstreamError } from "@carl/core";
import type { OrgId } from "@carl/core";
import type { createDb } from "@carl/db";
import type Stripe from "stripe";
import { z } from "zod";
import { STRIPE_PRODUCT_TAG, recordSession, screenCheckout } from "./checkout.js";
import type { CheckoutResult } from "./checkout.js";
import { planStatus } from "./plan-status.js";

interface PlanCheckout {
  readonly orgId: OrgId;
  readonly customerId: string;
  /** The monthly plan's Stripe Price, from config. */
  readonly priceId: string;
  readonly successUrl: string;
  readonly cancelUrl: string;
  readonly ipCountry: string | null;
  readonly billingCountry?: string;
}

export type PlanCheckoutResult = CheckoutResult | { readonly kind: "already_active" };

/** Subscription states that already hold the plan, or are about to. */
const HOLDING_STATUSES: readonly string[] = ["active", "trialing", "past_due", "incomplete"];
/** Clicks within this window of one another by one workspace share one Checkout session. */
const ATTEMPT_WINDOW_MS = 60_000;

const checkoutUrl = z.url({ protocol: /^https$/ });

/**
 * Subscription Checkout for the hosted plan. Guarded like the credit Checkout: a blocked IP or
 * billing country is refused before any session exists and every attempt is logged. A billing
 * address only seen inside Checkout is caught by the webhook, which cancels and refunds.
 */
export async function createPlanCheckout(
  stripe: Stripe,
  db: ReturnType<typeof createDb>,
  { orgId, customerId, priceId, successUrl, cancelUrl, ipCountry, billingCountry }: PlanCheckout,
  now: () => number = Date.now,
): Promise<PlanCheckoutResult> {
  if ((await planStatus(db, orgId)).state === "active") return { kind: "already_active" };
  const screened = await screenCheckout(
    stripe,
    db,
    {
      orgId,
      customerId,
      ipCountry,
      ...(billingCountry === undefined ? {} : { billingCountry }),
      kind: "plan",
      amount: PLAN_PRICE,
    },
    now,
  );
  if (screened.kind === "blocked") return screened;
  // Two tabs, or a subscription our database has not heard about yet: Stripe is the truth.
  const held = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 20 });
  if (held.data.some(({ status }) => HOLDING_STATUSES.includes(status))) {
    return { kind: "already_active" };
  }

  const metadata = {
    org_id: orgId,
    product: STRIPE_PRODUCT_TAG,
    ...(screened.country === null ? {} : { ip_country: screened.country }),
  };
  const session = await stripe.checkout.sessions.create(
    {
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      client_reference_id: orgId,
      customer: customerId,
      // Prices are in USD whatever the account setting says: every USD check downstream relies on it.
      adaptive_pricing: { enabled: false },
      billing_address_collection: "required",
      customer_update: { address: "auto" },
      subscription_data: { metadata },
      metadata,
      success_url: successUrl,
      cancel_url: cancelUrl,
    },
    {
      idempotencyKey: `carl-plan-checkout:${orgId}:${String(Math.floor(now() / ATTEMPT_WINDOW_MS))}`,
    },
  );
  return recordSession(session, screened);
}

/** Stripe's hosted page where a customer updates the card or cancels (works to period end). */
export async function createPlanPortal(
  stripe: Stripe,
  customerId: string,
  returnUrl: string,
  /** The portal configuration that only allows cancelling at period end (scripts/stripe-portal-config.mjs). */
  configurationId?: string,
): Promise<string> {
  const session = await stripe.billingPortal.sessions.create({
    customer: customerId,
    return_url: returnUrl,
    ...(configurationId === undefined ? {} : { configuration: configurationId }),
  });
  const url = checkoutUrl.safeParse(session.url);
  if (!url.success) throw new UpstreamError("Stripe did not return a portal URL");
  return url.data;
}
