import { InsufficientFundsError, microUsd, orgId as orgIdSchema } from "@carl/core";
import type { Logger, MicroUsd, OrgId } from "@carl/core";
import type Stripe from "stripe";
import { z } from "zod";
import type { AutoTopUpStopReason } from "./auto-top-up.js";
import { STRIPE_PRODUCT_TAG } from "./checkout.js";
import type { D1LedgerRepository } from "./d1-ledger.js";
import type { PlanCharge } from "./plan.js";

export const REVERSAL_EVENTS = [
  "charge.refunded",
  "charge.dispute.created",
  "charge.dispute.closed",
] as const;
/**
 * Which events an endpoint handles. With the plan on its own Stripe account, each account's
 * endpoint ignores the other's: `plan` takes subscriptions, invoices and plan payments;
 * `credits` takes packs, auto top-ups and their payments. `all` (one account) takes both.
 */
export type WebhookScope = "all" | "plan" | "credits";

export type ReversalEvent = (typeof REVERSAL_EVENTS)[number];

interface ReversalDeps {
  readonly stripe: Stripe;
  readonly d1: D1Database;
  readonly ledger: Pick<D1LedgerRepository, "append" | "balances">;
  readonly stopAutoTopUp: (orgId: OrgId, reason: AutoTopUpStopReason) => Promise<void>;
  readonly logger: Pick<Logger, "error">;
  /**
   * The hosted plan: a refund or dispute on its payment takes the credits back and, unless the
   * refund is partial, ends the plan. A won dispute restores both.
   */
  readonly plan?: {
    reverse(paymentIntentId: string, charge: PlanCharge): Promise<OrgId | undefined>;
    restore(paymentIntentId: string): Promise<void>;
  };
  /** The endpoint this runs for, see `WebhookScope`: plan payments or credit payments only. */
  readonly scope?: WebhookScope;
  readonly now?: () => number;
}

const safeCents = z
  .int()
  .nonnegative()
  .max(Math.floor(Number.MAX_SAFE_INTEGER / 10_000));
const reference = z.union([z.string().min(1), z.object({ id: z.string().min(1) })]);
const refundedCharge = z.object({
  object: z.literal("charge"),
  id: z.string().min(1),
  amount: safeCents.positive(),
  amount_refunded: safeCents,
  currency: z.literal("usd"),
  payment_intent: reference.nullish(),
});
const dispute = z.object({
  object: z.literal("dispute"),
  amount: safeCents,
  currency: z.literal("usd"),
  charge: reference,
  status: z.string().optional(),
});
const carlIntent = z.object({
  id: z.string().min(1),
  metadata: z.object({
    product: z.literal(STRIPE_PRODUCT_TAG),
    org_id: orgIdSchema,
    purpose: z.string().optional(),
  }),
});
const sessions = z.object({ data: z.array(z.object({ id: z.string().min(1) })) });
const keyRow = z.object({ key: z.string(), amount: z.int() });

function id(value: z.infer<typeof reference>): string {
  return typeof value === "string" ? value : value.id;
}

/**
 * Takes back credits when Stripe gives money back: a refund or a dispute on a Carl
 * payment. The debit is a proportional share of what that payment credited, recorded
 * under one ledger key per charge and target, so replays and repeated partial refunds
 * never debit twice. The balance never goes below zero; any shortfall is logged.
 */
export class PaymentReversals {
  private readonly now: () => number;

  constructor(private readonly deps: ReversalDeps) {
    this.now = deps.now ?? Date.now;
  }

  async handle(type: ReversalEvent, object: unknown): Promise<void> {
    if (type === "charge.dispute.closed") return this.disputeClosed(object);
    const charge = await this.reversedCharge(type, object);
    if (!charge?.paymentIntentId) return;
    const intent = carlIntent.safeParse(
      await this.deps.stripe.paymentIntents.retrieve(charge.paymentIntentId),
    );
    // A plan payment is tagged by the webhook, but an untagged one is still found through its
    // invoice. Other products share the Stripe account; their charges are not Carl's to reverse.
    const isPlan = !intent.success || intent.data.metadata.purpose === "plan";
    if (isPlan && this.deps.scope === "credits") return;
    if (!isPlan && this.deps.scope === "plan") return;
    if (!intent.success || intent.data.metadata.purpose === "plan") {
      // Only a plan that ended stops auto-reload: a partial refund leaves the customer paying.
      const planOrg = await this.deps.plan?.reverse(charge.paymentIntentId, {
        amountCents: charge.amountCents,
        refundedCents: charge.reversedCents,
        dispute: type === "charge.dispute.created",
      });
      if (planOrg) await this.deps.stopAutoTopUp(planOrg, "payment_reversed");
      return;
    }
    const orgId = intent.data.metadata.org_id;
    const credited = await this.creditedFor(orgId, intent.data.id);
    if (credited === undefined) return;

    // Money is coming back from this customer: never charge them again unattended.
    await this.deps.stopAutoTopUp(orgId, "payment_reversed");

    const reversed = Math.min(charge.reversedCents, charge.amountCents);
    const target = (BigInt(credited) * BigInt(reversed)) / BigInt(charge.amountCents);
    const covered = await this.coveredFor(orgId, charge.id);
    const owed = target - covered;
    if (owed <= 0n) return;
    await this.debit(orgId, charge.id, target, owed);
  }

