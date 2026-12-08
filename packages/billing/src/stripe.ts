import { SignatureError, microUsd, orgId } from "@carl/core";
import type { MicroUsd, OrgId } from "@carl/core";
import Stripe from "stripe";
import { z } from "zod";

export interface StripeTopUp {
  readonly eventId: string;
  readonly sessionId: string;
  readonly amount: MicroUsd;
}

interface WebhookDependencies {
  readonly stripe: Stripe;
  readonly webhookSecret: string;
  readonly credit: (orgId: OrgId, payment: StripeTopUp) => Promise<void>;
}

const eventEnvelope = z.object({
  id: z.string().min(1),
  type: z.string(),
  data: z.object({ object: z.unknown() }),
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
});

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
    const status = paymentStatus.safeParse(data.object);
    if (!status.success) return new Response("Invalid checkout session", { status: 400 });
    if (status.data.payment_status === "paid") {
      const session = checkout.safeParse(data.object);
      if (!session.success) return new Response("Invalid checkout session", { status: 400 });

      await deps.credit(session.data.client_reference_id, {
        eventId: id,
        sessionId: session.data.id,
        amount: microUsd(BigInt(session.data.amount_subtotal) * 10_000n),
      });
    }
  }
  return new Response("OK");
}
