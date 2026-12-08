import { ValidationError } from "@carl/core";
import { retryAfterMs } from "@carl/slack";
import type { SlackChannels } from "@carl/slack";
import { z } from "zod";
import { digests, ideaFacts } from "./knowledge-query.js";
import { day, hour, ideaOutput, normalized } from "./knowledge-schema.js";
import type { IdeaOutput } from "./knowledge-schema.js";
import type { KnowledgeStore } from "./workspace-knowledge.js";

const week = 7 * day;
type PendingIdea = z.output<typeof pending>;
const sources = z.array(z.object({ id: z.number(), permalink: z.string(), channel: z.string() }));
const pending = z.object({
  batch: z.string(),
  slot: z.number(),
  text: z.string(),
  sources: z.string(),
  audience: z.enum(["dm", "channel"]),
  destination: z.string(),
});

function ideaWeek(now: number) {
  const date = new Date(now);
  return Math.floor(now / day) * day - ((date.getUTCDay() + 6) % 7) * day;
}

function channelHours(now: number) {
  const elapsed = now - ideaWeek(now);
  return elapsed < 5 * day && elapsed % day >= 9 * hour && elapsed % day < 17 * hour;
}

function muted({ sql, account }: KnowledgeStore, audience: string, destination: string) {
  return Boolean(
    sql
      .exec(
        "SELECT 1 FROM knowledge_mute WHERE account = ? AND audience = ? AND destination = ?",
        account,
        audience,
        destination,
      )
      .toArray().length,
  );
}

export function muteIdeas(
  { sql, account }: KnowledgeStore,
  audience: string,
  destination: string,
  mute: boolean,
) {
  const statement = mute
    ? "INSERT OR IGNORE INTO knowledge_mute (account, audience, destination) VALUES (?, ?, ?)"
    : "DELETE FROM knowledge_mute WHERE account = ? AND audience = ? AND destination = ?";
  sql.exec(statement, account, audience, destination);
}

function priorIdeas({ sql, account }: KnowledgeStore, now: number) {
  return z
    .object({ text: z.string() })
    .array()
    .parse(
      sql
        .exec(
          `SELECT DISTINCT text FROM knowledge_idea
    WHERE account = ? AND slot >= 0 AND created_at >= ? ORDER BY created_at DESC LIMIT 80`,
          account,
          now - 8 * week,
        )
        .toArray(),
    )
    .map(({ text }) => text);
}

function similar(text: string, previous: string) {
  const tokens = (value: string) =>
    new Set(
      normalized(value)
        .split(" ")
        .filter((word) => word.length >= 3),
    );
  const a = tokens(text);
  const b = tokens(previous);
  const overlap = [...a].filter((word) => b.has(word)).length;
  return overlap > 0 && overlap / (a.size + b.size - overlap) >= 0.6;
}

function activeChannels({ sql, account }: KnowledgeStore, since: number) {
  return z
    .object({ channel: z.string() })
    .array()
    .parse(
      sql
        .exec(
          `SELECT a.channel FROM knowledge_activity a
    JOIN knowledge_cursor c ON c.account = a.account AND c.channel = a.channel AND c.state = 2 AND c.shared = 0
    WHERE a.account = ? AND a.at >= ? GROUP BY a.channel HAVING COUNT(*) >= 20 LIMIT 100`,
          account,
          since,
        )
        .toArray(),
    )
    .map(({ channel }) => channel);
}

type IdeaSource = z.output<typeof sources>[number];

function saveIdeas(
  store: KnowledgeStore,
  {
    batch,
    now,
    installer,
    channels,
    evidence,
    previous,
    output,
  }: {
    batch: string;
    now: number;
    installer: string | undefined;
    channels: readonly string[];
    evidence: readonly IdeaSource[];
    previous: string[];
    output: IdeaOutput;
  },
) {
  const { sql, account, storage } = store;
  const byId = new Map(evidence.map((source) => [source.id, source]));
  function insert(
    slot: number,
    audience: string,
    destination: string,
    text: string,
    evidence: string,
    status: string,
  ) {
    sql.exec(
      `INSERT INTO knowledge_idea (account, batch, slot, audience, destination, text, sources, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (account, batch, slot)
      DO UPDATE SET status = excluded.status WHERE knowledge_idea.slot = -1`,
      account,
      batch,
      slot,
      audience,
      destination,
      text,
      evidence,
      status,
      now,
    );
  }
  storage.transactionSync(() => {
    insert(-1, "batch", "", "", "[]", "generated");
    const selected: string[] = [];
    for (const [slot, idea] of output.ideas.entries()) {
      if (
        selected.some((text) => similar(text, idea.text)) ||
        (batch !== "first" && previous.some((text) => similar(text, idea.text)))
      )
        continue;
      const referenced = [...new Set(idea.source_ids)].flatMap((id) => byId.get(id) ?? []);
      if (!referenced.length) continue;
      selected.push(idea.text);
      const links = JSON.stringify(
        referenced.map(({ id, permalink, channel }) => ({ id, permalink, channel })),
      );
      if (installer && !muted(store, "dm", installer))
        insert(slot, "dm", installer, idea.text, links, "pending");
      const channel = idea.channel_id;
      if (
        channel &&
        idea.usefulness >= 0.8 &&
        channels.includes(channel) &&
        referenced.every((fact) => fact.channel === channel) &&
        !muted(store, "channel", channel)
      ) {
        insert(slot + 3, "channel", channel, idea.text, links, "pending");
      }
    }
    if (batch === "first" && selected.length !== 3)
      throw new ValidationError("First ideas require three distinct suggestions with evidence");
  });
}

