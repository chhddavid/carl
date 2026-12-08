import type { PublicMessage } from "@carl/slack";
import { z } from "zod";
import { batchSize, clearKnowledge, createKnowledgeTables, day, hour } from "./knowledge-schema.js";

const install = z.object({
  generation: z.string(),
  installed_at: z.number(),
  workspace_url: z.string().nullable(),
  list_after: z.number(),
  list_cursor: z.string(),
  scan_at: z.number(),
  history_after: z.number(),
  retry_after: z.number(),
  model_after: z.number(),
});
const channel = z.object({
  channel: z.string(),
  state: z.number(),
  oldest_ts: z.string(),
});
const bufferRow = z.object({
  ts: z.string(),
  user: z.string(),
  thread_ts: z.string().nullable(),
  text: z.string(),
});

export type BufferRow = z.output<typeof bufferRow>;

export class WorkspaceKnowledge {
  private readonly sql: SqlStorage;

  constructor(private readonly storage: DurableObjectStorage) {
    this.sql = storage.sql;
    createKnowledgeTables(this.sql);
  }

  expireBuffers(now: number, disabled: boolean) {
    const accounts = z
      .object({ account: z.string() })
      .array()
      .parse(this.sql.exec("SELECT account FROM knowledge_install").toArray());
    for (const { account } of accounts) {
      this.sql.exec(
        "DELETE FROM knowledge_buffer WHERE account = ? AND received_at <= ?",
        account,
        disabled ? now : now - day,
      );
    }
  }

  forAccount(account: string) {
    return new KnowledgeAccount(this.storage, account);
  }
}

class KnowledgeAccount {
  readonly sql: SqlStorage;

  constructor(
    readonly storage: DurableObjectStorage,
    readonly account: string,
  ) {
    this.sql = storage.sql;
  }

  current() {
    return install
      .optional()
      .parse(
        this.sql
          .exec("SELECT * FROM knowledge_install WHERE account = ?", this.account)
          .toArray()[0],
      );
  }

  start(generation: string, now: number) {
    this.storage.transactionSync(() => {
      const current = this.current();
      if (current?.generation === generation) return;
      if (current) this.clear();
      this.sql.exec(
        "INSERT INTO knowledge_install (account, generation, installed_at) VALUES (?, ?, ?)",
        this.account,
        generation,
        now,
      );
    });
  }

  clear() {
    clearKnowledge(this.sql, this.account);
  }

  /**
   * Replaces the public channels an admin chose for learning. A reinstall keeps the choice, so
   * only an uninstall removes it. Newly chosen channels are queued so the next tick joins them.
   * Carl joins a chosen channel once: after someone removes him, only choosing it again or an
   * invite brings him back.
   */
  choose(channels: readonly string[], chosenBy: string, now: number) {
    this.storage.transactionSync(() => {
      this.sql.exec(
        `DELETE FROM knowledge_choice WHERE account = ?
        AND channel NOT IN (SELECT value FROM json_each(?))`,
        this.account,
        JSON.stringify(channels),
      );
      const started = Boolean(this.current());
      for (const id of channels) {
        const added = this.sql
          .exec(
            `INSERT INTO knowledge_choice (account, channel, chosen_by, chosen_at) VALUES (?, ?, ?, ?)
            ON CONFLICT DO NOTHING RETURNING channel`,
            this.account,
            id,
            chosenBy,
            now,
          )
          .toArray().length;
        if (added && started)
          this.sql.exec(
            `INSERT INTO knowledge_cursor (account, channel, state, seen_at) VALUES (?, ?, 1, ?)
            ON CONFLICT (account, channel) DO UPDATE SET state = 1, seen_at = excluded.seen_at
            WHERE knowledge_cursor.state < 1`,
            this.account,
            id,
            now,
          );
      }
    });
  }

  chosen() {
    return z
      .string()
      .array()
      .parse(
        this.sql
          .exec(
            "SELECT channel FROM knowledge_choice WHERE account = ? ORDER BY channel",
            this.account,
          )
          .toArray()
          .map((row) => row.channel),
      );
  }

  /** Chosen channels Carl has not joined yet. */
  toJoin() {
    return new Set(
      z
        .string()
        .array()
        .parse(
          this.sql
            .exec(
              "SELECT channel FROM knowledge_choice WHERE account = ? AND joined_at IS NULL",
              this.account,
            )
            .toArray()
            .map((row) => row.channel),
        ),
    );
  }

  joined(channelId: string, now: number) {
    this.sql.exec(
      "UPDATE knowledge_choice SET joined_at = ? WHERE account = ? AND channel = ? AND joined_at IS NULL",
      now,
      this.account,
      channelId,
    );
  }

  forgetChoice() {
    this.sql.exec("DELETE FROM knowledge_choice WHERE account = ?", this.account);
  }

  setUrl(url: string) {
    this.sql.exec(
      "UPDATE knowledge_install SET workspace_url = ? WHERE account = ?",
      url,
      this.account,
    );
  }

  pause(until: number) {
    this.sql.exec(
      "UPDATE knowledge_install SET retry_after = MAX(retry_after, ?) WHERE account = ?",
      until,
      this.account,
    );
  }

  historyAfter(until: number) {
    this.sql.exec(
      "UPDATE knowledge_install SET history_after = ? WHERE account = ?",
      until,
      this.account,
    );
  }

  modelAfter(until: number) {
    this.sql.exec(
      "UPDATE knowledge_install SET model_after = ? WHERE account = ?",
      until,
      this.account,
    );
  }

  restrict(channelId: string, now: number) {
    this.storage.transactionSync(() => {
      this.channel(channelId, -1, false, now);
      this.sql.exec(
        "DELETE FROM knowledge_buffer WHERE account = ? AND channel = ?",
        this.account,
        channelId,
      );
    });
  }

