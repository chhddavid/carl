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

/** A subscription object as Stripe's current API sends it (the period lives on the items). */
export function stripeSubscription(fields: {
  id: string;
  customerId: string;
  status?: string;
  cancelAtPeriodEnd?: boolean;
  periodEnd?: number;
  priceId?: string;
  product?: string | null;
  latestInvoice?: string;
  /** When Stripe created the subscription, in epoch seconds. */
  created?: number;
}) {
  return {
    id: fields.id,
    object: "subscription",
    customer: fields.customerId,
    status: fields.status ?? "active",
    ...(fields.created === undefined ? {} : { created: fields.created }),
    cancel_at_period_end: fields.cancelAtPeriodEnd ?? false,
    latest_invoice: fields.latestInvoice ?? null,
    items: {
      data: [
        {
          current_period_end: fields.periodEnd ?? 1_799_000_000,
          price: { id: fields.priceId ?? "price_plan" },
        },
      ],
    },
    metadata: fields.product === null ? {} : { product: fields.product ?? "carl" },
  };
}

export function stripeSubscriptionEvent(
  type: string,
  subscription: object,
  fields: { eventId: string; created?: number },
) {
  return {
    id: fields.eventId,
    type,
    created: fields.created ?? 1_796_000_000,
    data: { object: subscription },
  };
}

export function stripeInvoiceEvent(fields: {
  eventId: string;
  invoiceId: string;
  customerId: string;
  subscriptionId: string | null;
  reason?: string;
  country?: string | null;
  created?: number;
  /** The older API shape, with the subscription at the top of the invoice. */
  legacy?: boolean;
}) {
  const subscription = fields.subscriptionId;
  return {
    id: fields.eventId,
    type: "invoice.paid",
    created: fields.created ?? 1_796_000_000,
    data: {
      object: {
        id: fields.invoiceId,
        object: "invoice",
        customer: fields.customerId,
        billing_reason: fields.reason ?? "subscription_create",
        amount_paid: 3_900,
        currency: "usd",
        customer_address:
          fields.country === undefined
            ? { country: "US" }
            : fields.country && { country: fields.country },
        ...(fields.legacy
          ? { subscription }
          : { parent: { subscription_details: subscription && { subscription } } }),
      },
    },
  };
}

/** `checkout.session.completed` for a subscription Checkout. */
export function stripePlanCheckoutEvent(fields: {
  eventId: string;
  sessionId: string;
  customerId: string;
  subscriptionId: string;
  invoiceId: string;
  country: string | null;
  product?: string;
}) {
  return {
    id: fields.eventId,
    type: "checkout.session.completed",
    created: 1_796_000_000,
    data: {
      object: {
        id: fields.sessionId,
        object: "checkout.session",
        mode: "subscription",
        payment_status: "paid",
        customer: fields.customerId,
        subscription: fields.subscriptionId,
        invoice: fields.invoiceId,
        customer_details: { address: { country: fields.country } },
        metadata: { product: fields.product ?? "carl" },
      },
    },
  };
}
