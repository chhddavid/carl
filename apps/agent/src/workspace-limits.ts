import { memberId, microUsd, workspaceId } from "@carl/core";
import type { MemberId, MicroUsd } from "@carl/core";
import type { Agent } from "agents";
import { z } from "zod";

const amount = z.int().nonnegative().transform(microUsd);
const limitRow = z.object({ limit: amount });
const overrideRow = z.object({
  memberId,
  limit: amount,
  setBy: memberId.nullable(),
  updatedAt: z.int().nonnegative(),
});
const settingRow = z.object({ limit: amount.nullable() });
const defaultKey = "default_member_limit";

/** A stored workspace default: a limit, explicitly no limit, or unset (use configuration). */
const defaultLimit = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("limit"), amount }),
  z.object({ kind: z.literal("none") }),
  z.object({ kind: z.literal("inherit") }),
]);
export type DefaultLimit = z.output<typeof defaultLimit>;

// WorkspaceAgent RPC arguments. Callers check that the actor is an admin before changes.
export const usageRequest = z.object({ workspaceId, memberId, includeWorkspace: z.boolean() });
export const memberLimitChange = z.object({
  workspaceId,
  memberId,
  setBy: memberId,
  /** null removes the override, so the workspace default applies. */
  limit: amount.nullable(),
});
export const defaultLimitChange = z.object({ workspaceId, setBy: memberId, setting: defaultLimit });

/** Per-member monthly limits for one workspace, kept in the WorkspaceAgent's SQLite. */
export class WorkspaceLimits {
  constructor(
    private readonly sql: Agent<Env>["sql"],
    private readonly configDefault: MicroUsd | undefined,
  ) {
    sql`CREATE TABLE IF NOT EXISTS member_limits (
      member_id TEXT PRIMARY KEY NOT NULL,
      limit_micro_usd INTEGER NOT NULL CHECK (limit_micro_usd >= 0),
      set_by TEXT,
      updated_at INTEGER NOT NULL
    )`;
    // A row with a NULL limit means "no default"; no row means "use the configured default".
    sql`CREATE TABLE IF NOT EXISTS spend_settings (
      key TEXT PRIMARY KEY NOT NULL,
      limit_micro_usd INTEGER CHECK (limit_micro_usd IS NULL OR limit_micro_usd >= 0),
      set_by TEXT,
      updated_at INTEGER NOT NULL
    )`;
  }

  /** Member override, then the workspace default, then configuration, then no limit. */
  memberLimit(member: MemberId): MicroUsd | undefined {
    const [row] = this.sql`SELECT limit_micro_usd AS "limit" FROM member_limits
      WHERE member_id = ${member}`;
    return row === undefined ? this.defaultLimit() : limitRow.parse(row).limit;
  }

  defaultLimit(): MicroUsd | undefined {
    const setting = this.defaultSetting();
    if (setting.kind === "inherit") return this.configDefault;
    return setting.kind === "limit" ? setting.amount : undefined;
  }

  defaultSetting(): DefaultLimit {
    const [row] = this.sql`SELECT limit_micro_usd AS "limit" FROM spend_settings
      WHERE key = ${defaultKey}`;
    if (row === undefined) return { kind: "inherit" };
    const { limit } = settingRow.parse(row);
    return limit === null ? { kind: "none" } : { kind: "limit", amount: limit };
  }

  setMember(member: MemberId, limit: MicroUsd | null, setBy: MemberId, now: number) {
    if (limit === null) {
      this.sql`DELETE FROM member_limits WHERE member_id = ${member}`;
      return;
    }
    this.sql`INSERT INTO member_limits (member_id, limit_micro_usd, set_by, updated_at)
      VALUES (${member}, ${limit}, ${setBy}, ${now})
      ON CONFLICT (member_id) DO UPDATE SET limit_micro_usd = excluded.limit_micro_usd,
        set_by = excluded.set_by, updated_at = excluded.updated_at`;
  }

  setDefault(setting: DefaultLimit, setBy: MemberId, now: number) {
    if (setting.kind === "inherit") {
      this.sql`DELETE FROM spend_settings WHERE key = ${defaultKey}`;
      return;
    }
    const limit = setting.kind === "limit" ? setting.amount : null;
    this.sql`INSERT INTO spend_settings (key, limit_micro_usd, set_by, updated_at)
      VALUES (${defaultKey}, ${limit}, ${setBy}, ${now})
      ON CONFLICT (key) DO UPDATE SET limit_micro_usd = excluded.limit_micro_usd,
        set_by = excluded.set_by, updated_at = excluded.updated_at`;
  }

  overrides() {
    return overrideRow.array().parse(
      this.sql`SELECT member_id AS memberId, limit_micro_usd AS "limit", set_by AS setBy,
        updated_at AS updatedAt FROM member_limits ORDER BY member_id`,
    );
  }
}
