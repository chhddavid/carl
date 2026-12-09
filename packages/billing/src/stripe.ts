import { SignatureError, microUsd, orgId } from "@carl/core";
import type { Logger, MicroUsd, OrgId } from "@carl/core";
import Stripe from "stripe";
import { z } from "zod";
import { STRIPE_PRODUCT_TAG } from "./checkout.js";
import { isBlockedCheckoutCountry, normalizeCountryCode } from "./country.js";
import { PLAN_WEBHOOK_EVENTS } from "./plan.js";
import type { PlanBilling } from "./plan.js";
import { REVERSAL_EVENTS } from "./reversal.js";
import type { ReversalEvent, WebhookScope } from "./reversal.js";

export interface StripeTopUp {
  readonly eventId: string;
  readonly sessionId: string;
  readonly amount: MicroUsd;
}

/** PaymentIntent metadata `purpose` of an off-session auto top-up. */
export const AUTO_TOP_UP_PURPOSE = "auto_top_up";

export interface AutoTopUpIntent {
  readonly id: string;
  readonly amount_received: number;
  readonly status: string;
  readonly last_payment_error?:
    | {
        readonly code?: string | null | undefined;
        readonly decline_code?: string | null | undefined;
      }
    | null
    | undefined;
  readonly metadata: { readonly org_id: OrgId; readonly charge_id: string };
}

/** Auto top-up bookkeeping the webhook drives. Credits never depend on it. */
export interface AutoTopUpEvents {
  credited(intent: AutoTopUpIntent): Promise<void>;
  failed(intent: AutoTopUpIntent): Promise<void>;
  saveCheckoutCard(orgId: OrgId, paymentIntentId: string, country: string | null): Promise<void>;
}

interface WebhookDependencies {
  readonly stripe: Stripe;
  readonly scope?: WebhookScope;
  readonly webhookSecret: string;
  readonly credit: (orgId: OrgId, payment: StripeTopUp) => Promise<void>;
  readonly autoTopUp?: AutoTopUpEvents;
  /** The hosted plan: subscription state and each paid cycle's included credits. */
  readonly plan?: Pick<PlanBilling, "handle">;
  /** Refunds and disputes on Carl payments take their credits back. */
  readonly reversals?: { handle(type: ReversalEvent, object: unknown): Promise<void> };
  readonly logger?: Pick<Logger, "error">;
}

/** The ledger entry for a succeeded auto top-up, keyed by PaymentIntent like a session. */
export function intentTopUp(eventId: string, intent: AutoTopUpIntent): StripeTopUp {
  return {
    eventId,
    sessionId: intent.id,
    amount: microUsd(BigInt(intent.amount_received) * 10_000n),
  };
}

const reversalEvent = z.enum(REVERSAL_EVENTS);
const planEvent = z.enum(PLAN_WEBHOOK_EVENTS);
const subscriptionMode = z.object({ mode: z.literal("subscription") });
const eventEnvelope = z.object({
  id: z.string().min(1),
  type: z.string(),
  created: z.int().nonnegative().optional(),
  data: z.object({ object: z.unknown() }),
});
// The Stripe account is shared with other products, whose sessions reach this
// endpoint too. Only sessions Carl created carry this tag.
const carlSession = z.object({ metadata: z.object({ product: z.literal(STRIPE_PRODUCT_TAG) }) });
const autoTopUpIntent = z.object({
  id: z.string().min(1),
  object: z.literal("payment_intent"),
  amount_received: z
    .int()
    .nonnegative()
    .max(Math.floor(Number.MAX_SAFE_INTEGER / 10_000)),
  currency: z.literal("usd"),
  status: z.string(),
  last_payment_error: z
    .object({ code: z.string().nullish(), decline_code: z.string().nullish() })
    .nullish(),
  metadata: z.object({
    product: z.literal(STRIPE_PRODUCT_TAG),
    purpose: z.literal(AUTO_TOP_UP_PURPOSE),
    org_id: orgId,
    charge_id: z.string().min(1),
  }),
});
const paymentStatus = z.object({
  payment_status: z.enum(["paid", "unpaid", "no_payment_required"]),
});
const checkout = z.object({
  id: z.string().min(1),
  object: z.literal("checkout.session"),
  amount_subtotal: z
    .int()
    .positive()
    .max(Math.floor(Number.MAX_SAFE_INTEGER / 10_000)),
  client_reference_id: orgId,
  currency: z.literal("usd"),
  payment_intent: z.union([z.string().min(1), z.object({ id: z.string().min(1) })]).nullish(),
  customer_details: z
    .object({ address: z.object({ country: z.string().nullish() }).nullish() })
    .nullish(),
});

function paymentIntentId(session: z.infer<typeof checkout>): string | undefined {
  const intent = session.payment_intent;
  return typeof intent === "string" ? intent : intent?.id;
}

