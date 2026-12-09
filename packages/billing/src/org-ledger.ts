import { ValidationError, memberId, microUsd, taskId } from "@carl/core";
import type { OrgId } from "@carl/core";
import { ledgerEntries } from "@carl/db";
import type { createDb } from "@carl/db";
import { and, desc, eq, lt, or } from "drizzle-orm";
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
  }),
);

export async function orgLedger(
  db: ReturnType<typeof createDb>,
  orgId: OrgId,
  { limit, before }: LedgerPage,
) {
  const { id, orgId: organization, createdAt, kind, amount, memberId, taskId } = ledgerEntries;
  const result = rows.safeParse(
    await db
      .select({ id, createdAt, kind, amount, memberId, taskId })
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