export async function generateIdeas(
  store: KnowledgeStore,
  owner: string | undefined,
  now: number,
  generate: (
    batch: string,
    prompt: string,
    apply: (output: IdeaOutput) => void,
  ) => Promise<boolean>,
) {
  const { sql, account } = store;
  const install = store.current();
  if (!install) return;
  const monday = ideaWeek(now);
  const installer = owner && !muted(store, "dm", owner) ? owner : undefined;
  const first = installer && (store.backfillDone() || now >= install.installed_at + day);
  const weeklyBatch = `week:${String(monday)}`;
  const weeklyStatus = batchStatus(store, weeklyBatch);
  const weekly = weeklyStatus === "due" || (now >= monday + 9 * hour && now < monday + day);
  const batches = [...(first ? ["first"] : []), ...(weekly ? [weeklyBatch] : [])];
  for (const batch of batches) {
    if ((batch === weeklyBatch ? weeklyStatus : batchStatus(store, batch)) === "generated")
      continue;
    const since = batch === "first" ? undefined : monday - week;
    const facts = ideaFacts(store, since);
    const summaries = digests(store, since === undefined ? {} : { since }).flatMap(
      ({ text, channel, permalinks }, index) => {
        const permalink = z.array(z.string()).parse(JSON.parse(permalinks))[0];
        return permalink ? [{ id: -index - 1, text, channel, permalink }] : [];
      },
    );
    if (!facts.length && (batch === "first" || !summaries.length)) continue;
    const evidence = [...facts, ...summaries];
    const channels = since === undefined ? [] : activeChannels(store, Math.max(since, now - week));
    if (!installer && !channels.length) continue;
    const previous = priorIdeas(store, now);
    const prompt = JSON.stringify({
      request: since === undefined ? "Suggest three ideas." : "Suggest zero to three new ideas.",
      facts,
      digests: summaries,
      channels,
      previous,
    });
    if (batch === weeklyBatch && weeklyStatus === undefined) {
      sql.exec(
        `INSERT INTO knowledge_idea (account, batch, slot, audience, destination, text, sources, status, created_at)
        VALUES (?, ?, -1, 'batch', '', '', '[]', 'due', ?)`,
        account,
        batch,
        now,
      );
    }
    const ran = await generate(batch, prompt, (output) => {
      saveIdeas(store, {
        batch,
        now,
        installer,
        channels,
        evidence,
        previous,
        output: ideaOutput.parse(output),
      });
    });
    if (!ran || batch === "first") break;
  }
}

function batchStatus({ sql, account }: KnowledgeStore, batch: string) {
  const row = sql
    .exec(
      "SELECT status FROM knowledge_idea WHERE account = ? AND batch = ? AND slot = -1",
      account,
      batch,
    )
    .toArray()[0];
  return z.enum(["due", "generated"]).optional().parse(row?.status);
}

function setStatus(
  { sql, account }: KnowledgeStore,
  { batch, slot }: { batch: string; slot: number },
  status: string,
  sentAt: number | null = null,
) {
  sql.exec(
    "UPDATE knowledge_idea SET status = ?, sent_at = ? WHERE account = ? AND batch = ? AND slot = ?",
    status,
    sentAt,
    account,
    batch,
    slot,
  );
}

