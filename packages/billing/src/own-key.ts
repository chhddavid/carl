import type { MemberId, OrgId, WorkspaceId } from "@carl/core";
import { slackInstallations, workspaceAiSettings } from "@carl/db";
import type { createDb } from "@carl/db";
import { and, eq, sql } from "drizzle-orm";

type Database = ReturnType<typeof createDb>;

/**
 * Whether the workspace runs on its own AI key for this organization. No row, or a row left by
 * another organization the workspace was linked to, means Carl's credits.
 */
export async function ownKeyEnabled(
  db: Database,
  org: OrgId,
  workspace: WorkspaceId,
): Promise<boolean> {
  const row = await db
    .select({ ownKey: workspaceAiSettings.ownKey })
    .from(workspaceAiSettings)
    .where(and(eq(workspaceAiSettings.teamId, workspace), eq(workspaceAiSettings.orgId, org)))
    .get();
  return row?.ownKey ?? false;
}

/**
 * Whether the organization's included credits would go unused: some workspace chose its own key
 * and no linked workspace is still on Carl's credits.
 */
export async function orgRunsOnOwnKey(db: Database, org: OrgId): Promise<boolean> {
  const own = await db
    .select({ count: sql<number>`count(*)` })
    .from(workspaceAiSettings)
    .where(and(eq(workspaceAiSettings.orgId, org), eq(workspaceAiSettings.ownKey, true)))
    .get();
  if (!own?.count) return false;
  const onCredits = await db
    .select({ count: sql<number>`count(*)` })
    .from(slackInstallations)
    .leftJoin(
      workspaceAiSettings,
      and(
        eq(workspaceAiSettings.teamId, slackInstallations.teamId),
        eq(workspaceAiSettings.orgId, org),
        eq(workspaceAiSettings.ownKey, true),
      ),
    )
    .where(and(eq(slackInstallations.orgId, org), sql`${workspaceAiSettings.teamId} IS NULL`))
    .get();
  return (onCredits?.count ?? 0) === 0;
}

export async function setOwnKey(
  db: Database,
  org: OrgId,
  workspace: WorkspaceId,
  ownKey: boolean,
  setBy: MemberId,
  now: number,
): Promise<void> {
  await db
    .insert(workspaceAiSettings)
    .values({ teamId: workspace, orgId: org, ownKey, setBy, updatedAt: now })
    .onConflictDoUpdate({
      target: workspaceAiSettings.teamId,
      set: { orgId: org, ownKey, setBy, updatedAt: now },
    })
    .run();
}
