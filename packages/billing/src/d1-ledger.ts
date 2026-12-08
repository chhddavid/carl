import {
  InsufficientFundsError,
  ReservationError,
  ValidationError,
  memberId,
  microUsd,
  reservationId,
  taskId,
} from "@carl/core";
import type { Ledger, LedgerAccount, LedgerEntry, LedgerFilter, MicroUsd, OrgId } from "@carl/core";
import { balances, createDb, ledgerEntries } from "@carl/db";
import { clampSettlement } from "@carl/metering";
import { and, asc, eq, gte, lt } from "drizzle-orm";
import { z } from "zod";

const amount = z.int().nonnegative().transform(microUsd);
const entryFields = z.object({
  idempotencyKey: z.string(),
  amount,
  createdAt: z.int(),
});
const ledgerRows = z
  .discriminatedUnion("kind", [
    entryFields.extend({ kind: z.enum(["topup", "refund"]) }),
    entryFields.extend({
      kind: z.enum(["reserve", "settle", "release"]),
      reservationId,
      memberId,
      taskId,
      spendKind: z.enum(["model", "sandbox", "tool"]),
      priceTableVersion: z.string(),
    }),
  ])
  .array();
const balanceRow = z.object({ available: amount });

function readRow<Output>(schema: z.ZodType<Output>, row: unknown): Output {
  const result = schema.safeParse(row);
  if (!result.success) throw new ValidationError("Invalid billing ledger data");
  return result.data;
}

function isLowBalance(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return (
    error.message.includes("CHECK constraint failed: balances_non_negative") ||
    isLowBalance(error.cause)
  );
}

/** All balance changes and ledger inserts share the same D1 transaction. */
export class D1LedgerRepository implements Ledger {
  private readonly db: ReturnType<typeof createDb>;

  constructor(private readonly d1: D1Database) {
    this.db = createDb(d1);
  }

  async append(account: LedgerAccount, entry: LedgerEntry): Promise<void> {
    const delta = await this.balanceChange(account, entry);
    try {
      await this.d1.batch([this.insertEntry(account, entry), this.updateBalance(account, delta)]);
    } catch (error) {
      if (isLowBalance(error)) throw new InsufficientFundsError();
      throw error;
    }
  }

  async balance(account: LedgerAccount): Promise<MicroUsd> {
    const row = await this.db
      .select({ available: balances.available })
      .from(balances)
      .where(eq(balances.orgId, account))
      .get();
    return row === undefined ? microUsd(0) : readRow(balanceRow, row).available;
  }

  async entries(account: LedgerAccount, filter: LedgerFilter): Promise<readonly LedgerEntry[]> {
    const rows = await this.db
      .select()
      .from(ledgerEntries)
      .where(
        and(
          eq(ledgerEntries.orgId, account),
          filter.from === undefined ? undefined : gte(ledgerEntries.createdAt, filter.from),
          filter.until === undefined ? undefined : lt(ledgerEntries.createdAt, filter.until),
          filter.reservationId === undefined
            ? undefined
            : eq(ledgerEntries.reservationId, filter.reservationId),
        ),
      )
      .orderBy(asc(ledgerEntries.createdAt), asc(ledgerEntries.id));
    return readRow(ledgerRows, rows);
  }

  async recordStripeTopUp(account: OrgId, eventId: string, entry: LedgerEntry): Promise<void> {
    if (entry.kind !== "topup") throw new ValidationError("Expected a top-up entry");
    const recordEvent = this.d1
      .prepare(
        "INSERT INTO stripe_events (event_id, processed_at) VALUES (?, ?) ON CONFLICT DO NOTHING",
      )
      .bind(eventId, entry.createdAt);
    await this.d1.batch([
      recordEvent,
      this.insertEntry(account, entry, true),
      this.updateBalance(account, entry.amount),
    ]);
  }

  private async balanceChange(account: LedgerAccount, entry: LedgerEntry): Promise<number> {
    switch (entry.kind) {
      case "topup":
        return entry.amount;
      case "refund":
      case "reserve":
        return -Number(entry.amount);
      case "settle":
      case "release": {
        const entries = await this.entries(account, { reservationId: entry.reservationId });
        const hold = entries.find((candidate) => candidate.kind === "reserve");
        if (!hold) throw new ReservationError("Reservation was not found");
        if (entry.kind === "release" && entry.amount !== 0) {
          throw new ValidationError("Release amount must be zero");
        }
        const { overrun, unused } = clampSettlement(hold.amount, entry.amount);
        if (overrun > 0) throw new ReservationError("Settlement exceeds reservation");
        return unused;
      }
    }
  }

  private insertEntry(
    account: LedgerAccount,
    entry: LedgerEntry,
    afterEvent = false,
  ): D1PreparedStatement {
    const usage = "reservationId" in entry ? entry : undefined;
    return this.d1
      .prepare(
        `
      INSERT INTO ledger_entries (
        id, org_id, kind, amount_micro_usd, reservation_id, member_id, task_id,
        spend_kind, idempotency_key, price_table_version, created_at
      )
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ? = 0 OR changes() = 1
      ON CONFLICT (org_id, idempotency_key) DO NOTHING
    `,
      )
      .bind(
        crypto.randomUUID(),
        account,
        entry.kind,
        entry.amount,
        usage?.reservationId ?? null,
        usage?.memberId ?? null,
        usage?.taskId ?? null,
        usage?.spendKind ?? null,
        entry.idempotencyKey,
        usage?.priceTableVersion ?? null,
        entry.createdAt,
        Number(afterEvent),
      );
  }

  private updateBalance(account: LedgerAccount, delta: number): D1PreparedStatement {
    // changes() comes from the preceding ledger insert. A replay has no balance effect.
    return this.d1
      .prepare(
        `
      INSERT INTO balances (org_id, available_micro_usd)
      SELECT ?, COALESCE((SELECT available_micro_usd FROM balances WHERE org_id = ?), 0) + ?
      WHERE changes() = 1
      ON CONFLICT (org_id) DO UPDATE SET available_micro_usd = excluded.available_micro_usd
    `,
      )
      .bind(account, account, delta);
  }
}
