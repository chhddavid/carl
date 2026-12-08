import { memberId } from "@carl/core";
import type { MemberId } from "@carl/core";
import type { Agent } from "agents";
import { z } from "zod";

/** How long a viewed channel stays usable after Slack last reported it. */
const viewedChannelTtlMs = 30 * 60 * 1_000;
/** Minimum gap between suggested-prompt updates for one member, unless their channel changed. */
const promptIntervalMs = 10 * 60 * 1_000;

const channelId = z.string().min(1);
const viewedRow = z.object({ channel_id: channelId });
const promptRow = z.object({ channel_id: z.string(), set_at: z.int() });

/**
 * Per-member state for Slack's agent surfaces, stored in one workspace's Durable Object, so rows
 * from different workspaces never share a table. Rows are keyed by member and overwritten.
 */
export class WorkspaceContext {
  constructor(
    private readonly sql: Agent<Env>["sql"],
    private readonly clock: () => number = Date.now,
  ) {
    sql`CREATE TABLE IF NOT EXISTS viewed_channels (
      member_id TEXT PRIMARY KEY NOT NULL,
      channel_id TEXT NOT NULL,
      seen_at INTEGER NOT NULL
    )`;
    sql`CREATE TABLE IF NOT EXISTS suggested_prompts (
      member_id TEXT PRIMARY KEY NOT NULL,
      channel_id TEXT NOT NULL,
      set_at INTEGER NOT NULL
    )`;
  }

  /** Records the channel a member is viewing, or forgets it when Slack reports none. */
  record(member: MemberId, channel?: string) {
    const id = memberId.parse(member);
    if (channel === undefined) {
      this.sql`DELETE FROM viewed_channels WHERE member_id = ${id}`;
      return;
    }
    this.sql`INSERT INTO viewed_channels (member_id, channel_id, seen_at)
      VALUES (${id}, ${channelId.parse(channel)}, ${this.clock()})
      ON CONFLICT (member_id) DO UPDATE SET
        channel_id = excluded.channel_id, seen_at = excluded.seen_at`;
  }

  /** The member's viewed channel, if Slack reported it within the last 30 minutes. */
  current(member: MemberId): string | undefined {
    const rows = this.sql`SELECT channel_id FROM viewed_channels
      WHERE member_id = ${memberId.parse(member)} AND seen_at > ${this.clock() - viewedChannelTtlMs}`;
    return viewedRow.optional().parse(rows[0])?.channel_id;
  }

  /**
   * Claims a suggested-prompt update for the member. Returns false when one was set less than
   * ten minutes ago for the same viewed channel, so frequent opens stay under Slack's rate limit.
   */
  claimPrompts(member: MemberId, channel?: string): boolean {
    const id = memberId.parse(member);
    const viewed = channel ?? "";
    const now = this.clock();
    const rows = this.sql`SELECT channel_id, set_at FROM suggested_prompts WHERE member_id = ${id}`;
    const last = promptRow.optional().parse(rows[0]);
    if (last?.channel_id === viewed && last.set_at > now - promptIntervalMs) return false;
    this.sql`INSERT INTO suggested_prompts (member_id, channel_id, set_at)
      VALUES (${id}, ${viewed}, ${now})
      ON CONFLICT (member_id) DO UPDATE SET
        channel_id = excluded.channel_id, set_at = excluded.set_at`;
    return true;
  }

  cleanup() {
    const now = this.clock();
    this.sql`DELETE FROM viewed_channels WHERE seen_at <= ${now - viewedChannelTtlMs}`;
    this.sql`DELETE FROM suggested_prompts WHERE set_at <= ${now - promptIntervalMs}`;
  }
}
