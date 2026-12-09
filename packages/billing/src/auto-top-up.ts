import { MINIMUM_TOP_UP } from "@carl/config";
import { ValidationError, formatUsd, microUsd, usd } from "@carl/core";
import type { MicroUsd, OrgId } from "@carl/core";
import { autoTopUpCharges, autoTopUps, createDb, savedCards } from "@carl/db";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { isBlockedCheckoutCountry } from "./country.js";

type Db = ReturnType<typeof createDb>;

export const AUTO_TOP_UP_STOP_REASONS = [
  "declined",
  "needs_authentication",
  "card_unavailable",
  "blocked_region",
  "unconfirmed",
  "payment_reversed",
] as const;
export type AutoTopUpStopReason = (typeof AUTO_TOP_UP_STOP_REASONS)[number];

/** What an organization that never opted in sees in the form. */
export const AUTO_TOP_UP_DEFAULTS = Object.freeze({
  threshold: usd(5),
  amount: usd(25),
  monthlyCap: usd(100),
});

/** Whole-dollar bounds. A top-up is at least the smallest credit pack, so it covers Stripe's fee. */
export const AUTO_TOP_UP_BOUNDS = Object.freeze({
  threshold: { min: usd(1), max: usd(500) },
  amount: { min: MINIMUM_TOP_UP, max: usd(500) },
  monthlyCap: { min: MINIMUM_TOP_UP, max: usd(5_000) },
});

export type AutoTopUpField = keyof typeof AUTO_TOP_UP_BOUNDS;

export interface AutoTopUpSettings {
  readonly enabled: boolean;
  readonly threshold: MicroUsd;
  readonly amount: MicroUsd;
  readonly monthlyCap: MicroUsd;
}

export interface SavedCard {
  readonly paymentMethodId: string;
  readonly brand: string | null;
  readonly last4: string | null;
  readonly expMonth: number | null;
  readonly expYear: number | null;
  readonly billingCountry: string | null;
}

export interface AutoTopUpView extends AutoTopUpSettings {
  readonly stoppedReason: AutoTopUpStopReason | null;
  readonly card: Omit<SavedCard, "paymentMethodId" | "billingCountry"> | undefined;
  /** Charged automatically this UTC month, including a charge awaiting Stripe's webhook. */
  readonly chargedThisMonth: MicroUsd;
  readonly lastCharge:
    | { readonly status: "pending" | "credited" | "failed" | "blocked"; readonly at: number }
    | undefined;
}

export type AutoTopUpInput = Record<"enabled" | AutoTopUpField, unknown>;

export type SaveAutoTopUpResult =
  | { readonly kind: "saved"; readonly view: AutoTopUpView }
  | { readonly kind: "invalid"; readonly errors: Partial<Record<AutoTopUpField, string>> }
  | { readonly kind: "no_card" }
  | { readonly kind: "blocked_region" }
  /** No IP country is known (Slack): turn it on once from the web, where one is recorded. */
  | { readonly kind: "needs_web" };

/** Who changed the settings. Enabling is consent to unattended charges, so it is recorded. */
export interface AutoTopUpActor {
  readonly by: string;
  readonly ipCountry: string | null;
}

const labels: Record<AutoTopUpField, string> = {
  threshold: "The balance threshold",
  amount: "Each top-up",
  monthlyCap: "The monthly limit",
};
const wholeDollars = z
  .string()
  .trim()
  .transform((value) => value.replace(/^\$/, "").replaceAll(",", ""))
  .pipe(z.string().regex(/^\d{1,6}$/));
const enabledInput = z.union([z.boolean(), z.enum(["on", "true", "off", "false", ""])]);

/** Whole dollars without cents, for messages and labels: "$25". */
export function dollars(amount: MicroUsd): string {
  return formatUsd(amount).replace(/\.00$/, "");
}

export function utcMonth(now: number): string {
  return new Date(now).toISOString().slice(0, 7);
}

function readAmount(field: AutoTopUpField, value: unknown): MicroUsd | string {
  const { min, max } = AUTO_TOP_UP_BOUNDS[field];
  const parsed = wholeDollars.safeParse(typeof value === "number" ? String(value) : value);
  const amount = parsed.success ? usd(parsed.data) : undefined;
  if (amount === undefined || amount < min || amount > max) {
    return `${labels[field]} must be whole dollars from ${dollars(min)} to ${dollars(max)}.`;
  }
  return amount;
}

