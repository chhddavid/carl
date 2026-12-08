import { SignatureError, microUsd, orgId } from "@carl/core";
import type { Logger, MicroUsd, OrgId } from "@carl/core";
import Stripe from "stripe";
import { z } from "zod";
import { STRIPE_PRODUCT_TAG } from "./checkout.js";
import { isBlockedCheckoutCountry, normalizeCountryCode } from "./country.js";

export interface StripeTopUp {
  readonly eventId: string;
  readonly sessionId: string;
  readonly amount: MicroUsd;
}

interface WebhookDependencies {
  readonly stripe: Stripe;
  readonly webhookSecret: string;
  readonly credit: (orgId: OrgId, payment: StripeTopUp) => Promise<void>;
  readonly logger?: Pick<Logger, "error">;
}

const eventEnvelope = z.object({
  id: z.string().min(1),
  type: z.string(),
  data: z.object({ object: z.unknown() }),
});
// The Stripe account is shared with other products, whose sessions reach this
// endpoint too. Only sessions Carl created carry this tag.
const carlSession = z.object({ metadata: z.object({ product: z.literal(STRIPE_PRODUCT_TAG) }) });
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

// A first purchase only reveals the billing address inside Checkout. A blocked billing
// country is refunded in full and never credited.
async function refundBlockedPayment(
  session: z.infer<typeof checkout>,
  country: string | null,
  deps: WebhookDependencies,
): Promise<void> {
  const intent = session.payment_intent;
  const paymentIntent = typeof intent === "string" ? intent : intent?.id;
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

  if (
    type === "checkout.session.completed" ||
    type === "checkout.session.async_payment_succeeded"
  ) {
    if (!carlSession.safeParse(data.object).success) return new Response("OK");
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
      await deps.credit(session.data.client_reference_id, {
        eventId: id,
        sessionId: session.data.id,
        amount: microUsd(BigInt(session.data.amount_subtotal) * 10_000n),
      });
    }
  }
  return new Response("OK");
}
