import Stripe from "stripe";

export function stripeCheckoutEvent(fields: {
  eventId: string;
  orgId: string;
  sessionId: string;
  amountCents?: number;
  type?: string;
  paymentStatus?: string;
  product?: string;
}) {
  return {
    id: fields.eventId,
    type: fields.type ?? "checkout.session.completed",
    data: {
      object: {
        id: fields.sessionId,
        object: "checkout.session",
        client_reference_id: fields.orgId,
        currency: "usd",
        payment_status: fields.paymentStatus ?? "paid",
        amount_subtotal: fields.amountCents ?? 1_000,
        metadata: { product: fields.product ?? "carl" },
      },
    },
  };
}

export async function signStripeWebhook(
  path: string,
  payload: object | string,
  secret: string,
): Promise<Request> {
  const body = typeof payload === "string" ? payload : JSON.stringify(payload);
  const signature = await Stripe.webhooks.generateTestHeaderStringAsync({
    payload: body,
    secret,
    cryptoProvider: Stripe.createSubtleCryptoProvider(),
  });
  return new Request(path, {
    method: "POST",
    body,
    headers: { "content-type": "application/json", "stripe-signature": signature },
  });
}
