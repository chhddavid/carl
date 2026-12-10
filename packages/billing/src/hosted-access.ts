import { PLAN_INCLUDED_CREDITS } from "@carl/config";
import type { MemberId, OrgId, WorkspaceId } from "@carl/core";
import { createDb, subscriptions } from "@carl/db";
import { eq } from "drizzle-orm";
import { D1LedgerRepository } from "./d1-ledger.js";
import { orgRunsOnOwnKey, ownKeyEnabled, setOwnKey } from "./own-key.js";
import { planStatus } from "./plan-status.js";
import type { PlanStatus } from "./plan-status.js";

const PAID_STATUSES: readonly string[] = ["active", "trialing"];

/** What the agent asks D1: the organization's plan and whether a workspace runs on its own key. */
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

  ownKey(org: OrgId, workspace: WorkspaceId): Promise<boolean> {
    return ownKeyEnabled(this.db, org, workspace);
  }

  /**
   * The switch is per workspace: one workspace's admins never move another workspace of the org.
   * A workspace moving to credits in a cycle whose invoice was paid on own key grants that
   * cycle's included credits, once per subscription and period: flipping back and forth never
   * grants twice, and a period whose invoice has not been processed yet is left to that invoice.
   */
  async setOwnKey(
    org: OrgId,
    workspace: WorkspaceId,
    ownKey: boolean,
    setBy: MemberId,
    now: number,
  ): Promise<void> {
    await setOwnKey(this.db, org, workspace, ownKey, setBy, now);
    if (!(await orgRunsOnOwnKey(this.db, org))) await this.grantCycle(org, now);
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
        !row.refusedAt &&
        row.currentPeriodEnd !== null,
    );
    const end = sub?.currentPeriodEnd;
    // Near a renewal Stripe moves the period before the new invoice is paid: until that invoice
    // is in, the period still holds the last cycle's credits and the invoice grants the next.
    if (!sub || end === null || end === undefined || sub.paidPeriodEnd !== end) return;
    if (sub.creditedPeriodEnd === end) return;
    await this.ledger.append(org, {
      kind: "grant",
      amount: PLAN_INCLUDED_CREDITS,
      idempotencyKey: `grant:cycle:${sub.stripeSubscriptionId}:${String(end)}`,
      createdAt: now,
    });
    await this.db
      .update(subscriptions)
      .set({ creditedPeriodEnd: end })
      .where(eq(subscriptions.stripeSubscriptionId, sub.stripeSubscriptionId))
      .run();
  }
}
