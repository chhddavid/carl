import { ValidationError, microUsd, orgId as orgIdSchema } from "@carl/core";
import type { Logger, MicroUsd, OrgId } from "@carl/core";
import { autoTopUpCharges, createDb, orgs } from "@carl/db";
import { and, eq, lt, ne } from "drizzle-orm";
import Stripe from "stripe";
import { z } from "zod";
import { AutoTopUps, utcMonth } from "./auto-top-up.js";
import type { AutoTopUpStopReason } from "./auto-top-up.js";
import {
  STATEMENT_DESCRIPTOR_SUFFIX,
  STRIPE_PRODUCT_TAG,
  stripeCustomerDetails,
} from "./checkout.js";
import { isBlockedCheckoutCountry, normalizeCountryCode } from "./country.js";
import type { AutoTopUpEvents, AutoTopUpIntent, StripeTopUp } from "./stripe.js";
import { AUTO_TOP_UP_PURPOSE, intentTopUp } from "./stripe.js";

/** What admins are told in Slack. Each one links to the dashboard to top up by hand. */
export type AutoTopUpNotice =
  | { readonly kind: "credited"; readonly amount: MicroUsd }
  | { readonly kind: "stopped"; readonly reason: AutoTopUpStopReason }
  | { readonly kind: "cap_reached"; readonly monthlyCap: MicroUsd };

export type AutoTopUpOutcome =
  | "skipped"
  | "cooldown"
  | "cap_reached"
  | "blocked_region"
  | "busy"
  | "charged"
  | "failed"
  | "retry";

interface ChargerDeps {
  readonly stripe: Stripe;
  readonly d1: D1Database;
  readonly credit: (orgId: OrgId, payment: StripeTopUp) => Promise<void>;
  readonly notify: (orgId: OrgId, notice: AutoTopUpNotice) => Promise<void>;
  readonly logger: Pick<Logger, "error">;
  readonly now?: () => number;
}

/** The runaway rail: whatever else goes wrong, an organization is charged at most this often. */
export const AUTO_TOP_UP_COOLDOWN_MS = 5 * 60 * 1_000;
/** A charge still open after this long missed its webhook and is reconciled with Stripe. */
const staleAfterMs = 10 * 60 * 1_000;
/** Stripe keeps idempotency keys for 24 hours, so an older unanswered charge is never replayed. */
const replayWindowMs = 23 * 60 * 60 * 1_000;
/** Off-session intents nobody will finish: closed once stale so the organization is not stuck. */
const waitingOnCardholder = new Set([
  "requires_action",
  "requires_confirmation",
  "requires_capture",
]);

const charge = z.object({
  id: z.string().min(1),
  orgId: orgIdSchema,
  amount: z.int().positive().transform(microUsd),
  paymentMethodId: z.string().min(1),
  paymentIntentId: z.string().min(1).nullable(),
  createdAt: z.int(),
});
type Charge = z.output<typeof charge>;
const candidates = z.array(z.object({ orgId: orgIdSchema }));
const customer = z.object({ stripeCustomerId: z.string().min(1).nullable() });
const checkoutCard = z.object({
  // Set only when an owner or admin paid, so a member's card never becomes the saved one.
  setup_future_usage: z.literal("off_session"),
  payment_method: z.object({
    id: z.string().min(1),
    type: z.literal("card"),
    card: z.object({
      brand: z.string().nullish(),
      last4: z.string().nullish(),
      exp_month: z.int().nullish(),
      exp_year: z.int().nullish(),
    }),
    billing_details: z
      .object({ address: z.object({ country: z.string().nullish() }).nullish() })
      .nullish(),
  }),
});

function isUniqueViolation(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.message.includes("UNIQUE constraint failed") || isUniqueViolation(error.cause);
}

/** Stripe leaves unset codes empty on some errors. The bank's decline code is the most specific. */
function firstCode(...codes: (string | null | undefined)[]): string {
  return codes.find((code) => code !== undefined && code !== null && code !== "") ?? "unknown";
}