/** Parses dollars from a form or a Slack modal. Each field gets its own message. */
export function parseAutoTopUpInput(
  input: AutoTopUpInput,
): AutoTopUpSettings | Partial<Record<AutoTopUpField, string>> {
  const errors: Partial<Record<AutoTopUpField, string>> = {};
  const values: Partial<Record<AutoTopUpField, MicroUsd>> = {};
  for (const field of ["threshold", "amount", "monthlyCap"] as const) {
    const amount = readAmount(field, input[field]);
    if (typeof amount === "string") errors[field] = amount;
    else values[field] = amount;
  }
  const { threshold, amount, monthlyCap } = values;
  // One top-up must lift the balance back over the threshold, or the next check charges again.
  if (threshold !== undefined && amount !== undefined && amount < threshold) {
    errors.amount = "Each top-up must be at least the balance threshold.";
  }
  // A cap below one top-up could never be met, so auto top-up would look on and never run.
  if (amount !== undefined && monthlyCap !== undefined && monthlyCap < amount) {
    errors.monthlyCap = "The monthly limit must be at least one top-up.";
  }
  const enabled = enabledInput.safeParse(input.enabled ?? "");
  if (!enabled.success) throw new ValidationError("Invalid auto top-up switch");
  if (threshold === undefined || amount === undefined || monthlyCap === undefined) return errors;
  if (Object.keys(errors).length) return errors;
  const on = enabled.data === true || enabled.data === "on" || enabled.data === "true";
  return { enabled: on, threshold, amount, monthlyCap };
}

const amount = z.int().nonnegative().transform(microUsd);
const settingsRow = z.object({
  enabled: z.boolean(),
  threshold: amount,
  amount,
  monthlyCap: amount,
  stoppedReason: z.enum(AUTO_TOP_UP_STOP_REASONS).nullable(),
});
const cardRow = z.object({
  paymentMethodId: z.string().min(1),
  brand: z.string().nullable(),
  last4: z.string().nullable(),
  expMonth: z.int().nullable(),
  expYear: z.int().nullable(),
  billingCountry: z.string().nullable(),
});
const chargeRow = z.object({
  status: z.enum(["pending", "credited", "failed", "blocked"]),
  createdAt: z.int(),
});
const sumRow = z.object({ total: z.coerce.number().pipe(amount) });

function read<Output>(schema: z.ZodType<Output>, row: unknown): Output {
  const parsed = schema.safeParse(row);
  if (!parsed.success) throw new ValidationError("Invalid auto top-up data");
  return parsed.data;
}

/** Auto top-up settings and the saved card, shared by the web dashboard and Slack App Home. */
export class AutoTopUps {
  constructor(private readonly db: Db) {}

  static forD1(d1: D1Database) {
    return new AutoTopUps(createDb(d1));
  }

  async settings(orgId: OrgId) {
    const row = await this.db
      .select({
        enabled: autoTopUps.enabled,
        threshold: autoTopUps.threshold,
        amount: autoTopUps.amount,
        monthlyCap: autoTopUps.monthlyCap,
        stoppedReason: autoTopUps.stoppedReason,
      })
      .from(autoTopUps)
      .where(eq(autoTopUps.orgId, orgId))
      .get();
    return row === undefined ? undefined : read(settingsRow, row);
  }

  async card(orgId: OrgId): Promise<SavedCard | undefined> {
    const { paymentMethodId, brand, last4, expMonth, expYear, billingCountry } = savedCards;
    const row = await this.db
      .select({ paymentMethodId, brand, last4, expMonth, expYear, billingCountry })
      .from(savedCards)
      .where(eq(savedCards.orgId, orgId))
      .get();
    return row === undefined ? undefined : read(cardRow, row);
  }

  /** Charges that count against the monthly cap: open and credited ones. */
  async chargedInMonth(orgId: OrgId, month: string): Promise<MicroUsd> {
    const row = await this.db
      .select({ total: sql<number>`COALESCE(SUM(${autoTopUpCharges.amount}), 0)` })
      .from(autoTopUpCharges)
      .where(
        and(
          eq(autoTopUpCharges.orgId, orgId),
          eq(autoTopUpCharges.month, month),
          inArray(autoTopUpCharges.status, ["pending", "credited"]),
        ),
      )
      .get();
    return read(sumRow, row).total;
  }

  async lastCharge(orgId: OrgId) {
    const row = await this.db
      .select({ status: autoTopUpCharges.status, createdAt: autoTopUpCharges.createdAt })
      .from(autoTopUpCharges)
      .where(eq(autoTopUpCharges.orgId, orgId))
      .orderBy(desc(autoTopUpCharges.createdAt))
      .limit(1)
      .get();
    return row === undefined ? undefined : read(chargeRow, row);
  }

