import type { MemberId, OrgId } from "@carl/core";
import { orgAiSettings } from "@carl/db";
import type { createDb } from "@carl/db";
import { eq } from "drizzle-orm";

type Database = ReturnType<typeof createDb>;

/** Whether the organization runs on its own AI key. No row means Carl's credits. */
export async function ownKeyEnabled(db: Database, org: OrgId): Promise<boolean> {
  const row = await db
    .select({ ownKey: orgAiSettings.ownKey })
    .from(orgAiSettings)
    .where(eq(orgAiSettings.orgId, org))
    .get();
  return row?.ownKey ?? false;
}

export async function setOwnKey(
  db: Database,
  org: OrgId,
  ownKey: boolean,
  setBy: MemberId,
  now: number,
): Promise<void> {
  await db
    .insert(orgAiSettings)
    .values({ orgId: org, ownKey, setBy, updatedAt: now })
    .onConflictDoUpdate({
      target: orgAiSettings.orgId,
      set: { ownKey, setBy, updatedAt: now },
    })
    .run();
}
