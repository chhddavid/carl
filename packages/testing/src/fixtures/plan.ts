/** The part of a D1 database this fixture uses, so the testing package needs no Workers types. */
interface Database {
  prepare(query: string): { bind(...values: unknown[]): { run(): Promise<unknown> } };
}

/** Gives an existing org a working hosted plan, which Carl needs before it takes a task. */
export async function seedActivePlan(
  db: Database,
  org: string,
  status: "active" | "past_due" | "canceled" = "active",
) {
  // The period's invoice is paid, so a switch to credits may grant that period's credits.
  const periodEnd = Date.now() + 30 * 24 * 60 * 60 * 1_000;
  await db
    .prepare(
      `INSERT INTO subscriptions (
        stripe_subscription_id, org_id, stripe_customer_id, status, current_period_end,
        cancel_at_period_end, blocked_country, event_created, updated_at, paid_period_end
      ) VALUES (?, ?, ?, ?, ?, 0, NULL, 0, 0, ?)`,
    )
    .bind(`sub_${org}`, org, `cus_${org}`, status, periodEnd, periodEnd)
    .run();
}
