import { isValidTopUp } from "@carl/config";
import { UpstreamError, ValidationError, formatUsd } from "@carl/core";
import type { MicroUsd, OrgId } from "@carl/core";
import { checkoutAttempts, orgs } from "@carl/db";
import type { createDb } from "@carl/db";
import { and, eq, isNull } from "drizzle-orm";
import Stripe from "stripe";
import { z } from "zod";
import { isBlockedCheckoutCountry, normalizeCountryCode } from "./country.js";

interface Checkout {
  readonly orgId: OrgId;
  readonly customerId: string;
  readonly pack: MicroUsd;
  readonly successUrl: string;
  readonly cancelUrl: string;
  readonly ipCountry: string | null;
  readonly billingCountry?: string;
  /** Told when the audit row could not be written after the session was created. */
  readonly onAuditError?: (error: unknown) => void;
  /** Only an owner or admin may replace the card that auto top-up charges. */
  readonly saveCard: boolean;
}

export type CheckoutResult =
  | { readonly kind: "created"; readonly url: string }
  | { readonly kind: "blocked"; readonly reason: "ip_country" | "billing_country" };

const checkoutUrl = z.url({ protocol: /^https$/ });
const customerId = z.string().min(1);
const customerRow = z.object({ stripeCustomerId: customerId.nullable() });
const sessionId = z.string().min(1);
const customerAddress = z.object({
  deleted: z.literal(true).optional(),
  email: z.string().nullish(),
  address: z.object({ country: z.string().nullish() }).nullish(),
});

// Product metadata and the statement descriptor suffix keep Carl's payments apart
// from other products that share the same Stripe account.
export const STRIPE_PRODUCT_TAG = "carl";
export const STATEMENT_DESCRIPTOR_SUFFIX = "HIRECARL.COM";

/** The billing country and receipt email Stripe keeps for a customer. */
export async function stripeCustomerDetails(
  stripe: Stripe,
  id: string,
): Promise<{ readonly country: string | null; readonly email: string | null }> {
  const customer = customerAddress.safeParse(await stripe.customers.retrieve(id));
  if (!customer.success || customer.data.deleted) return { country: null, email: null };
  return {
    country: normalizeCountryCode(customer.data.address?.country),
    email: customer.data.email ?? null,
  };
}

interface Screening {
  readonly orgId: OrgId;
  readonly customerId: string;
  readonly ipCountry: string | null;
  readonly billingCountry?: string;
  readonly kind: "credits" | "plan";
  /** What the visitor is about to pay. */
  readonly amount: MicroUsd;
}

export type ScreenedCheckout =
  | Extract<CheckoutResult, { readonly kind: "blocked" }>
  | {
      readonly kind: "clear";
      /** The visitor's IP country, for the Checkout metadata. */
      readonly country: string | null;
      /** Saves the created session in the attempts log. The session already exists, so a
       * failed audit row is reported instead of turned into an error page. */
      readonly created: (
        stripeSessionId: string,
        onAuditError?: (error: unknown) => void,
      ) => Promise<void>;
    };

// Refuses blocked countries before any Checkout Session exists, and records every
// attempt with the visitor's IP country. Credit packs and the plan share it.
export async function screenCheckout(
  stripe: Stripe,
  db: ReturnType<typeof createDb>,
  { orgId, customerId, ipCountry, billingCountry, kind, amount }: Screening,
  now: () => number,
): Promise<ScreenedCheckout> {
  const country = normalizeCountryCode(ipCountry);
  const record = (
    outcome: (typeof checkoutAttempts.$inferInsert)["outcome"],
    billing: string | null,
    stripeSessionId: string | null = null,
  ) =>
    db
      .insert(checkoutAttempts)
      .values({
        id: crypto.randomUUID(),
        orgId,
        pack: Number(amount),
        kind,
        ipCountry: country,
        billingCountry: billing,
        outcome,
        stripeSessionId,
        createdAt: now(),
      })
      .run();

  if (isBlockedCheckoutCountry(country)) {
    await record("blocked_ip_country", null);
    return { kind: "blocked", reason: "ip_country" };
  }
  if (isBlockedCheckoutCountry(billingCountry)) {
    await record("blocked_billing_country", normalizeCountryCode(billingCountry));
    return { kind: "blocked", reason: "billing_country" };
  }
  const { country: billing } = await stripeCustomerDetails(stripe, customerId);
  if (isBlockedCheckoutCountry(billing)) {
    await record("blocked_billing_country", billing);
    return { kind: "blocked", reason: "billing_country" };
  }
  return {
    kind: "clear",
    country,
    created: async (stripeSessionId, onAuditError) => {
      try {
        await record("created", billing ?? normalizeCountryCode(billingCountry), stripeSessionId);
      } catch (error) {
        onAuditError?.(error);
      }
    },
  };
}

