import type { MemberId, OrgId, WorkspaceId } from "@carl/core";
import { createDb } from "@carl/db";
import { ownKeyEnabled, setOwnKey } from "./own-key.js";
import { planStatus } from "./plan-status.js";
import type { PlanStatus } from "./plan-status.js";

/** What the agent asks D1: the organization's plan and whether a workspace runs on its own key. */
export class HostedAccess {
  private readonly db: ReturnType<typeof createDb>;

  constructor(d1: D1Database) {
    this.db = createDb(d1);
  }

  plan(org: OrgId): Promise<PlanStatus> {
    return planStatus(this.db, org);
  }

  ownKey(org: OrgId, workspace: WorkspaceId): Promise<boolean> {
    return ownKeyEnabled(this.db, org, workspace);
  }

  setOwnKey(
    org: OrgId,
    workspace: WorkspaceId,
    ownKey: boolean,
    setBy: MemberId,
    now: number,
  ): Promise<void> {
    return setOwnKey(this.db, org, workspace, ownKey, setBy, now);
  }
}