function ideaLine({ sql, account }: KnowledgeStore, idea: z.output<typeof pending>) {
  const links = sources.parse(JSON.parse(idea.sources));
  if (
    !links.every(({ id, permalink, channel }) => {
      if (id < 0)
        return (
          sql
            .exec(
              `SELECT 1 FROM knowledge_digest d
      JOIN knowledge_cursor c ON c.account = d.account AND c.channel = d.channel AND c.state = 2
      WHERE d.account = ? AND d.channel = ? AND ? IN (SELECT value FROM json_each(d.permalinks))`,
              account,
              channel,
              permalink,
            )
            .toArray().length > 0
        );
      return (
        sql
          .exec(
            `SELECT 1 FROM knowledge_fact f
    JOIN knowledge_evidence e ON e.account = f.account AND e.fact_id = f.id
    JOIN knowledge_cursor c ON c.account = e.account AND c.channel = e.channel AND c.state = 2
    WHERE f.account = ? AND f.id = ? AND e.permalink = ? AND f.forgotten = 0`,
            account,
            id,
            permalink,
          )
          .toArray().length > 0
      );
    })
  )
    return;
  const safe = idea.text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return `• ${safe} ${links.map(({ permalink }) => `<${permalink}|Slack context>`).join(" ")}`;
}

export async function deliverIdeas(
  store: KnowledgeStore,
  client: SlackChannels,
  active: () => boolean,
  canDm: (user: string) => Promise<boolean>,
  now: number,
) {
  const { sql, account } = store;
  const monday = ideaWeek(now);
  sql.exec(
    `UPDATE knowledge_idea SET status = 'expired'
    WHERE account = ? AND status = 'pending' AND batch LIKE 'week:%' AND created_at < ?`,
    account,
    monday,
  );
  sql.exec(
    `DELETE FROM knowledge_idea WHERE account = ? AND slot >= 0 AND created_at < ?`,
    account,
    now - 8 * week,
  );
  sql.exec(
    `DELETE FROM knowledge_idea WHERE account = ? AND batch LIKE 'week:%' AND slot = -1 AND created_at < ?`,
    account,
    now - 8 * week,
  );
  const rows = pending.array().parse(
    sql
      .exec(
        `SELECT batch, slot, text, sources, audience, destination
    FROM knowledge_idea WHERE account = ? AND status = 'pending' ORDER BY audience DESC, created_at, slot`,
        account,
      )
      .toArray(),
  );
  const groups = new Map<string, PendingIdea[]>();
  for (const row of rows) {
    const key = row.audience === "dm" ? row.batch : `${row.batch}:${String(row.slot)}`;
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  for (const rowsForBatch of groups.values()) {
    const row = rowsForBatch[0];
    if (!row || !active()) return;
    const { audience, destination } = row;
    if (muted(store, audience, destination)) {
      for (const idea of rowsForBatch) setStatus(store, idea, "muted");
      continue;
    }
    const lines = rowsForBatch.flatMap((idea) => {
      const line = ideaLine(store, idea);
      if (!line) setStatus(store, idea, "withdrawn");
      return line ? [{ idea, line }] : [];
    });
    if (!lines.length) continue;

    let target: string;
    if (audience === "channel") {
      if (
        !channelHours(Date.now()) ||
        !activeChannels(store, monday).includes(destination) ||
        !channelQuota(store, destination, monday)
      )
        continue;
      const info = await client.info(destination);
      if (!info?.is_member || info.is_ext_shared || !channelHours(Date.now())) continue;
      target = destination;
    } else {
      if (!(await canDm(destination))) continue;
      target = await client.openDm(destination);
    }
    if (!active() || muted(store, audience, destination)) continue;
    const ready = lines.filter(({ idea }) => ideaLine(store, idea));
    if (!ready.length) continue;
    // Count an ambiguous send against the quota. A transport error can follow a successful post.
    for (const { idea } of ready) setStatus(store, idea, "sending", Date.now());
    try {
      const intro =
        audience === "channel"
          ? ":bulb: Something I could help with"
          : ":bulb: A few things I could help with";
      await client.post(target, [intro, ...ready.map(({ line }) => line)].join("\n"));
      if (active()) for (const { idea } of ready) setStatus(store, idea, "sent", Date.now());
    } catch (error) {
      if (active() && retryAfterMs(error) !== undefined) {
        for (const { idea } of ready) setStatus(store, idea, "pending");
      }
      throw error;
    }
  }
}

function channelQuota({ sql, account }: KnowledgeStore, channel: string, monday: number) {
  const row = sql
    .exec(
      `SELECT COUNT(*) AS total, COUNT(CASE WHEN destination = ? THEN 1 END) AS here
    FROM knowledge_idea WHERE account = ? AND audience = 'channel' AND sent_at >= ? AND status IN ('sending', 'sent')`,
      channel,
      account,
      monday,
    )
    .toArray()[0];
  return Number(row?.total) < 2 && Number(row?.here) < 1;
}