  // A dispute won in the customer's disfavour changes nothing: the money was lost when it opened.
  // A won one gives a plan back, unless the payment was also refunded.
  private async disputeClosed(object: unknown): Promise<void> {
    const parsed = dispute.safeParse(object);
    if (!parsed.success || parsed.data.status !== "won") return;
    const charge = refundedCharge.safeParse(
      await this.deps.stripe.charges.retrieve(id(parsed.data.charge)),
    );
    const pi = charge.success ? charge.data.payment_intent : undefined;
    if (!charge.success || !pi || charge.data.amount_refunded > 0) return;
    const intent = carlIntent.safeParse(await this.deps.stripe.paymentIntents.retrieve(id(pi)));
    if (this.deps.scope === "credits") return;
    if (!intent.success || intent.data.metadata.purpose === "plan") {
      await this.deps.plan?.restore(id(pi));
    }
  }

  private async reversedCharge(type: ReversalEvent, object: unknown) {
    if (type === "charge.refunded") {
      const parsed = refundedCharge.safeParse(object);
      if (!parsed.success) return undefined;
      const { id: chargeId, amount, amount_refunded: refunded, payment_intent: pi } = parsed.data;
      return {
        id: chargeId,
        amountCents: amount,
        reversedCents: refunded,
        paymentIntentId: pi ? id(pi) : undefined,
      };
    }
    const parsed = dispute.safeParse(object);
    if (!parsed.success) return undefined;
    const charge = refundedCharge.safeParse(
      await this.deps.stripe.charges.retrieve(id(parsed.data.charge)),
    );
    if (!charge.success) return undefined;
    const pi = charge.data.payment_intent;
    return {
      id: charge.data.id,
      amountCents: charge.data.amount,
      // A dispute can follow a partial refund. The larger of the two is what is lost.
      reversedCents: Math.max(parsed.data.amount, charge.data.amount_refunded),
      paymentIntentId: pi ? id(pi) : undefined,
    };
  }

  /** What the payment added to the balance: auto top-ups key by intent, packs by session. */
  private async creditedFor(orgId: OrgId, paymentIntentId: string): Promise<MicroUsd | undefined> {
    const keys = [`topup:${paymentIntentId}`];
    const found = sessions.safeParse(
      await this.deps.stripe.checkout.sessions.list({
        payment_intent: paymentIntentId,
        limit: 1,
      }),
    );
    if (found.success) keys.push(...found.data.data.map((session) => `topup:${session.id}`));
    const row = await this.deps.d1
      .prepare(
        `SELECT idempotency_key AS key, amount_micro_usd AS amount FROM ledger_entries
         WHERE org_id = ? AND kind = 'topup' AND idempotency_key IN (${keys.map(() => "?").join(", ")})`,
      )
      .bind(orgId, ...keys)
      .first();
    if (row === null) return undefined;
    return microUsd(keyRow.parse(row).amount);
  }

  /** The largest target already recorded for this charge. */
  private async coveredFor(orgId: OrgId, chargeId: string): Promise<bigint> {
    const prefix = `reversal:${chargeId}:`;
    const rows = await this.deps.d1
      .prepare(
        `SELECT idempotency_key AS key, amount_micro_usd AS amount FROM ledger_entries
         WHERE org_id = ? AND kind = 'refund' AND substr(idempotency_key, 1, ?) = ?`,
      )
      .bind(orgId, prefix.length, prefix)
      .all();
    let covered = 0n;
    for (const { key } of z.array(keyRow).parse(rows.results)) {
      const target = BigInt(key.slice(prefix.length));
      if (target > covered) covered = target;
    }
    return covered;
  }

  private async debit(orgId: OrgId, chargeId: string, target: bigint, owed: bigint) {
    for (let attempt = 0; attempt < 2; attempt++) {
      // Only bought credits are paid for by a payment, so only they are taken back.
      const balance = BigInt((await this.deps.ledger.balances(orgId)).purchased);
      const amount = owed < balance ? owed : balance;
      try {
        await this.deps.ledger.append(orgId, {
          kind: "refund",
          amount: microUsd(amount),
          idempotencyKey: `reversal:${chargeId}:${target.toString()}`,
          createdAt: this.now(),
        });
        if (amount < owed) {
          this.deps.logger.error("payment_reversal_shortfall", {
            orgId,
            chargeId,
            shortfallMicroUsd: Number(owed - amount),
          });
        }
        return;
      } catch (error) {
        // A run reserved credits between the read and the write: read the balance again.
        if (!(error instanceof InsufficientFundsError) || attempt === 1) throw error;
      }
    }
  }
}
