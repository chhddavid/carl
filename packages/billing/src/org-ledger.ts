import { ValidationError, memberId, microUsd, taskId } from "@carl/core";
import type { OrgId } from "@carl/core";
import { ledgerEntries } from "@carl/db";
import type { createDb } from "@carl/db";
import { and, asc, desc, eq, gt, inArray, lt, or } from "drizzle-orm";
import { z } from "zod";

interface LedgerCursor {
  readonly createdAt: number;
  readonly id: string;
}

interface LedgerPage {
  readonly limit: number;
  /** Rows older than this cursor, newest first. */
  readonly before?: LedgerCursor;
  /** Rows newer than this cursor, still returned newest first. Ignored when `before` is set. */
  readonly after?: LedgerCursor;
  /**
   * Only rows that moved credit: top-ups, refunds and non-zero settlements. Leaves out the
   * reservation holds and releases that every spend writes.
   */
  readonly chargesOnly?: boolean;
}

const rows = z.array(
  z.object({
    id: z.string().min(1),
    createdAt: z.int().nonnegative(),
    kind: z.enum(["topup", "reserve", "settle", "release", "refund"]),
    amount: z.int().nonnegative().transform(microUsd),
    memberId: memberId.nullable(),
    taskId: taskId.nullable(),
  }),
);

export async function orgLedger(
  db: ReturnType<typeof createDb>,
  orgId: OrgId,
  { limit, before, after, chargesOnly }: LedgerPage,
) {
  const { id, orgId: organization, createdAt, kind, amount, memberId, taskId } = ledgerEntries;
  const newer = before ? undefined : after;
  const order = newer ? asc : desc;
  const result = rows.safeParse(
    await db
      .select({ id, createdAt, kind, amount, memberId, taskId })
      .from(ledgerEntries)
      .where(
        and(
          eq(organization, orgId),
          chargesOnly ? inArray(kind, ["topup", "settle", "refund"]) : undefined,
          chargesOnly ? gt(amount, 0) : undefined,
          before &&
            or(
              lt(createdAt, before.createdAt),
              and(eq(createdAt, before.createdAt), lt(id, before.id)),
            ),
          newer &&
            or(
              gt(createdAt, newer.createdAt),
              and(eq(createdAt, newer.createdAt), gt(id, newer.id)),
            ),
        ),
      )
      .orderBy(order(createdAt), order(id))
      .limit(limit + 1)
      .all(),
  );
  if (!result.success) throw new ValidationError("Invalid organization ledger data");
  const more = result.data.length > limit;
  const page = result.data.slice(0, limit);
  const entries = newer ? page.reverse() : page;
  const cursor = (entry: (typeof entries)[number] | undefined) =>
    entry && { id: entry.id, createdAt: entry.createdAt };
  return {
    entries,
    // A cursor page always has rows on the cursor's side; the far side has more only if found.
    older: cursor(newer || more ? entries.at(-1) : undefined),
    newer: cursor(before || (newer && more) ? entries[0] : undefined),
  };
}