/** A card problem the admin has to fix. Anything else (network, Stripe down) is retried. */
function cardFailure(error: unknown) {
  if (error instanceof Stripe.errors.StripeCardError) {
    return {
      code: firstCode(error.decline_code, error.code),
      reason:
        error.code === "authentication_required"
          ? ("needs_authentication" as const)
          : ("declined" as const),
      intent: error.payment_intent?.id ?? null,
    };
  }
  if (error instanceof Stripe.errors.StripeInvalidRequestError) {
    // For example a detached payment method or a deleted customer.
    return {
      code: firstCode(error.code, "invalid_request"),
      reason: "card_unavailable" as const,
      intent: error.payment_intent?.id ?? null,
    };
  }
  return undefined;
}

/** Detaches a removed card in Stripe. A card already gone there is fine. */
export async function detachCard(stripe: Stripe, paymentMethodId: string): Promise<void> {
  try {
    await stripe.paymentMethods.detach(paymentMethodId);
  } catch (error) {
    if (error instanceof Stripe.errors.StripeInvalidRequestError) return;
    throw error;
  }
}

function intentFailure(intent: Pick<AutoTopUpIntent, "status" | "last_payment_error">) {
  const code = firstCode(intent.last_payment_error?.code, intent.status);
  return {
    code: firstCode(intent.last_payment_error?.decline_code, code),
    reason:
      code === "authentication_required" || intent.status === "requires_action"
        ? ("needs_authentication" as const)
        : ("declined" as const),
  };
}

/**
 * Off-session top-ups against the card saved at Checkout. Every check is a reason not to
 * charge: this moves money with nobody present, so it refuses by default. Credits are
 * granted only from a succeeded PaymentIntent, through the same idempotent ledger entry
 * the webhook writes.
 */
export class AutoTopUpCharger implements AutoTopUpEvents {
  private readonly db: ReturnType<typeof createDb>;
  private readonly store: AutoTopUps;
  private readonly now: () => number;

  constructor(private readonly deps: ChargerDeps) {
    this.db = createDb(deps.d1);
    this.store = new AutoTopUps(this.db);
    this.now = deps.now ?? Date.now;
  }

  /**
   * The cron sweep: organizations below their threshold that still have Carl installed in
   * Slack (nobody uses credits otherwise), then charges that missed a webhook.
   */
  async sweep(): Promise<void> {
    const rows = await this.deps.d1
      .prepare(
        `
      SELECT a.org_id AS orgId FROM auto_top_ups AS a
      JOIN saved_cards AS c ON c.org_id = a.org_id
      LEFT JOIN balances AS b ON b.org_id = a.org_id
      WHERE a.enabled = 1 AND COALESCE(b.included_micro_usd + b.purchased_micro_usd, 0) < a.threshold_micro_usd
        AND EXISTS (SELECT 1 FROM slack_installations AS s WHERE s.org_id = a.org_id)
        AND NOT EXISTS (
          SELECT 1 FROM auto_top_up_charges AS open
          WHERE open.org_id = a.org_id AND open.status = 'pending'
        )
    `,
      )
      .all();
    for (const { orgId } of candidates.parse(rows.results)) {
      await this.safely(orgId, () => this.consider(orgId));
    }
    for (const stale of await this.staleCharges()) {
      await this.safely(stale.orgId, () => this.reconcile(stale));
    }
  }

