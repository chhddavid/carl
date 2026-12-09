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
 * Whether every workspace linked to the organization runs on its own key, so the plan's included
 * credits would go unused. An organization with no workspace keeps its credits.
 */
export async function orgRunsOnOwnKey(db: Database, org: OrgId): Promise<boolean> {
  const row = await db
    .select({
      workspaces: sql<number>`count(*)`,
      ownKey: sql<number>`count(${workspaceAiSettings.teamId})`,
    })
    .from(slackInstallations)
    .leftJoin(
      workspaceAiSettings,
      and(
        eq(workspaceAiSettings.teamId, slackInstallations.teamId),
        eq(workspaceAiSettings.orgId, org),
        eq(workspaceAiSettings.ownKey, true),
      ),
    )
    .where(eq(slackInstallations.orgId, org))
    .get();
  return row !== undefined && row.workspaces > 0 && row.ownKey === row.workspaces;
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
