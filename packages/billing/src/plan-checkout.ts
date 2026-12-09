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
}

export type PlanCheckoutResult = CheckoutResult | { readonly kind: "already_active" };

const checkoutUrl = z.url({ protocol: /^https$/ });
const tags = z.record(z.string(), z.string()).nullish();
const stripeSubscriptions = z.object({
  data: z.array(
    z.object({
      status: z.string(),
      metadata: tags,
      items: z
        .object({ data: z.array(z.object({ price: z.object({ id: z.string() }).nullish() })) })
        .nullish(),
    }),
  ),
});
const openSessions = z.object({
  data: z.array(
    z.object({
      id: z.string().min(1),
      mode: z.string().nullish(),
      url: z.string().nullish(),
      metadata: tags,
    }),
  ),
});

/** Stripe statuses of a subscription that still bills: a second one would double-charge. */
const LIVE_STATUSES: readonly string[] = ["active", "trialing", "past_due"];

/**
 * Asks Stripe, not only the database: the `subscriptions` table learns of a plan only once its
 * webhook arrives, so a second click before then must still find the first one. Returns the URL
 * of a plan Checkout that is still open, so a repeated click resumes it instead of starting another.
 */
async function existingPlan(
  stripe: Stripe,
  customerId: string,
  priceId: string,
): Promise<
  { readonly kind: "active" } | { readonly kind: "open"; readonly url: string } | undefined
> {
  const subscriptions = stripeSubscriptions.parse(
    await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 100 }),
  );
  const live = subscriptions.data.some(
    (sub) =>
      LIVE_STATUSES.includes(sub.status) &&
      (sub.metadata?.product === STRIPE_PRODUCT_TAG ||
        Boolean(sub.items?.data.some((item) => item.price?.id === priceId))),
  );
  if (live) return { kind: "active" };
  const sessions = openSessions.parse(
    await stripe.checkout.sessions.list({ customer: customerId, status: "open", limit: 100 }),
  );
  const open = sessions.data.find(
    (session) =>
      session.mode === "subscription" && session.metadata?.product === STRIPE_PRODUCT_TAG,
  );
  const url = checkoutUrl.safeParse(open?.url);
  return url.success ? { kind: "open", url: url.data } : undefined;
}

/**
 * Subscription Checkout for the hosted plan. Guarded like the credit Checkout: a blocked IP or
 * billing country is refused before any session exists and every attempt is logged. A billing
 * address only seen inside Checkout is caught by the webhook, which cancels and refunds.
 */
export async function createPlanCheckout(
  stripe: Stripe,
  db: ReturnType<typeof createDb>,
  { orgId, customerId, priceId, successUrl, cancelUrl, ipCountry }: PlanCheckout,
  now: () => number = Date.now,
): Promise<PlanCheckoutResult> {
  if ((await planStatus(db, orgId)).state === "active") return { kind: "already_active" };
  const screened = await screenCheckout(
    stripe,
    db,
    { orgId, customerId, ipCountry, kind: "plan", amount: PLAN_PRICE },
    now,
  );
  if (screened.kind === "blocked") return screened;
  const existing = await existingPlan(stripe, customerId, priceId);
  if (existing?.kind === "active") return { kind: "already_active" };
  if (existing?.kind === "open") return { kind: "created", url: existing.url };

  const metadata = {
    org_id: orgId,
    product: STRIPE_PRODUCT_TAG,
    ip_country: screened.country,
  };
  const session = await stripe.checkout.sessions.create(
    {
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      client_reference_id: orgId,
      customer: customerId,
      billing_address_collection: "required",
      customer_update: { address: "auto" },
      subscription_data: { metadata },
      metadata,
      success_url: successUrl,
      cancel_url: cancelUrl,
    },
    { idempotencyKey: crypto.randomUUID() },
  );
  return recordSession(session, screened);
}

/** Stripe's hosted page where a customer updates the card or cancels (works to period end). */
export async function createPlanPortal(
  stripe: Stripe,
  customerId: string,
  returnUrl: string,
): Promise<string> {
  const session = await stripe.billingPortal.sessions.create({
    customer: customerId,
    return_url: returnUrl,
  });
  const url = checkoutUrl.safeParse(session.url);
  if (!url.success) throw new UpstreamError("Stripe did not return a portal URL");
  return url.data;
}
