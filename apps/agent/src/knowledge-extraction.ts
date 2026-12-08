import { z } from "zod";
import { normalized, permalink } from "./knowledge-schema.js";
import type { Extraction } from "./knowledge-schema.js";
import type { candidates } from "./knowledge-query.js";
import type { BufferRow, KnowledgeStore } from "./workspace-knowledge.js";

const idRow = z.object({ id: z.number() });
const factCap = 2_000;

interface Batch {
  readonly channel: string;
  readonly messages: readonly BufferRow[];
  readonly candidates: ReturnType<typeof candidates>;
  readonly workspaceUrl: string;
}

export function forgetFact({ sql, account, storage }: KnowledgeStore, id: number, now: number) {
  return storage.transactionSync(() => {
    const fact = sql
      .exec(
        `UPDATE knowledge_fact SET invalid_at = COALESCE(invalid_at, ?), forgotten = 1
      WHERE account = ? AND id = ? AND forgotten = 0 RETURNING id`,
        now,
        account,
        id,
      )
      .toArray()[0];
    if (!fact) return false;
    sql.exec("DELETE FROM knowledge_fts WHERE account = ? AND rowid = ?", account, id);
    sql.exec(
      `DELETE FROM knowledge_digest WHERE account = ? AND channel IN (
      SELECT channel FROM knowledge_evidence WHERE account = ? AND fact_id = ?)`,
      account,
      account,
      id,
    );
    return true;
  });
}

