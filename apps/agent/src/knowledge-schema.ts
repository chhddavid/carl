import type { OrgId } from "@carl/core";
import { z } from "zod";

export const hour = 3_600_000;
export const day = 24 * hour;
export const batchSize = 40;
const factId = z.int().positive();
const text = (max: number) => z.string().trim().min(1).max(max);
const evidence = z.array(z.string()).min(1).max(8);

export const extraction = z.object({
  entities: z
    .array(
      z.object({
        key: text(40),
        existing_id: factId.nullable(),
        kind: z.enum(["person", "project", "customer", "decision", "topic"]),
        name: text(100),
        aliases: z.array(text(100)).max(8),
        summary: z.string().max(300),
        slack_user_id: z.string().nullable(),
      }),
    )
    .max(30),
  facts: z
    .array(
      z.object({
        subject: text(40),
        predicate: text(80),
        object: text(40).nullable(),
        text: text(200),
        valid_from: z.string().nullable(),
        supersedes_fact_id: factId.nullable(),
        confidence: z.number().min(0).max(1),
        evidence_ts: evidence,
      }),
    )
    .max(30),
  digest: z.object({ text: text(600), evidence_ts: evidence }).nullable(),
});
export type Extraction = z.output<typeof extraction>;

export const ideaOutput = z.object({
  ideas: z
    .array(
      z.object({
        text: text(280),
        usefulness: z.number().min(0).max(1),
        source_ids: z
          .array(z.int().refine((id) => id !== 0))
          .min(1)
          .max(4),
        channel_id: z.string().nullable(),
      }),
    )
    .max(3),
});
export type IdeaOutput = z.output<typeof ideaOutput>;

export function knowledgeAccount(org?: OrgId) {
  return org === undefined ? "selfhost" : `hosted:${org}`;
}

export function createKnowledgeTables(sql: SqlStorage) {
  sql.exec(`CREATE TABLE IF NOT EXISTS knowledge_install (
    account TEXT PRIMARY KEY, generation TEXT NOT NULL, installed_at INTEGER NOT NULL,
    workspace_url TEXT, list_after INTEGER NOT NULL DEFAULT 0, list_cursor TEXT NOT NULL DEFAULT '',
    scan_at INTEGER NOT NULL DEFAULT 0, history_after INTEGER NOT NULL DEFAULT 0,
    retry_after INTEGER NOT NULL DEFAULT 0, model_after INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS knowledge_cursor (
    account TEXT NOT NULL, channel TEXT NOT NULL, state INTEGER NOT NULL DEFAULT 0,
    shared INTEGER NOT NULL DEFAULT 0, seen_at INTEGER NOT NULL DEFAULT 0,
    oldest_ts TEXT NOT NULL DEFAULT '', newest_ts TEXT NOT NULL DEFAULT '',
    done INTEGER NOT NULL DEFAULT 0, attempted_at INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (account, channel)
  );
  CREATE TABLE IF NOT EXISTS knowledge_activity (
    account TEXT NOT NULL, channel TEXT NOT NULL, ts TEXT NOT NULL, at INTEGER NOT NULL,
    PRIMARY KEY (account, channel, ts)
  );
  CREATE INDEX IF NOT EXISTS knowledge_activity_recent ON knowledge_activity (account, at, channel);
  CREATE TABLE IF NOT EXISTS knowledge_buffer (
    account TEXT NOT NULL, channel TEXT NOT NULL, ts TEXT NOT NULL, user TEXT NOT NULL,
    thread_ts TEXT, text TEXT NOT NULL, received_at INTEGER NOT NULL,
    PRIMARY KEY (account, channel, ts)
  );
  CREATE TABLE IF NOT EXISTS knowledge_entity (
    id INTEGER PRIMARY KEY AUTOINCREMENT, account TEXT NOT NULL, kind TEXT NOT NULL,
    name TEXT NOT NULL, normalized TEXT NOT NULL, aliases TEXT NOT NULL, summary TEXT NOT NULL,
    slack_user_id TEXT, updated_at INTEGER NOT NULL, UNIQUE (account, kind, normalized)
  );
  CREATE TABLE IF NOT EXISTS knowledge_fact (
    id INTEGER PRIMARY KEY AUTOINCREMENT, account TEXT NOT NULL, subject INTEGER NOT NULL,
    predicate TEXT NOT NULL, object INTEGER, text TEXT NOT NULL, normalized TEXT NOT NULL,
    valid_from INTEGER NOT NULL, invalid_at INTEGER, observed_at INTEGER NOT NULL,
    confidence REAL NOT NULL, superseded_by INTEGER, forgotten INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS knowledge_fact_account ON knowledge_fact (account, invalid_at);
  CREATE TABLE IF NOT EXISTS knowledge_evidence (
    account TEXT NOT NULL, fact_id INTEGER NOT NULL, channel TEXT NOT NULL, ts TEXT NOT NULL,
    permalink TEXT NOT NULL, PRIMARY KEY (account, fact_id, channel, ts)
  );
  CREATE INDEX IF NOT EXISTS knowledge_evidence_channel ON knowledge_evidence (account, channel, fact_id);
  CREATE TABLE IF NOT EXISTS knowledge_digest (
    account TEXT NOT NULL, channel TEXT NOT NULL, text TEXT NOT NULL, permalinks TEXT NOT NULL,
    period_start INTEGER NOT NULL, period_end INTEGER NOT NULL, updated_at INTEGER NOT NULL,
    PRIMARY KEY (account, channel)
  );
  CREATE TABLE IF NOT EXISTS knowledge_idea (
    account TEXT NOT NULL, batch TEXT NOT NULL, slot INTEGER NOT NULL, text TEXT NOT NULL,
    sources TEXT NOT NULL, audience TEXT NOT NULL, destination TEXT NOT NULL,
    status TEXT NOT NULL, created_at INTEGER NOT NULL, sent_at INTEGER,
    PRIMARY KEY (account, batch, slot)
  );
  CREATE TABLE IF NOT EXISTS knowledge_choice (
    account TEXT NOT NULL, channel TEXT NOT NULL, chosen_by TEXT NOT NULL, chosen_at INTEGER NOT NULL,
    joined_at INTEGER,
    PRIMARY KEY (account, channel)
  );
  CREATE TABLE IF NOT EXISTS knowledge_mute (
    account TEXT NOT NULL, audience TEXT NOT NULL, destination TEXT NOT NULL,
    PRIMARY KEY (account, audience, destination)
  );
  CREATE VIRTUAL TABLE IF NOT EXISTS knowledge_fts USING fts5(
    text, account UNINDEXED, tokenize='unicode61 remove_diacritics 2'
  );`);
}

export function clearKnowledge(sql: SqlStorage, account: string) {
  for (const table of [
    "install",
    "cursor",
    "activity",
    "buffer",
    "entity",
    "fact",
    "evidence",
    "digest",
    "idea",
    "mute",
    "fts",
  ]) {
    sql.exec(`DELETE FROM knowledge_${table} WHERE account = ?`, account);
  }
}

export function normalized(text: string) {
  return (
    text
      .toLowerCase()
      .normalize("NFKC")
      .match(/[\p{L}\p{N}]+/gu)
      ?.join(" ") ?? ""
  );
}

export function permalink(url: string, channel: string, ts: string) {
  return new URL(`/archives/${channel}/p${ts.replace(".", "")}`, url).href;
}