  /** Charges one organization when its balance is below the threshold and every check passes. */
  async consider(orgId: OrgId): Promise<AutoTopUpOutcome> {
    const now = this.now();
    const [settings, card, balance] = await Promise.all([
      this.store.settings(orgId),
      this.store.card(orgId),
      this.balance(orgId),
    ]);
    if (!settings?.enabled || !card || balance >= settings.threshold) return "skipped";

    const last = await this.store.lastCharge(orgId);
    if (last?.status === "pending") return "busy";
    if (last?.status === "credited" && now - last.createdAt < AUTO_TOP_UP_COOLDOWN_MS) {
      return "cooldown";
    }

    const month = utcMonth(now);
    const charged = await this.store.chargedInMonth(orgId, month);
    if (charged + settings.amount > settings.monthlyCap) {
      if (await this.store.claimCapNotice(orgId, month)) {
        await this.deps.notify(orgId, { kind: "cap_reached", monthlyCap: settings.monthlyCap });
      }
      return "cap_reached";
    }

    const customerId = await this.customerId(orgId);
    const details = customerId
      ? await stripeCustomerDetails(this.deps.stripe, customerId)
      : { country: null, email: null };
    const billing = details.country ?? card.billingCountry;
    const row = {
      id: crypto.randomUUID(),
      orgId,
      amount: settings.amount,
      month,
      paymentMethodId: card.paymentMethodId,
      billingCountry: normalizeCountryCode(billing),
      createdAt: now,
      updatedAt: now,
    };
    // A stored billing country in a blocked region refuses the charge before any PaymentIntent.
    if (isBlockedCheckoutCountry(billing) || isBlockedCheckoutCountry(card.billingCountry)) {
      await this.db
        .insert(autoTopUpCharges)
        .values({ ...row, status: "blocked" })
        .run();
      await this.stop(orgId, "blocked_region");
      return "blocked_region";
    }
    if (!customerId) {
      await this.stop(orgId, "card_unavailable");
      return "failed";
    }

    // One statement checks and claims, so two overlapping runs cannot each pass the checks above
    // and then both insert: the open-charge, cooldown, monthly cap and enabled tests run against
    // the same snapshot as the insert.
    let claimed: number;
    try {
      const result = await this.deps.d1
        .prepare(
          `INSERT INTO auto_top_up_charges
             (id, org_id, amount_micro_usd, month, status, payment_method_id, billing_country, created_at, updated_at)
           SELECT ?1, ?2, ?3, ?4, 'pending', ?5, ?6, ?7, ?7
           WHERE EXISTS (SELECT 1 FROM auto_top_ups WHERE org_id = ?2 AND enabled = 1)
             AND NOT EXISTS (SELECT 1 FROM auto_top_up_charges WHERE org_id = ?2 AND status = 'pending')
             AND NOT EXISTS (
               SELECT 1 FROM auto_top_up_charges
               WHERE org_id = ?2 AND status = 'credited' AND created_at > ?7 - ?8
             )
             AND (
               SELECT COALESCE(SUM(amount_micro_usd), 0) FROM auto_top_up_charges
               WHERE org_id = ?2 AND month = ?4 AND status IN ('pending', 'credited')
             ) + ?3 <= ?9`,
        )
        .bind(
          row.id,
          orgId,
          Number(settings.amount),
          month,
          card.paymentMethodId,
          row.billingCountry,
          now,
          AUTO_TOP_UP_COOLDOWN_MS,
          Number(settings.monthlyCap),
        )
        .run();
      claimed = result.meta.changes;
    } catch (error) {
      // Another sweep opened a charge first.
      if (isUniqueViolation(error)) return "busy";
      throw error;
    }
    if (claimed === 0) return "busy";
    return this.attempt({ ...row, paymentIntentId: null }, customerId, details.email);
  }

  /**
   * After the webhook credited a succeeded auto top-up, even one closed as failed here.
   * Admins hear about each credited charge once.
   */
  async credited(intent: AutoTopUpIntent): Promise<void> {
    const changed = await this.db
      .update(autoTopUpCharges)
      .set({ status: "credited", paymentIntentId: intent.id, updatedAt: this.now() })
      .where(
        and(
          eq(autoTopUpCharges.id, intent.metadata.charge_id),
          ne(autoTopUpCharges.status, "credited"),
        ),
      )
      .returning({ amount: autoTopUpCharges.amount });
    if (changed.length) {
      await this.deps.notify(intent.metadata.org_id, {
        kind: "credited",
        amount: intentTopUp(intent.id, intent).amount,
      });
    }
  }

  /** Called by the webhook for a failed auto top-up. */
  async failed(intent: AutoTopUpIntent): Promise<void> {
    const { code, reason } = intentFailure(intent);
    await this.fail(intent.metadata.org_id, intent.metadata.charge_id, code, reason, intent.id);
  }

