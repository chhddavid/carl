import { PLAN_INCLUDED_CREDITS } from "@carl/config";
import type { MemberId, OrgId } from "@carl/core";
import { createDb, subscriptions } from "@carl/db";
import { eq } from "drizzle-orm";
import { D1LedgerRepository } from "./d1-ledger.js";
import { ownKeyEnabled, setOwnKey } from "./own-key.js";
import { planStatus } from "./plan-status.js";
import type { PlanStatus } from "./plan-status.js";

const dayMs = 24 * 60 * 60 * 1_000;
// Billing cycles are at least 28 days, so a grant this recent belongs to the current cycle.
const CYCLE_LOOKBACK_MS = 27 * dayMs;
const PAID_STATUSES: readonly string[] = ["active", "trialing"];

/** What the agent asks D1 about an organization: its plan and whether it runs on its own key. */
export class HostedAccess {
  private readonly db: ReturnType<typeof createDb>;
  private readonly ledger: D1LedgerRepository;

  constructor(d1: D1Database) {
    this.db = createDb(d1);
    this.ledger = new D1LedgerRepository(d1);
  }

  plan(org: OrgId): Promise<PlanStatus> {
    return planStatus(this.db, org);
  }

  ownKey(org: OrgId): Promise<boolean> {
    return ownKeyEnabled(this.db, org);
  }

  /**
   * Switching to credits in a cycle that renewed on the workspace's own key grants that cycle's
   * included credits, once: flipping back and forth never grants twice.
   */
  async setOwnKey(org: OrgId, ownKey: boolean, setBy: MemberId, now: number): Promise<void> {
    await setOwnKey(this.db, org, ownKey, setBy, now);
    if (!ownKey) await this.grantCycle(org, now);
  }

  private async grantCycle(org: OrgId, now: number): Promise<void> {
    const rows = await this.db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.orgId, org))
      .all();
    const sub = rows.find(
      (row) =>
        PAID_STATUSES.includes(row.status) &&
        !row.blockedCountry &&
        !row.reversedAt &&
        row.currentPeriodEnd !== null,
    );
    const end = sub?.currentPeriodEnd;
    if (!sub || end === null || end === undefined || sub.creditedPeriodEnd === end) return;
    const recent = await this.ledger.entries(org, { from: end - CYCLE_LOOKBACK_MS });
    const granted = recent.some(({ kind, amount }) => kind === "grant" && amount > 0);
    if (!granted) {
      await this.ledger.append(org, {
        kind: "grant",
        amount: PLAN_INCLUDED_CREDITS,
        idempotencyKey: `grant:cycle:${sub.stripeSubscriptionId}:${String(end)}`,
        createdAt: now,
      });
    }
    await this.db
      .update(subscriptions)
      .set({ creditedPeriodEnd: end })
      .where(eq(subscriptions.stripeSubscriptionId, sub.stripeSubscriptionId))
      .run();
  }
}
