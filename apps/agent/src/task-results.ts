import { readPage, resultHandle, taskResultLimit } from "@carl/core";
import type { ResultReadOptions, ResultStore, TaskId } from "@carl/core";
import type { Agent } from "agents";
import { z } from "zod";

/** A crashed task's results are deleted after this long, unless it waits for an approval. */
const staleAfter = 60 * 60 * 1_000;
const encoder = new TextEncoder();
const usedRow = z.object({ used: z.int().nonnegative() });
const bodyRow = z.object({ body: z.string() });

/**
 * Large MCP results in the ThreadAgent's SQLite: task working memory (ADR 0009), deleted when the
 * task finishes, or when the approval it waits on is decided and the task ends or expires.
 * Bodies are never logged.
 */
export class TaskResults implements ResultStore {
  constructor(
    private readonly sql: Agent<Env>["sql"],
    waiting: readonly TaskId[] = [],
    private readonly now: () => number = Date.now,
  ) {
    sql`CREATE TABLE IF NOT EXISTS task_results (
      task_id TEXT NOT NULL,
      handle TEXT NOT NULL,
      body TEXT NOT NULL,
      bytes INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (task_id, handle)
    )`;
    const kept = JSON.stringify(waiting);
    sql`DELETE FROM task_results WHERE created_at < ${now() - staleAfter}
      AND task_id NOT IN (SELECT value FROM json_each(${kept}))`;
  }

  put(taskId: TaskId, body: string) {
    const bytes = encoder.encode(body).byteLength;
    const { used } = usedRow.parse(
      this
        .sql`SELECT COALESCE(SUM(bytes), 0) AS used FROM task_results WHERE task_id = ${taskId}`[0],
    );
    if (used + bytes > taskResultLimit) return Promise.resolve(undefined);
    const handle = resultHandle();
    this.sql`INSERT INTO task_results (task_id, handle, body, bytes, created_at)
      VALUES (${taskId}, ${handle}, ${body}, ${bytes}, ${this.now()})`;
    return Promise.resolve(handle);
  }

  read(taskId: TaskId, handle: string, options: ResultReadOptions) {
    const [row] = this
      .sql`SELECT body FROM task_results WHERE task_id = ${taskId} AND handle = ${handle}`;
    const body = row === undefined ? undefined : bodyRow.parse(row).body;
    return Promise.resolve(body === undefined ? undefined : readPage(body, options));
  }

  clear(taskId: TaskId) {
    this.sql`DELETE FROM task_results WHERE task_id = ${taskId}`;
    return Promise.resolve();
  }
}