  /** Saves the card a paid Checkout set up for off-session use. */
  async saveCheckoutCard(
    orgId: OrgId,
    paymentIntentId: string,
    checkoutCountry: string | null,
  ): Promise<void> {
    const intent = checkoutCard.safeParse(
      await this.deps.stripe.paymentIntents.retrieve(paymentIntentId, {
        expand: ["payment_method"],
      }),
    );
    if (!intent.success) return;
    const { id, card, billing_details: details } = intent.data.payment_method;
    await this.store.saveCard(
      orgId,
      {
        paymentMethodId: id,
        brand: card.brand ?? null,
        last4: card.last4 ?? null,
        expMonth: card.exp_month ?? null,
        expYear: card.exp_year ?? null,
        billingCountry:
          normalizeCountryCode(details?.address?.country) ?? normalizeCountryCode(checkoutCountry),
      },
      this.now(),
    );
  }

  private async attempt(
    row: Charge,
    customerId: string,
    receiptEmail: string | null,
  ): Promise<AutoTopUpOutcome> {
    let intent: Stripe.PaymentIntent;
    try {
      intent = await this.deps.stripe.paymentIntents.create(
        {
          amount: Number(BigInt(row.amount) / 10_000n),
          currency: "usd",
          customer: customerId,
          payment_method: row.paymentMethodId,
          off_session: true,
          confirm: true,
          // Stripe emails its receipt only when asked, for off-session charges too.
          ...(receiptEmail ? { receipt_email: receiptEmail } : {}),
          description: "Carl credits (auto top-up)",
          statement_descriptor_suffix: STATEMENT_DESCRIPTOR_SUFFIX,
          metadata: {
            product: STRIPE_PRODUCT_TAG,
            purpose: AUTO_TOP_UP_PURPOSE,
            org_id: row.orgId,
            charge_id: row.id,
          },
        },
        // The same key on a replay returns the original result instead of charging again.
        { idempotencyKey: `carl-auto-top-up:${row.id}` },
      );
    } catch (error) {
      const failure = cardFailure(error);
      if (!failure) throw error;
      await this.fail(row.orgId, row.id, failure.code, failure.reason, failure.intent);
      return "failed";
    }
    await this.db
      .update(autoTopUpCharges)
      .set({ paymentIntentId: intent.id, updatedAt: this.now() })
      .where(eq(autoTopUpCharges.id, row.id))
      .run();
    // Succeeded or processing: the webhook credits it. Anything else needs the cardholder.
    if (intent.status === "succeeded" || intent.status === "processing") return "charged";
    await this.fail(row.orgId, row.id, intent.status, "needs_authentication", intent.id);
    return "failed";
  }

  private async reconcile(row: Charge): Promise<void> {
    const now = this.now();
    if (row.paymentIntentId) {
      const intent = await this.deps.stripe.paymentIntents.retrieve(row.paymentIntentId);
      if (intent.status === "succeeded") {
        // The webhook never arrived. The same ledger key makes a late webhook a no-op.
        const paid = {
          id: intent.id,
          amount_received: intent.amount_received,
          status: intent.status,
          metadata: { org_id: row.orgId, charge_id: row.id },
        };
        await this.deps.credit(row.orgId, intentTopUp(`reconcile:${intent.id}`, paid));
        await this.credited(paid);
        return;
      }
      if (intent.status === "requires_payment_method" || intent.status === "canceled") {
        const failure = intentFailure(intent);
        await this.fail(row.orgId, row.id, failure.code, failure.reason, intent.id);
        return;
      }
      if (waitingOnCardholder.has(intent.status)) {
        // Nobody is present to finish it. A late success still credits through the webhook.
        await this.fail(row.orgId, row.id, intent.status, "needs_authentication", intent.id);
        return;
      }
      if (now - row.createdAt >= replayWindowMs) {
        // Still processing a day later: stop waiting so the organization is not stuck.
        await this.fail(row.orgId, row.id, intent.status, "unconfirmed", intent.id);
        return;
      }
    } else if (now - row.createdAt < replayWindowMs) {
      // The charge was claimed while auto top-up was on. If it was turned off or the card was
      // removed or replaced since, the customer no longer consented to this charge: close it.
      const [settings, card] = await Promise.all([
        this.store.settings(row.orgId),
        this.store.card(row.orgId),
      ]);
      if (!settings?.enabled || card?.paymentMethodId !== row.paymentMethodId) {
        await this.db
          .update(autoTopUpCharges)
          .set({ status: "failed", failureCode: "disabled", updatedAt: now })
          .where(and(eq(autoTopUpCharges.id, row.id), eq(autoTopUpCharges.status, "pending")))
          .run();
        return;
      }
      const customerId = await this.customerId(row.orgId);
      if (customerId) {
        const { country, email } = await stripeCustomerDetails(this.deps.stripe, customerId);
        if (isBlockedCheckoutCountry(country) || isBlockedCheckoutCountry(card.billingCountry)) {
          await this.db
            .update(autoTopUpCharges)
            .set({ status: "blocked", billingCountry: "AE", updatedAt: now })
            .where(and(eq(autoTopUpCharges.id, row.id), eq(autoTopUpCharges.status, "pending")))
            .run();
          await this.stop(row.orgId, "blocked_region");
          return;
        }
        await this.attempt(row, customerId, email);
        return;
      }
    } else {
      // Nothing proves a charge happened, and replaying could charge twice. Close it.
      await this.fail(row.orgId, row.id, "unconfirmed", "unconfirmed", null);
      return;
    }
    await this.db
      .update(autoTopUpCharges)
      .set({ updatedAt: now })
      .where(eq(autoTopUpCharges.id, row.id))
      .run();
  }

