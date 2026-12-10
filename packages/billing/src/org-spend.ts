import { ValidationError, addMicroUsd, microUsd } from "@carl/core";
import type { MicroUsd, OrgId } from "@carl/core";
import { z } from "zod";

const amount = z.int().nonnegative().transform(microUsd);
const spendRow = z.object({
  available: amount,
  topUpKey: z.string().min(1).nullable(),
  settled: amount,
  open: amount,
});

export interface OrgSpendSinceTopUp {
  /** Idempotency key of the latest top-up: each top-up starts a new alert period. */
  readonly topUpKey: string;
  readonly available: MicroUsd;
  readonly settled: MicroUsd;
  readonly open: MicroUsd;
  /** The balance funded by the latest top-up: available + settled since it + open holds. */
  readonly base: MicroUsd;
}

/** Spend against the latest top-up for one organization, or undefined before any top-up. */
export async function orgSpendSinceTopUp(
  d1: D1Database,
  orgId: OrgId,
): Promise<OrgSpendSinceTopUp | undefined> {
  const row = await d1
    .prepare(
      `
    WITH latest AS (
      SELECT idempotency_key, created_at FROM ledger_entries
      WHERE org_id = ?1 AND kind = 'topup'
      ORDER BY created_at DESC, id DESC LIMIT 1
    )
    SELECT
      COALESCE((SELECT included_micro_usd + purchased_micro_usd FROM balances WHERE org_id = ?1), 0) AS available,
      (SELECT idempotency_key FROM latest) AS topUpKey,
      COALESCE((
        SELECT SUM(amount_micro_usd) FROM ledger_entries
        WHERE org_id = ?1 AND kind = 'settle'
          AND created_at >= (SELECT created_at FROM latest)
      ), 0) AS settled,
      COALESCE((
        SELECT SUM(held.amount_micro_usd) FROM ledger_entries AS held
        WHERE held.org_id = ?1 AND held.kind = 'reserve' AND NOT EXISTS (
          SELECT 1 FROM ledger_entries AS closed
          WHERE closed.org_id = ?1 AND closed.reservation_id = held.reservation_id
            AND closed.kind IN ('settle', 'release')
        )
      ), 0) AS open
  `,
    )
    .bind(orgId)
    .first();
  const parsed = spendRow.safeParse(row);
  if (!parsed.success) throw new ValidationError("Invalid organization spend data");
  const { topUpKey, available, settled, open } = parsed.data;
  if (topUpKey === null) return;
  return {
    topUpKey,
    available,
    settled,
    open,
    base: addMicroUsd(addMicroUsd(available, settled), open),
  };
}
