import { CREDIT_PACKS } from "@carl/config";
import { UpstreamError, ValidationError, formatUsd } from "@carl/core";
import type { MicroUsd, OrgId } from "@carl/core";
import { orgs } from "@carl/db";
import type { createDb } from "@carl/db";
import { and, eq, isNull } from "drizzle-orm";
import type Stripe from "stripe";
import { z } from "zod";

interface Checkout {
  readonly orgId: OrgId;
  readonly customerId: string;
  readonly pack: MicroUsd;
  readonly successUrl: string;
  readonly cancelUrl: string;
}

const checkoutUrl = z.url({ protocol: /^https$/ });
const customerId = z.string().min(1);
const customerRow = z.object({ stripeCustomerId: customerId.nullable() });

export async function createCreditCheckout(
  stripe: Stripe,
  { orgId, customerId, pack, successUrl, cancelUrl }: Checkout,
): Promise<string> {
  if (!CREDIT_PACKS.includes(pack)) throw new ValidationError("Invalid credit pack");

  const session = await stripe.checkout.sessions.create(
    {
      mode: "payment",
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: Number(BigInt(pack) / 10_000n),
            product_data: { name: `Carl credits (${formatUsd(pack).replace(/\.00$/, "")})` },
          },
        },
      ],
      client_reference_id: orgId,
      customer: customerId,
      payment_intent_data: { setup_future_usage: "off_session" },
      metadata: { org_id: orgId },
      success_url: successUrl,
      cancel_url: cancelUrl,
    },
    { idempotencyKey: crypto.randomUUID() },
  );
  const url = checkoutUrl.safeParse(session.url);
  if (!url.success) throw new UpstreamError("Stripe did not return a Checkout URL");
  return url.data;
}

export async function ensureStripeCustomer(
  stripe: Stripe,
  db: ReturnType<typeof createDb>,
  orgId: OrgId,
  email: string,
): Promise<string> {
  const findCustomer = () =>
    db
      .select({ stripeCustomerId: orgs.stripeCustomerId })
      .from(orgs)
      .where(eq(orgs.id, orgId))
      .get();

  const existing = customerRow.safeParse(await findCustomer());
  if (!existing.success) throw new ValidationError("Billing organization was not found");
  if (existing.data.stripeCustomerId) return existing.data.stripeCustomerId;

  const customer = await stripe.customers.create(
    { email, metadata: { org_id: orgId } },
    { idempotencyKey: `carl-customer:${orgId}` },
  );
  const id = customerId.safeParse(customer.id);
  if (!id.success) throw new UpstreamError("Stripe did not return a customer ID");

  await db
    .update(orgs)
    .set({ stripeCustomerId: id.data })
    .where(and(eq(orgs.id, orgId), isNull(orgs.stripeCustomerId)))
    .run();
  const saved = customerRow.safeParse(await findCustomer());
  if (!saved.success || !saved.data.stripeCustomerId) {
    throw new ValidationError("Billing organization customer was not saved");
  }
  return saved.data.stripeCustomerId;
}
