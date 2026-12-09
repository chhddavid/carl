import { ValidationError, memberId, microUsd, reservationId, taskId } from "@carl/core";
import type { MicroUsd, OrgId, TaskReceipt } from "@carl/core";
import { ledgerEntries } from "@carl/db";
import type { createDb } from "@carl/db";
import { buildReceipt } from "@carl/metering";
import { and, desc, eq, inArray, lt, or } from "drizzle-orm";
import { z } from "zod";

interface LedgerPage {
  readonly limit: number;
  readonly before?: { readonly createdAt: number; readonly id: string };
}

const rows = z.array(
  z.object({
    id: z.string().min(1),
    createdAt: z.int().nonnegative(),
    kind: z.enum(["topup", "reserve", "settle", "release", "refund", "grant", "expire"]),
    amount: z.int().nonnegative().transform(microUsd),
    memberId: memberId.nullable(),
    taskId: taskId.nullable(),
    reservationId: reservationId.nullable(),
    spendKind: z.enum(["model", "sandbox", "tool"]).nullable(),
    idempotencyKey: z.string(),
    priceTableVersion: z.string().nullable(),
    inputTokens: z.int().nonnegative().nullable(),
    outputTokens: z.int().nonnegative().nullable(),
  }),
);

const selection = {
  id: ledgerEntries.id,
  createdAt: ledgerEntries.createdAt,
  kind: ledgerEntries.kind,
  amount: ledgerEntries.amount,
  memberId: ledgerEntries.memberId,
  taskId: ledgerEntries.taskId,
  reservationId: ledgerEntries.reservationId,
  spendKind: ledgerEntries.spendKind,
  idempotencyKey: ledgerEntries.idempotencyKey,
  priceTableVersion: ledgerEntries.priceTableVersion,
  inputTokens: ledgerEntries.inputTokens,
  outputTokens: ledgerEntries.outputTokens,
};

export async function orgLedger(
  db: ReturnType<typeof createDb>,
  orgId: OrgId,
  { limit, before }: LedgerPage,
) {
  const { id, orgId: organization, createdAt } = ledgerEntries;
  const result = rows.safeParse(
    await db
      .select(selection)
      .from(ledgerEntries)
      .where(
        and(
          eq(organization, orgId),
          before &&
            or(
              lt(createdAt, before.createdAt),
              and(eq(createdAt, before.createdAt), lt(id, before.id)),
            ),
        ),
      )
      .orderBy(desc(createdAt), desc(id))
      .limit(limit + 1)
      .all(),
  );
  if (!result.success) throw new ValidationError("Invalid organization ledger data");
  const entries = result.data.slice(0, limit);
  const last = result.data.length > limit ? entries.at(-1) : undefined;
  return { entries, older: last && { id: last.id, createdAt: last.createdAt } };
}

type LedgerRow = z.infer<typeof rows>[number];

export type ActivityItem =
  | {
      readonly type: "task";
      readonly id: string;
      readonly at: number;
      readonly receipt: TaskReceipt;
    }
  | {
      readonly type: "topup" | "grant" | "expire" | "refund";
      readonly id: string;
      readonly at: number;
      readonly amount: MicroUsd;
    };

const taskEntry = z
  .object({
    kind: z.enum(["reserve", "settle", "release"]),
    amount: z.number().transform(microUsd),
    createdAt: z.number(),
    idempotencyKey: z.string(),
    reservationId,
    memberId,
    taskId,
    spendKind: z.enum(["model", "sandbox", "tool"]),
    priceTableVersion: z.string(),
    inputTokens: z.number().nullable(),
    outputTokens: z.number().nullable(),
  })
  .transform(({ inputTokens, outputTokens, ...entry }) =>
    inputTokens === null || outputTokens === null
      ? entry
      : { ...entry, tokens: { input: inputTokens, output: outputTokens } },
  );

/**
 * One page of an organization's usage: a receipt per task (the same one customers get in
 * Slack), plus top-ups, monthly grants, expiries and refunds as their own items. A task sits
 * where its newest row falls, so older pages never repeat it, and tasks with nothing settled
 * yet are left out.
 */
export async function orgActivity(
  db: ReturnType<typeof createDb>,
  orgId: OrgId,
  page: LedgerPage & { readonly feeBps: number },
) {
  const { entries, older } = await orgLedger(db, orgId, page);
  const { before } = page;
  const taskIds = [...new Set(entries.flatMap((row) => (row.taskId ? [row.taskId] : [])))];
  const history = await taskRows(db, orgId, taskIds);
  const items: ActivityItem[] = [];
  const seen = new Set<string>();
  for (const row of entries) {
    const { kind } = row;
    if (kind === "topup" || kind === "grant" || kind === "expire" || kind === "refund") {
      if (!row.taskId)
        items.push({ type: kind, id: row.id, at: row.createdAt, amount: row.amount });
      continue;
    }
    if (!row.taskId || seen.has(row.taskId)) continue;
    seen.add(row.taskId);
    const all = history.get(row.taskId) ?? [];
    const shownBefore =
      before &&
      all.some(
        (other) =>
          other.createdAt > before.createdAt ||
          (other.createdAt === before.createdAt && other.id >= before.id),
      );
    if (shownBefore) continue;
    const receipt = buildReceipt(
      all
        .flatMap((other) => {
          const parsed = taskEntry.safeParse(other);
          return parsed.success ? [parsed.data] : [];
        })
        .reverse(),
      page.feeBps,
    );
    if (receipt) items.push({ type: "task", id: row.taskId, at: row.createdAt, receipt });
  }
  return { items, older };
}

async function taskRows(db: ReturnType<typeof createDb>, orgId: OrgId, taskIds: readonly string[]) {
  const result = rows.safeParse(
    await db
      .select(selection)
      .from(ledgerEntries)
      .where(and(eq(ledgerEntries.orgId, orgId), inArray(ledgerEntries.taskId, [...taskIds])))
      .orderBy(desc(ledgerEntries.createdAt), desc(ledgerEntries.id))
      .all(),
  );
  if (!result.success) throw new ValidationError("Invalid organization ledger data");
  const byTask = new Map<string, LedgerRow[]>();
  for (const row of result.data) {
    if (row.taskId) byTask.set(row.taskId, [...(byTask.get(row.taskId) ?? []), row]);
  }
  return byTask;
}
