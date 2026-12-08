import { memberId, orgId, workspaceId } from "@carl/core";
import type { OrgId } from "@carl/core";
import type { Agent } from "agents";
import { z } from "zod";

export const memoryTextLimit = 300;
const factsPerChannel = 30;
const factId = z.int().positive();
const factText = z.string().trim().min(1).max(memoryTextLimit);

export const memoryScope = z.object({
  workspaceId,
  orgId: orgId.optional(),
  channelId: z.string().min(1),
});
export type MemoryScope = z.output<typeof memoryScope>;

const memoryChange = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("save"), text: factText, eventId: z.string().min(1) }),
  z.object({ kind: z.literal("edit"), id: factId, text: factText }),
  z.object({ kind: z.literal("delete"), id: factId }),
]);
export type MemoryChange = z.input<typeof memoryChange>;

const memorySource = z.object({ memberId, messageTs: z.string().min(1) });
export type MemorySource = z.output<typeof memorySource>;

const fact = z.object({ id: factId, text: factText });
const channelFact = fact.extend({ channelId: z.string().min(1) });
const countRow = z.object({ total: z.int().nonnegative() });

export class WorkspaceMemory {
  constructor(private readonly sql: Agent<Env>["sql"]) {
    sql`CREATE TABLE IF NOT EXISTS channel_memories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      author_id TEXT NOT NULL,
      source_ts TEXT NOT NULL,
      event_id TEXT NOT NULL,
      fact TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      UNIQUE (account, channel_id, event_id)
    )`;
  }

  list({ orgId, channelId }: MemoryScope) {
    const account = this.account(orgId);
    return fact.array().parse(this.sql`SELECT id, fact AS text FROM channel_memories
      WHERE account = ${account} AND channel_id = ${channelId} ORDER BY id DESC`);
  }

  change(scope: MemoryScope, action: MemoryChange, source: MemorySource) {
    const { channelId } = scope;
    const account = this.account(scope.orgId);
    const { memberId: author, messageTs } = memorySource.parse(source);
    const change = memoryChange.parse(action);
    switch (change.kind) {
      case "save": {
        const existing = this.sql`SELECT id FROM channel_memories
          WHERE account = ${account} AND channel_id = ${channelId} AND event_id = ${change.eventId}`;
        if (existing.length) return { kind: "saved" as const, id: factId.parse(existing[0]?.id) };
        const saved = this.sql`INSERT INTO channel_memories (
          account, channel_id, author_id, source_ts, event_id, fact, created_at
        ) SELECT ${account}, ${channelId}, ${author}, ${messageTs}, ${change.eventId}, ${change.text}, ${Date.now()}
          WHERE (SELECT COUNT(*) FROM channel_memories WHERE account = ${account} AND channel_id = ${channelId})
            < ${factsPerChannel} RETURNING id`;
        if (!saved.length) return { kind: "full" as const };
        return { kind: "saved" as const, id: factId.parse(saved[0]?.id) };
      }
      case "edit": {
        const rows = this.sql`UPDATE channel_memories SET fact = ${change.text}
          WHERE id = ${change.id} AND account = ${account} AND channel_id = ${channelId}
            AND author_id = ${author} RETURNING id`;
        return { kind: rows.length ? ("edited" as const) : ("unavailable" as const) };
      }
      case "delete": {
        const rows = this.sql`DELETE FROM channel_memories
          WHERE id = ${change.id} AND account = ${account} AND channel_id = ${channelId}
            AND author_id = ${author} RETURNING id`;
        return { kind: rows.length ? ("deleted" as const) : ("unavailable" as const) };
      }
    }
  }

  /** Newest first, across channels, for App Home. */
  listAll(org: OrgId | undefined, limit: number) {
    const account = this.account(org);
    const facts = channelFact.array().parse(
      this.sql`SELECT id, channel_id AS channelId, fact AS text FROM channel_memories
        WHERE account = ${account} ORDER BY id DESC LIMIT ${limit}`,
    );
    const [count] = this.sql`SELECT COUNT(*) AS total FROM channel_memories
      WHERE account = ${account}`;
    return { facts, total: countRow.parse(count).total };
  }

  /** Admins may delete any fact; the caller checks the actor is an admin. */
  deleteAsAdmin(org: OrgId | undefined, channelId: string, id: number) {
    const account = this.account(org);
    const rows = this.sql`DELETE FROM channel_memories
      WHERE id = ${factId.parse(id)} AND account = ${account} AND channel_id = ${channelId}
      RETURNING id`;
    return rows.length > 0;
  }

  clear(org: OrgId) {
    const account = this.account(org);
    this.sql`DELETE FROM channel_memories WHERE account = ${account}`;
  }

  private account(org?: OrgId) {
    return org === undefined ? "selfhost" : `hosted:${org}`;
  }
}
