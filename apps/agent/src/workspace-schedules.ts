import { UpstreamError, nextFire } from "@carl/core";
import type { Logger, WorkspaceId } from "@carl/core";
import type { Agent } from "agents";
import { z } from "zod";
import type { ScheduleJob } from "./job.js";
import { scheduleOccurrence, scheduleRecord, storedDraft } from "./schedule-records.js";
import type {
  DraftOwner,
  DraftSchedule,
  ScheduleAnchor,
  ScheduleChange,
  ScheduleFinish,
  ScheduleList,
  ScheduleOccurrence,
  ScheduleRecord,
} from "./schedule-records.js";

const draftTtlMs = 30 * 60_000;
const staleRunMs = 15 * 60_000;
const recoverAfterMs = 5 * 60_000;
const recoverWithinMs = 24 * 60 * 60_000;
const keepRunsMs = 30 * 24 * 60 * 60_000;
const maxRunAttempts = 3;
const alphabet = "abcdefghijklmnopqrstuvwxyz234567";
const draftRow = z.object({ payload: z.string() });
const startRow = z.object({ attempts: z.int().positive(), anchorTs: z.string().nullable() });
const tableColumn = z.object({ name: z.string() });
const scheduleRow = z.object({
  id: z.string(),
  creator: z.string(),
  org_id: z.string().nullable(),
  channel_id: z.string(),
  thread_ts: z.string().nullable(),
  connection_id: z.string().nullable(),
  prompt: z.string(),
  tz: z.string(),
  rule: z.string(),
  status: z.string(),
  next_fire_at: z.number().nullable(),
  timer_id: z.string().nullable(),
});

function decode(row: Record<string, string | number | boolean | null>) {
  const { org_id, channel_id, thread_ts, connection_id, next_fire_at, timer_id, rule, ...values } =
    scheduleRow.parse(row);
  const decodedRule: unknown = JSON.parse(rule);
  return scheduleRecord.parse({
    ...values,
    orgId: org_id,
    channelId: channel_id,
    threadTs: thread_ts,
    connectionId: connection_id,
    nextFireAt: next_fire_at,
    timerId: timer_id,
    rule: decodedRule,
  });
}

type ChangeResult =
  | "missing"
  | "forbidden"
  | "paused"
  | "queued"
  | "pending"
  | "already queued"
  | "deleted"
  | "active"
  | "done";
type StartResult =
  | { kind: "skip" }
  | { kind: "run"; schedule: ScheduleRecord; attempt: number; anchorTs: string | null };
type ConfirmResult =
  | { kind: "missing" }
  | { kind: "elapsed" }
  | { kind: "saved"; id: string; next: number; tz: string };

interface ScheduleServices {
  logger: Logger;
  arm(payload: ScheduleOccurrence): Promise<string>;
  cancel(timerId: string): Promise<boolean>;
  enqueue(job: ScheduleJob): Promise<void>;
}

function draftKey({ channelId, threadTs, memberId }: DraftOwner) {
  return [channelId, threadTs, memberId].map(encodeURIComponent).join(":");
}

function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
    alphabet.charAt(byte & 31),
  ).join("");
}

export class WorkspaceSchedules {
  private pending = Promise.resolve();

  constructor(
    private readonly sql: Agent<Env>["sql"],
    private readonly workspaceId: WorkspaceId,
    private readonly services: ScheduleServices,
  ) {
    sql`CREATE TABLE IF NOT EXISTS schedules (
      id TEXT PRIMARY KEY NOT NULL,
      creator TEXT NOT NULL,
      org_id TEXT,
      channel_id TEXT NOT NULL,
      thread_ts TEXT,
      connection_id TEXT,
      prompt TEXT NOT NULL,
      tz TEXT NOT NULL,
      rule TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('active', 'paused', 'done', 'deleted')),
      next_fire_at INTEGER,
      timer_id TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`;
    const columns = tableColumn.array().parse(sql`PRAGMA table_info(schedules)`);
    if (!columns.some(({ name }) => name === "connection_id"))
      sql`ALTER TABLE schedules ADD COLUMN connection_id TEXT`;
    sql`CREATE TABLE IF NOT EXISTS schedule_drafts (
      key TEXT PRIMARY KEY NOT NULL,
      payload TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    )`;
    sql`CREATE TABLE IF NOT EXISTS schedule_runs (
      schedule_id TEXT NOT NULL,
      occurrence INTEGER NOT NULL,
      state TEXT NOT NULL CHECK (state IN ('queued', 'running', 'done', 'failed', 'limited')),
      anchor_ts TEXT,
      attempts INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (schedule_id, occurrence)
    )`;
  }