  signal(channelId: string, now: number, refresh = false) {
    this.sql.exec(
      `INSERT INTO knowledge_cursor (account, channel, seen_at)
      VALUES (?, ?, ?) ON CONFLICT (account, channel) DO UPDATE SET state = 0 WHERE ? = 1 AND knowledge_cursor.state < 2`,
      this.account,
      channelId,
      now,
      Number(refresh),
    );
  }

  channel(channelId: string, state: number, shared: boolean, seenAt: number) {
    this.sql.exec(
      `INSERT INTO knowledge_cursor (account, channel, state, shared, seen_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (account, channel) DO UPDATE SET state = excluded.state, shared = excluded.shared,
      seen_at = MAX(seen_at, excluded.seen_at)`,
      this.account,
      channelId,
      state,
      Number(shared),
      seenAt,
    );
  }

  scanned(cursor: string, scanAt: number, now: number) {
    this.storage.transactionSync(() => {
      if (!cursor) {
        this.sql.exec(
          `UPDATE knowledge_cursor SET state = -1 WHERE account = ? AND state > 0 AND seen_at < ?`,
          this.account,
          scanAt,
        );
        this.sql.exec(
          `DELETE FROM knowledge_buffer WHERE account = ? AND channel IN (
          SELECT channel FROM knowledge_cursor WHERE account = ? AND state = -1
        )`,
          this.account,
          this.account,
        );
      }
      this.sql.exec(
        "UPDATE knowledge_install SET list_cursor = ?, scan_at = ?, list_after = ? WHERE account = ?",
        cursor,
        scanAt,
        cursor ? now : now + hour,
        this.account,
      );
    });
  }

  nextChannel() {
    return channel.optional().parse(
      this.sql
        .exec(
          `SELECT channel, state, oldest_ts FROM knowledge_cursor
      WHERE account = ? AND state >= 0 AND (state < 2 OR done = 0)
      ORDER BY state < 2 DESC, attempted_at, channel LIMIT 1`,
          this.account,
        )
        .toArray()[0],
    );
  }

  attempted(channelId: string, now: number) {
    this.sql.exec(
      "UPDATE knowledge_cursor SET attempted_at = ? WHERE account = ? AND channel = ?",
      now,
      this.account,
      channelId,
    );
  }

  backfillDone() {
    const current = this.current();
    return Boolean(current?.scan_at && !current.list_cursor && !this.nextChannel());
  }

  observe(channelId: string, messages: readonly PublicMessage[], now: number) {
    this.storage.transactionSync(() => {
      this.buffer(channelId, messages, now);
    });
  }

  backfill(
    channelId: string,
    messages: readonly PublicMessage[],
    oldest: string,
    done: boolean,
    now: number,
  ) {
    this.storage.transactionSync(() => {
      this.buffer(channelId, messages, now);
      this.sql.exec(
        "UPDATE knowledge_cursor SET oldest_ts = ?, done = ? WHERE account = ? AND channel = ?",
        oldest,
        Number(done),
        this.account,
        channelId,
      );
    });
  }

  prune(now: number, days: number) {
    this.sql.exec(
      "DELETE FROM knowledge_activity WHERE account = ? AND at < ?",
      this.account,
      now - (Math.max(days, 7) + 2) * day,
    );
  }

  due(now: number) {
    return z
      .string()
      .array()
      .parse(
        this.sql
          .exec(
            `SELECT b.channel FROM knowledge_buffer b
      JOIN knowledge_cursor c ON c.account = b.account AND c.channel = b.channel
      WHERE b.account = ? AND c.state = 2 GROUP BY b.channel
      HAVING COUNT(*) >= ? OR MIN(b.received_at) <= ? ORDER BY MIN(b.received_at) LIMIT 4`,
            this.account,
            batchSize,
            now - 2 * hour,
          )
          .toArray()
          .map((row) => row.channel),
      );
  }

  batch(channelId: string) {
    return bufferRow.array().parse(
      this.sql
        .exec(
          `SELECT ts, user, thread_ts, text FROM knowledge_buffer
      WHERE account = ? AND channel = ? ORDER BY received_at, ts LIMIT ?`,
          this.account,
          channelId,
          batchSize,
        )
        .toArray(),
    );
  }

  discard(channelId: string, rows: readonly BufferRow[]) {
    for (const { ts } of rows) {
      this.sql.exec(
        "DELETE FROM knowledge_buffer WHERE account = ? AND channel = ? AND ts = ?",
        this.account,
        channelId,
        ts,
      );
    }
  }

  private buffer(channelId: string, messages: readonly PublicMessage[], now: number) {
    for (const { ts, user, thread_ts, text } of messages) {
      const at = Math.floor(Number(ts) * 1000);
      if (!text.trim() || at > now + hour) continue;
      const fresh = this.sql
        .exec(
          `INSERT INTO knowledge_activity (account, channel, ts, at) VALUES (?, ?, ?, ?)
        ON CONFLICT DO NOTHING RETURNING ts`,
          this.account,
          channelId,
          ts,
          at,
        )
        .toArray();
      if (!fresh.length) continue;
      this.sql.exec(
        `INSERT INTO knowledge_buffer (account, channel, ts, user, thread_ts, text, received_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`,
        this.account,
        channelId,
        ts,
        user,
        thread_ts ?? null,
        text.slice(0, 2_000),
        now,
      );
      this.sql.exec(
        "UPDATE knowledge_cursor SET newest_ts = MAX(newest_ts, ?) WHERE account = ? AND channel = ?",
        ts,
        this.account,
        channelId,
      );
    }
  }
}

export type KnowledgeStore = ReturnType<WorkspaceKnowledge["forAccount"]>;