  async view(orgId: OrgId, now: number): Promise<AutoTopUpView> {
    const [settings, card, charged, last] = await Promise.all([
      this.settings(orgId),
      this.card(orgId),
      this.chargedInMonth(orgId, utcMonth(now)),
      this.lastCharge(orgId),
    ]);
    return {
      ...(settings ?? { ...AUTO_TOP_UP_DEFAULTS, enabled: false, stoppedReason: null }),
      card: card && {
        brand: card.brand,
        last4: card.last4,
        expMonth: card.expMonth,
        expYear: card.expYear,
      },
      chargedThisMonth: charged,
      lastCharge: last && { status: last.status, at: last.createdAt },
    };
  }

  /**
   * Saves validated settings. Turning auto top-up on needs a saved card and a billing
   * country (and, from the web, an IP country) where credits are sold. Turning it on
   * clears an earlier stop: the admin has seen it and chosen to resume.
   */
  async save(
    orgId: OrgId,
    input: AutoTopUpInput,
    actor: AutoTopUpActor,
    now: number,
  ): Promise<SaveAutoTopUpResult> {
    const parsed = parseAutoTopUpInput(input);
    if (!("enabled" in parsed)) return { kind: "invalid", errors: parsed };
    if (parsed.enabled) {
      const card = await this.card(orgId);
      if (!card) return { kind: "no_card" };
      if (
        isBlockedCheckoutCountry(actor.ipCountry) ||
        isBlockedCheckoutCountry(card.billingCountry)
      ) {
        return { kind: "blocked_region" };
      }
      // Slack sends no IP country, so the UAE block cannot be checked from there. Resuming or
      // editing from Slack is fine once the web has recorded consent with a country.
      if (actor.ipCountry === null) {
        const prior = await this.db
          .select({ country: autoTopUps.consentIpCountry })
          .from(autoTopUps)
          .where(eq(autoTopUps.orgId, orgId))
          .get();
        if (!prior?.country) return { kind: "needs_web" };
      }
    }
    const consent = parsed.enabled
      ? {
          consentedBy: actor.by,
          consentedAt: now,
          ...(actor.ipCountry === null ? {} : { consentIpCountry: actor.ipCountry }),
        }
      : {};
    const values = {
      enabled: parsed.enabled,
      threshold: parsed.threshold,
      amount: parsed.amount,
      monthlyCap: parsed.monthlyCap,
      updatedAt: now,
      ...(parsed.enabled ? { stoppedReason: null } : {}),
      ...consent,
    };
    await this.db
      .insert(autoTopUps)
      .values({ orgId, ...values })
      .onConflictDoUpdate({ target: autoTopUps.orgId, set: values })
      .run();
    return { kind: "saved", view: await this.view(orgId, now) };
  }

  /** Switches auto top-up off with a reason. True only for the call that switched it off. */
  async stop(orgId: OrgId, reason: AutoTopUpStopReason, now: number): Promise<boolean> {
    const rows = await this.db
      .update(autoTopUps)
      .set({ enabled: false, stoppedReason: reason, updatedAt: now })
      .where(and(eq(autoTopUps.orgId, orgId), eq(autoTopUps.enabled, true)))
      .returning({ orgId: autoTopUps.orgId });
    return rows.length > 0;
  }

  /** Claims this month's cap notice. True only once per organization and month. */
  async claimCapNotice(orgId: OrgId, month: string): Promise<boolean> {
    const rows = await this.db
      .update(autoTopUps)
      .set({ capNoticeMonth: month })
      .where(and(eq(autoTopUps.orgId, orgId), sql`${autoTopUps.capNoticeMonth} IS NOT ${month}`))
      .returning({ orgId: autoTopUps.orgId });
    return rows.length > 0;
  }

  /**
   * Forgets the saved card and switches auto top-up off. Returns the payment method so
   * the caller can detach it in Stripe, or undefined when no card was saved.
   */
  async removeCard(orgId: OrgId, now: number): Promise<string | undefined> {
    const removed = await this.db
      .delete(savedCards)
      .where(eq(savedCards.orgId, orgId))
      .returning({ paymentMethodId: savedCards.paymentMethodId });
    await this.db
      .update(autoTopUps)
      .set({ enabled: false, updatedAt: now })
      .where(eq(autoTopUps.orgId, orgId))
      .run();
    return removed[0]?.paymentMethodId;
  }

  async saveCard(orgId: OrgId, card: SavedCard, now: number): Promise<void> {
    const values = { ...card, savedAt: now };
    await this.db
      .insert(savedCards)
      .values({ orgId, ...values })
      .onConflictDoUpdate({ target: savedCards.orgId, set: values })
      .run();
  }
}