  private serialize<T>(operation: () => T | Promise<T>) {
    const result = this.pending.then(operation);
    this.pending = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  saveDraft(owner: DraftOwner, draft: DraftSchedule) {
    return this.serialize(() => {
      this.sql`INSERT INTO schedule_drafts (key, payload, expires_at)
        VALUES (${draftKey(owner)}, ${JSON.stringify({ ...draft, orgId: owner.orgId ?? null })}, ${Date.now() + draftTtlMs})
        ON CONFLICT (key) DO UPDATE SET payload = excluded.payload, expires_at = excluded.expires_at`;
    });
  }

  private readDraft(owner: DraftOwner) {
    const row = this.sql`SELECT payload FROM schedule_drafts
      WHERE key = ${draftKey(owner)} AND expires_at > ${Date.now()}`[0];
    if (!row) return;
    const draft = storedDraft.parse(JSON.parse(draftRow.parse(row).payload));
    if (draft.orgId === (owner.orgId ?? null)) return draft;
  }

  cancelDraft(owner: DraftOwner) {
    return this.serialize(() => {
      if (!this.readDraft(owner)) return false;
      this.dropDraft(owner);
      return true;
    });
  }

  private dropDraft(owner: DraftOwner) {
    this.sql`DELETE FROM schedule_drafts WHERE key = ${draftKey(owner)}`;
  }

  confirmDraft(owner: DraftOwner): Promise<ConfirmResult> {
    return this.serialize(async () => {
      const draft = this.readDraft(owner);
      if (!draft) return { kind: "missing" };
      const now = Date.now();
      const next = nextFire(draft.rule, draft.tz, now);
      if (next === undefined) {
        this.dropDraft(owner);
        return { kind: "elapsed" };
      }
      let id = newId();
      while (this.get(id)) id = newId();
      const timer = await this.services.arm({ scheduleId: id, occurrence: next });
      this.sql`INSERT INTO schedules (
        id, creator, org_id, channel_id, thread_ts, connection_id, prompt, tz, rule, status,
        next_fire_at, timer_id, created_at, updated_at
      ) VALUES (
        ${id}, ${owner.memberId}, ${draft.orgId}, ${owner.channelId}, ${draft.threadTs}, ${draft.connectionId},
        ${draft.prompt}, ${draft.tz}, ${JSON.stringify(draft.rule)}, 'active', ${next}, ${timer}, ${now}, ${now}
      )`;
      this.dropDraft(owner);
      return { kind: "saved", id, next, tz: draft.tz };
    });
  }

  list({ orgId, channelId, memberId, isAdmin }: ScheduleList) {
    return this.sql`SELECT * FROM schedules WHERE org_id IS ${orgId ?? null}
      AND status <> 'deleted' AND (${Number(isAdmin)} = 1 OR creator = ${memberId} OR channel_id = ${channelId})
      ORDER BY created_at DESC, id`.map(decode);
  }

  get(id: string) {
    const row = this.sql`SELECT * FROM schedules WHERE id = ${id}`[0];
    return row ? decode(row) : undefined;
  }

  private async stop(schedule: ScheduleRecord, status: "paused" | "deleted") {
    this.updateTimer(schedule.id, status, null, null);
    if (schedule.timerId) await this.services.cancel(schedule.timerId);
  }

  private updateTimer(
    id: string,
    status: ScheduleRecord["status"],
    next: number | null,
    timer: string | null,
  ) {
    this.sql`UPDATE schedules SET status = ${status}, next_fire_at = ${next},
      timer_id = ${timer}, updated_at = ${Date.now()} WHERE id = ${id}`;
  }

  private async armAfter(schedule: ScheduleRecord, after: number) {
    const occurrence = nextFire(schedule.rule, schedule.tz, after);
    if (occurrence === undefined) {
      this.updateTimer(schedule.id, "done", null, null);
      return "done";
    }
    const timer = await this.services.arm({ scheduleId: schedule.id, occurrence });
    this.updateTimer(schedule.id, "active", occurrence, timer);
    return "active";
  }

  change(change: ScheduleChange): Promise<ChangeResult> {
    return this.serialize(async () => {
      const schedule = this.get(change.scheduleId);
      if (schedule?.orgId !== (change.orgId ?? null) || schedule.status === "deleted")
        return "missing";
      if (schedule.creator !== change.memberId && !change.isAdmin) return "forbidden";
      switch (change.action) {
        case "run": {
          if (schedule.status === "paused") return "paused";
          // Computed fire times are whole seconds. Offset manual keys by one millisecond.
          const occurrence = Math.floor(Date.now() / 60_000) * 60_000 + 1;
          if (!this.insertRun(schedule.id, occurrence)) return "already queued";
          return (await this.enqueue({ scheduleId: schedule.id, occurrence }))
            ? "queued"
            : "pending";
        }
        case "pause":
          if (schedule.status !== "done") {
            await this.stop(schedule, "paused");
            return "paused";
          }
          return "done";
        case "delete":
          await this.stop(schedule, "deleted");
          return "deleted";
        case "resume": {
          const status = await this.armAfter(schedule, Date.now());
          const timer = this.get(schedule.id)?.timerId;
          if (schedule.timerId && schedule.timerId !== timer)
            await this.services.cancel(schedule.timerId);
          return status;
        }
      }
    });
  }

  fire(payload: ScheduleOccurrence, timerId?: string) {
    return this.serialize(async () => {
      const { scheduleId, occurrence } = payload;
      const schedule = this.get(scheduleId);
      if (
        schedule?.status !== "active" ||
        schedule.nextFireAt !== occurrence ||
        !schedule.timerId ||
        (timerId !== undefined && schedule.timerId !== timerId)
      )
        return;
      this.insertRun(scheduleId, occurrence);
      try {
        const queued = this.sql`SELECT 1 FROM schedule_runs WHERE schedule_id = ${scheduleId}
          AND occurrence = ${occurrence} AND state = 'queued' AND attempts = 0`;
        if (queued.length && !(await this.enqueue(payload))) {
          throw new UpstreamError("Could not enqueue the scheduled occurrence");
        }
      } finally {
        await this.armAfter(schedule, occurrence);
      }
    });
  }

  private insertRun(id: string, occurrence: number) {
    return (
      this
        .sql`INSERT OR IGNORE INTO schedule_runs (schedule_id, occurrence, state, attempts, updated_at)
      VALUES (${id}, ${occurrence}, 'queued', 0, ${Date.now()}) RETURNING schedule_id`.length > 0
    );
  }

  private async enqueue(payload: ScheduleOccurrence) {
    try {
      await this.services.enqueue({ ...payload, workspaceId: this.workspaceId, kind: "schedule" });
      return true;
    } catch {
      this.services.logger.error("schedule.enqueue.failed", {
        workspaceId: this.workspaceId,
        ...payload,
      });
      return false;
    }
  }

  start({ scheduleId, occurrence }: ScheduleOccurrence): StartResult {
    const schedule = this.get(scheduleId);
    if (!schedule || schedule.status === "deleted" || schedule.status === "paused")
      return { kind: "skip" };
    const now = Date.now();
    const rows = this.sql`UPDATE schedule_runs SET state = 'running',
      attempts = attempts + 1, updated_at = ${now}
      WHERE schedule_id = ${scheduleId} AND occurrence = ${occurrence} AND attempts < ${maxRunAttempts}
        AND (state = 'queued' OR (state = 'running' AND updated_at <= ${now - staleRunMs}))
      RETURNING attempts, anchor_ts AS anchorTs`;
    const row = rows[0];
    if (!row) return { kind: "skip" };
    const { attempts, anchorTs } = startRow.parse(row);
    return { kind: "run", schedule, attempt: attempts, anchorTs };
  }

  recordAnchor({ scheduleId, occurrence, attempt, anchorTs }: ScheduleAnchor) {
    this.sql`UPDATE schedule_runs SET anchor_ts = ${anchorTs}, updated_at = ${Date.now()}
      WHERE schedule_id = ${scheduleId} AND occurrence = ${occurrence}
        AND state = 'running' AND attempts = ${attempt}`;
  }

  finish({ scheduleId, occurrence, attempt, outcome, pause }: ScheduleFinish) {
    return this.serialize(async () => {
      const state = outcome === "queued" && attempt >= maxRunAttempts ? "failed" : outcome;
      const updated = this.sql`UPDATE schedule_runs SET state = ${state}, updated_at = ${Date.now()}
        WHERE schedule_id = ${scheduleId} AND occurrence = ${occurrence}
          AND state = 'running' AND attempts = ${attempt} RETURNING schedule_id`;
      if (updated.length && (outcome === "limited" || pause)) {
        const schedule = this.get(scheduleId);
        if (schedule && schedule.status !== "deleted") await this.stop(schedule, "paused");
      }
    });
  }

  cleanup(now: number) {
    return this.serialize(async () => {
      this.sql`DELETE FROM schedule_drafts WHERE expires_at <= ${now}`;
      this.sql`DELETE FROM schedule_runs WHERE updated_at <= ${now - keepRunsMs}`;
      // A one-off moves to done as soon as its timer fires, even if the queue send fails.
      const runs = this.sql`SELECT r.schedule_id AS scheduleId, r.occurrence FROM schedule_runs r
        JOIN schedules s ON s.id = r.schedule_id
        WHERE r.state = 'queued' AND r.attempts = 0
          AND r.updated_at BETWEEN ${now - recoverWithinMs} AND ${now - recoverAfterMs}
          AND s.status IN ('active', 'done')`;
      for (const run of runs) await this.enqueue(scheduleOccurrence.parse(run));
    });
  }
}
