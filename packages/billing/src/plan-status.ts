import type { OrgId } from "@carl/core";
import { subscriptions } from "@carl/db";
import type { createDb } from "@carl/db";
import { desc, eq } from "drizzle-orm";

/**
 * Stripe statuses that let Carl work. `past_due` is a renewal Stripe is still retrying; the
 * plan goes inactive when the retries end in `canceled` or `unpaid`.
 */
const WORKING_STATUSES: readonly string[] = ["active", "trialing", "past_due"];

export interface PlanStatus {
  /** `none`: never subscribed. `inactive`: ended, unpaid or refused. */
  readonly state: "none" | "active" | "inactive";
  /** The Stripe subscription status, or null before the first subscription. */
  readonly status: string | null;
  /** End of the paid period in epoch milliseconds: the renewal date, or the last working day. */
  readonly periodEnd: number | null;
  /** The customer cancelled: Carl works to `periodEnd`, with no refund for the rest. */
  readonly cancelsAtPeriodEnd: boolean;
}

const none: PlanStatus = {
  state: "none",
  status: null,
  periodEnd: null,
  cancelsAtPeriodEnd: false,
};

/** The organization's plan: a working subscription if there is one, else the latest. */
export async function planStatus(
  db: ReturnType<typeof createDb>,
  orgId: OrgId,
): Promise<PlanStatus> {
  // A subscription that never got its first payment is not a plan.
  const rows = (
    await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.orgId, orgId))
      .orderBy(desc(subscriptions.updatedAt), desc(subscriptions.stripeSubscriptionId))
      .all()
  ).filter(({ status }) => status !== "incomplete" && status !== "incomplete_expired");
  const working = rows.find(
    (row) => !row.blockedCountry && !row.reversedAt && WORKING_STATUSES.includes(row.status),
  );
  const row = working ?? rows[0];
  if (!row) return none;
  return {
    state: working ? "active" : "inactive",
    status: row.blockedCountry ? "blocked_region" : row.reversedAt ? "reversed" : row.status,
    periodEnd: row.currentPeriodEnd,
    cancelsAtPeriodEnd: row.cancelAtPeriodEnd,
  };
}
