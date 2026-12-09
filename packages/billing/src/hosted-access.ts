import type { MemberId, OrgId } from "@carl/core";
import { createDb } from "@carl/db";
import { ownKeyEnabled, setOwnKey } from "./own-key.js";
import { planStatus } from "./plan-status.js";
import type { PlanStatus } from "./plan-status.js";

/** What the agent asks D1 about an organization: its plan and whether it runs on its own key. */
export class HostedAccess {
  private readonly db: ReturnType<typeof createDb>;

  constructor(d1: D1Database) {
    this.db = createDb(d1);
  }

  plan(org: OrgId): Promise<PlanStatus> {
    return planStatus(this.db, org);
  }

  ownKey(org: OrgId): Promise<boolean> {
    return ownKeyEnabled(this.db, org);
  }

  setOwnKey(org: OrgId, ownKey: boolean, setBy: MemberId, now: number): Promise<void> {
    return setOwnKey(this.db, org, ownKey, setBy, now);
  }
}