export function applyExtraction(
  store: KnowledgeStore,
  batch: Batch,
  output: Extraction,
  now: number,
) {
  const { sql, account, storage } = store;
  const { channel, messages, workspaceUrl } = batch;
  const knownFacts = new Set(batch.candidates.facts.map(({ id }) => id));
  const timestamps = new Set(messages.map(({ ts }) => ts));
  const authors = new Set(messages.map(({ user }) => user));
  const sources = messages.map(({ text }) => normalized(text));
  const links = (ids: string[]) => [...new Set(ids)].filter((id) => timestamps.has(id));
  const paraphrased = (text: string) => {
    const value = normalized(text);
    return Boolean(
      value &&
      !sources.some(
        (source) =>
          source === value ||
          (value.length >= 45 && source.includes(value)) ||
          (source.length >= 45 && value.includes(source)),
      ),
    );
  };
  storage.transactionSync(() => {
    const entities = saveEntities(
      store,
      output,
      batch.candidates.entities,
      authors,
      paraphrased,
      now,
    );
    for (const fact of output.facts) {
      const subject = entities.get(fact.subject);
      const object = fact.object === null ? null : entities.get(fact.object);
      const evidence = links(fact.evidence_ts);
      if (
        subject === undefined ||
        object === undefined ||
        !evidence.length ||
        !paraphrased(fact.text)
      )
        continue;
      const key = normalized(fact.text);
      const existing = sql
        .exec(
          `SELECT id, forgotten FROM knowledge_fact WHERE account = ? AND subject = ?
        AND object IS ? AND normalized = ? AND (invalid_at IS NULL OR forgotten = 1) ORDER BY forgotten DESC LIMIT 1`,
          account,
          subject,
          object,
          key,
        )
        .toArray()[0];
      if (existing?.forgotten === 1) continue;
      const fromEvidence = Math.floor(Math.min(...evidence.map(Number)) * 1000);
      const date = fact.valid_from === null ? NaN : Date.parse(fact.valid_from);
      const validFrom = Number.isFinite(date) && date <= now ? date : fromEvidence;
      const saved =
        existing ??
        sql
          .exec(
            `INSERT INTO knowledge_fact (account, subject, predicate, object, text,
        normalized, valid_from, observed_at, confidence) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
            account,
            subject,
            fact.predicate,
            object,
            fact.text,
            key,
            validFrom,
            now,
            fact.confidence,
          )
          .toArray()[0];
      const { id } = idRow.parse(saved);
      if (!existing) {
        const previous = fact.supersedes_fact_id;
        const conflict = { id, subject, validFrom, predicate: fact.predicate };
        const outdated =
          previous !== null &&
          knownFacts.has(previous) &&
          resolveConflict(store, { ...conflict, previous }, now) === "outdated";
        if (!outdated) {
          sql.exec(
            "INSERT INTO knowledge_fts (rowid, text, account) VALUES (?, ?, ?)",
            id,
            fact.text,
            account,
          );
        }
      }
      for (const ts of evidence) {
        sql.exec(
          `INSERT OR IGNORE INTO knowledge_evidence (account, fact_id, channel, ts, permalink)
          VALUES (?, ?, ?, ?, ?)`,
          account,
          id,
          channel,
          ts,
          permalink(workspaceUrl, channel, ts),
        );
      }
    }

    const digest = output.digest;
    const evidence = digest && links(digest.evidence_ts);
    if (digest && evidence?.length && paraphrased(digest.text)) {
      const times = evidence.map((ts) => Math.floor(Number(ts) * 1000));
      sql.exec(
        `INSERT INTO knowledge_digest (account, channel, text, permalinks, period_start, period_end, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (account, channel) DO UPDATE SET text = excluded.text,
        permalinks = excluded.permalinks, period_start = excluded.period_start,
        period_end = excluded.period_end, updated_at = excluded.updated_at
        WHERE excluded.period_end >= knowledge_digest.period_end`,
        account,
        channel,
        digest.text,
        JSON.stringify(evidence.map((ts) => permalink(workspaceUrl, channel, ts))),
        Math.min(...times),
        Math.max(...times),
        now,
      );
    }
    sql.exec(
      `UPDATE knowledge_fact SET invalid_at = ? WHERE account = ? AND id IN (
      SELECT id FROM knowledge_fact WHERE account = ? AND invalid_at IS NULL
      ORDER BY confidence DESC, observed_at DESC, id DESC LIMIT -1 OFFSET ?
    )`,
      now,
      account,
      account,
      factCap,
    );
    sql.exec(
      `DELETE FROM knowledge_fts WHERE account = ? AND rowid IN (
      SELECT id FROM knowledge_fact WHERE account = ? AND invalid_at IS NOT NULL
    )`,
      account,
      account,
    );
    store.discard(channel, messages);
  });
}

/**
 * Keeps the fact with the later valid_from current. Backfill reads history newest-first,
 * so the new fact can be older than the one it conflicts with.
 */
function resolveConflict(
  { sql, account }: KnowledgeStore,
  {
    id,
    subject,
    previous,
    validFrom,
    predicate,
  }: { id: number; subject: number; previous: number; validFrom: number; predicate: string },
  now: number,
) {
  const newer = sql
    .exec(
      `SELECT id FROM knowledge_fact WHERE account = ? AND id = ? AND subject = ? AND predicate = ?
      AND invalid_at IS NULL AND valid_from > ?`,
      account,
      previous,
      subject,
      predicate,
      validFrom,
    )
    .toArray();
  const [stale, current] = newer.length ? [id, previous] : [previous, id];
  sql.exec(
    `UPDATE knowledge_fact SET invalid_at = ?, superseded_by = ?
    WHERE account = ? AND id = ? AND subject = ? AND predicate = ? AND invalid_at IS NULL`,
    now,
    current,
    account,
    stale,
    subject,
    predicate,
  );
  return newer.length ? ("outdated" as const) : ("current" as const);
}

function saveEntities(
  { sql, account }: KnowledgeStore,
  output: Extraction,
  candidates: Batch["candidates"]["entities"],
  authors: ReadonlySet<string>,
  paraphrased: (text: string) => boolean,
  now: number,
) {
  const resolved = new Map<string, number>();
  const eligible = new Map(candidates.map((entity) => [entity.id, entity]));
  for (const entity of output.entities) {
    if (resolved.has(entity.key)) continue;
    const previous = entity.existing_id === null ? undefined : eligible.get(entity.existing_id);
    if (entity.existing_id !== null && previous?.kind !== entity.kind) continue;
    const name = normalized(entity.name);
    if (!name) continue;
    const summary = paraphrased(entity.summary) ? entity.summary : "";
    const aliases = JSON.stringify([
      ...new Set([name, ...entity.aliases.map(normalized).filter(Boolean)]),
    ]);
    const user =
      entity.slack_user_id && authors.has(entity.slack_user_id) ? entity.slack_user_id : null;
    const row = previous
      ? sql
          .exec(
            `UPDATE knowledge_entity SET aliases = ?, summary = ?,
      slack_user_id = COALESCE(?, slack_user_id), updated_at = ? WHERE account = ? AND id = ? RETURNING id`,
            aliases,
            summary || previous.summary,
            user,
            now,
            account,
            previous.id,
          )
          .toArray()[0]
      : sql
          .exec(
            `INSERT INTO knowledge_entity (account, kind, name, normalized, aliases, summary, slack_user_id, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (account, kind, normalized)
        DO UPDATE SET updated_at = excluded.updated_at RETURNING id`,
            account,
            entity.kind,
            entity.name,
            name,
            aliases,
            summary,
            user,
            now,
          )
          .toArray()[0];
    if (row) resolved.set(entity.key, idRow.parse(row).id);
  }
  return resolved;
}