  private async fail(
    orgId: OrgId,
    chargeId: string,
    code: string,
    reason: AutoTopUpStopReason,
    intentId: string | null,
  ): Promise<void> {
    const closed = await this.db
      .update(autoTopUpCharges)
      .set({
        status: "failed",
        failureCode: code.slice(0, 64),
        ...(intentId ? { paymentIntentId: intentId } : {}),
        updatedAt: this.now(),
      })
      .where(and(eq(autoTopUpCharges.id, chargeId), eq(autoTopUpCharges.status, "pending")))
      .returning({ id: autoTopUpCharges.id });
    // A webhook for a charge already closed here must not notify twice.
    if (closed.length) await this.stop(orgId, reason);
  }

  /** Switches auto top-up off and tells admins, once. */
  async stop(orgId: OrgId, reason: AutoTopUpStopReason): Promise<void> {
    if (await this.store.stop(orgId, reason, this.now())) {
      await this.deps.notify(orgId, { kind: "stopped", reason });
    }
  }

  private async staleCharges(): Promise<Charge[]> {
    const rows = await this.db
      .select({
        id: autoTopUpCharges.id,
        orgId: autoTopUpCharges.orgId,
        amount: autoTopUpCharges.amount,
        paymentMethodId: autoTopUpCharges.paymentMethodId,
        paymentIntentId: autoTopUpCharges.paymentIntentId,
        createdAt: autoTopUpCharges.createdAt,
      })
      .from(autoTopUpCharges)
      .where(
        and(
          eq(autoTopUpCharges.status, "pending"),
          lt(autoTopUpCharges.updatedAt, this.now() - staleAfterMs),
        ),
      )
      .all();
    return z.array(charge).parse(rows);
  }

  private async balance(orgId: OrgId): Promise<MicroUsd> {
    const row = await this.deps.d1
      .prepare(
        "SELECT included_micro_usd + purchased_micro_usd AS available FROM balances WHERE org_id = ?",
      )
      .bind(orgId)
      .first<{ available: number }>();
    return microUsd(row?.available ?? 0);
  }

  private async customerId(orgId: OrgId): Promise<string | null> {
    const row = await this.db
      .select({ stripeCustomerId: orgs.stripeCustomerId })
      .from(orgs)
      .where(eq(orgs.id, orgId))
      .get();
    const parsed = customer.safeParse(row);
    if (!parsed.success) throw new ValidationError("Billing organization was not found");
    return parsed.data.stripeCustomerId;
  }

  private async safely(orgId: OrgId, work: () => Promise<unknown>) {
    try {
      await work();
    } catch (error) {
      // One organization's failure must not stop the sweep for the others.
      this.deps.logger.error("auto_top_up_failed", {
        orgId,
        code: error instanceof Error ? error.name : "unexpected",
      });
    }
  }
}