// A first purchase only reveals the billing address inside Checkout. A blocked billing
// country is refunded in full and never credited.
async function refundBlockedPayment(
  session: z.infer<typeof checkout>,
  country: string | null,
  deps: WebhookDependencies,
): Promise<void> {
  const paymentIntent = paymentIntentId(session);
  if (!paymentIntent) throw new Error("Blocked checkout has no payment to refund");
  try {
    await deps.stripe.refunds.create(
      {
        payment_intent: paymentIntent,
        metadata: { reason: "blocked_billing_country", billing_country: country ?? "unknown" },
      },
      { idempotencyKey: `carl-blocked-refund:${session.id}` },
    );
  } catch (error) {
    if (
      error instanceof Stripe.errors.StripeInvalidRequestError &&
      error.code === "charge_already_refunded"
    ) {
      return;
    }
    throw error;
  }
  deps.logger?.error("checkout_blocked_country_refunded", {
    sessionId: session.id,
    country: country ?? "unknown",
  });
}

async function verify(request: Request, deps: WebhookDependencies): Promise<Stripe.Event> {
  const signature = request.headers.get("stripe-signature");
  if (!signature) throw new SignatureError();
  const body = await request.text();
  try {
    return await deps.stripe.webhooks.constructEventAsync(
      body,
      signature,
      deps.webhookSecret,
      undefined,
      Stripe.createSubtleCryptoProvider(),
    );
  } catch (error) {
    if (error instanceof Stripe.errors.StripeSignatureVerificationError) {
      throw new SignatureError({ cause: error });
    }
    throw error;
  }
}

// Checkout PaymentIntents carry the product tag too but no auto top-up purpose: their
// credit comes from the session event, so they are ignored here.
async function handleAutoTopUpIntent(
  id: string,
  type: string,
  object: unknown,
  deps: WebhookDependencies,
): Promise<Response> {
  const tagged = autoTopUpIntent.safeParse(object);
  if (!tagged.success) return new Response("OK");
  const intent = tagged.data;
  if (type === "payment_intent.succeeded") {
    await deps.credit(intent.metadata.org_id, intentTopUp(id, intent));
    await deps.autoTopUp?.credited(intent);
  } else {
    await deps.autoTopUp?.failed(intent);
  }
  return new Response("OK");
}

export async function handleStripeWebhook(
  request: Request,
  deps: WebhookDependencies,
): Promise<Response> {
  let event: Stripe.Event;
  try {
    event = await verify(request, deps);
  } catch (error) {
    if (error instanceof SignatureError || error instanceof SyntaxError) {
      return new Response("Invalid webhook", { status: 400 });
    }
    throw error;
  }

  const parsed = eventEnvelope.safeParse(event);
  if (!parsed.success) return new Response("Invalid event", { status: 400 });
  const { id, type, data } = parsed.data;
  const planEventData = { id, type, created: parsed.data.created ?? Math.floor(Date.now() / 1000) };

  const scope = deps.scope ?? "all";
  if (planEvent.safeParse(type).success) {
    if (scope === "credits") return new Response("OK");
    await deps.plan?.handle(planEventData, data.object);
    return new Response("OK");
  }
  if (type === "payment_intent.succeeded" || type === "payment_intent.payment_failed") {
    if (scope === "plan") return new Response("OK");
    return handleAutoTopUpIntent(id, type, data.object, deps);
  }
  const reversal = reversalEvent.safeParse(type);
  if (reversal.success) {
    await deps.reversals?.handle(reversal.data, data.object);
    return new Response("OK");
  }
  if (
    type === "checkout.session.completed" ||
    type === "checkout.session.async_payment_succeeded"
  ) {
    if (!carlSession.safeParse(data.object).success) return new Response("OK");
    if (subscriptionMode.safeParse(data.object).success) {
      if (scope === "credits") return new Response("OK");
      // A plan Checkout is never a credit pack: only its billing country is checked here.
      await deps.plan?.handle(planEventData, data.object);
      return new Response("OK");
    }
    if (scope === "plan") return new Response("OK");
    const status = paymentStatus.safeParse(data.object);
    if (!status.success) return new Response("Invalid checkout session", { status: 400 });
    if (status.data.payment_status === "paid") {
      const session = checkout.safeParse(data.object);
      if (!session.success) return new Response("Invalid checkout session", { status: 400 });

      const country = normalizeCountryCode(session.data.customer_details?.address?.country);
      if (isBlockedCheckoutCountry(country)) {
        await refundBlockedPayment(session.data, country, deps);
        return new Response("OK");
      }
      const org = session.data.client_reference_id;
      await deps.credit(org, {
        eventId: id,
        sessionId: session.data.id,
        amount: microUsd(BigInt(session.data.amount_subtotal) * 10_000n),
      });
      // The pack's card was saved for off-session use; auto top-up charges it later.
      const intent = paymentIntentId(session.data);
      if (intent) await deps.autoTopUp?.saveCheckoutCard(org, intent, country);
    }
  }
  return new Response("OK");
}