export async function createCreditCheckout(
  stripe: Stripe,
  db: ReturnType<typeof createDb>,
  {
    orgId,
    customerId,
    pack,
    successUrl,
    cancelUrl,
    ipCountry,
    billingCountry,
    onAuditError,
    saveCard,
  }: Checkout,
  now: () => number = Date.now,
): Promise<CheckoutResult> {
  if (!isValidTopUp(pack)) throw new ValidationError("Invalid credit amount");
  const screened = await screenCheckout(
    stripe,
    db,
    {
      orgId,
      customerId,
      ipCountry,
      ...(billingCountry === undefined ? {} : { billingCountry }),
      kind: "credits",
      amount: pack,
    },
    now,
  );
  if (screened.kind === "blocked") return screened;

  const country = screened.country;
  const metadata = {
    org_id: orgId,
    product: STRIPE_PRODUCT_TAG,
    ...(country === null ? {} : { ip_country: country }),
  };
  const session = await stripe.checkout.sessions.create(
    {
      mode: "payment",
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: Number(BigInt(pack) / 10_000n),
            product_data: {
              name: `HireCarl.com credits (${formatUsd(pack).replace(/\.00$/, "")})`,
              metadata: { product: STRIPE_PRODUCT_TAG },
            },
          },
        },
      ],
      client_reference_id: orgId,
      customer: customerId,
      // Prices are in USD whatever the account setting says: every USD check downstream relies on it.
      adaptive_pricing: { enabled: false },
      billing_address_collection: "required",
      customer_update: { address: "auto" },
      payment_intent_data: {
        ...(saveCard ? { setup_future_usage: "off_session" as const } : {}),
        statement_descriptor_suffix: STATEMENT_DESCRIPTOR_SUFFIX,
        metadata,
      },
      metadata,
      success_url: successUrl,
      cancel_url: cancelUrl,
    },
    { idempotencyKey: crypto.randomUUID() },
  );
  return recordSession(session, screened, onAuditError);
}

/** Checks Stripe's session, logs it as created and returns the URL to send the visitor to. */
export async function recordSession(
  session: { readonly id: string; readonly url?: string | null },
  screened: Extract<ScreenedCheckout, { kind: "clear" }>,
  onAuditError?: (error: unknown) => void,
): Promise<{ readonly kind: "created"; readonly url: string }> {
  const url = checkoutUrl.safeParse(session.url);
  const id = sessionId.safeParse(session.id);
  if (!url.success || !id.success) {
    throw new UpstreamError("Stripe did not return a Checkout URL");
  }
  await screened.created(id.data, onAuditError);
  return { kind: "created", url: url.data };
}

// A saved customer can vanish when the live Stripe account changes or the customer is
// deleted in Stripe. Checkout then fails on every attempt, so a missing customer is
// replaced instead of trusted.
async function customerExists(stripe: Stripe, id: string): Promise<boolean> {
  try {
    const customer = customerAddress.safeParse(await stripe.customers.retrieve(id));
    return !(customer.success && customer.data.deleted);
  } catch (error) {
    if (
      error instanceof Stripe.errors.StripeInvalidRequestError &&
      error.code === "resource_missing"
    ) {
      return false;
    }
    throw error;
  }
}

/** Which Stripe account a customer lives on: credits, or the plan's own account when split. */
export type CustomerAccount = "credits" | "plan";

export async function ensureStripeCustomer(
  stripe: Stripe,
  db: ReturnType<typeof createDb>,
  orgId: OrgId,
  email: string,
  account: CustomerAccount = "credits",
): Promise<string> {
  const column = account === "plan" ? orgs.planStripeCustomerId : orgs.stripeCustomerId;
  const prefix = account === "plan" ? "carl-plan-customer" : "carl-customer";
  const findCustomer = async () => {
    const row = await db
      .select({ stripeCustomerId: column })
      .from(orgs)
      .where(eq(orgs.id, orgId))
      .get();
    return row;
  };

  const existing = customerRow.safeParse(await findCustomer());
  if (!existing.success) throw new ValidationError("Billing organization was not found");
  const stale = existing.data.stripeCustomerId;
  if (stale && (await customerExists(stripe, stale))) return stale;

  let created: string;
  try {
    const customer = await stripe.customers.create(
      { email, metadata: { org_id: orgId, product: STRIPE_PRODUCT_TAG } },
      {
        idempotencyKey: stale ? `${prefix}:${orgId}:replaces:${stale}` : `${prefix}:${orgId}`,
      },
    );
    created = customer.id;
  } catch (error) {
    // Two first checkouts at once with different emails: use the customer the other one saved.
    if (!(error instanceof Stripe.errors.StripeIdempotencyError)) throw error;
    const winner = customerRow.safeParse(await findCustomer());
    if (winner.success && winner.data.stripeCustomerId && winner.data.stripeCustomerId !== stale) {
      return winner.data.stripeCustomerId;
    }
    throw error;
  }
  const id = customerId.safeParse(created);
  if (!id.success) throw new UpstreamError("Stripe did not return a customer ID");

  await db
    .update(orgs)
    .set(account === "plan" ? { planStripeCustomerId: id.data } : { stripeCustomerId: id.data })
    .where(and(eq(orgs.id, orgId), stale ? eq(column, stale) : isNull(column)))
    .run();
  const saved = customerRow.safeParse(await findCustomer());
  if (!saved.success || !saved.data.stripeCustomerId) {
    throw new ValidationError("Billing organization customer was not saved");
  }
  return saved.data.stripeCustomerId;
}
