import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const orgs = sqliteTable("orgs", {
  // Matches the Better Auth organization ID.
  id: text("id").primaryKey(),
  createdAt: integer("created_at").notNull(),
  stripeCustomerId: text("stripe_customer_id").unique(),
});

export const slackInstallations = sqliteTable(
  "slack_installations",
  {
    teamId: text("team_id").notNull(),
    orgId: text("org_id")
      .notNull()
      .references(() => orgs.id),
    teamName: text("team_name"),
    botUserId: text("bot_user_id").notNull(),
    botTokenSealed: text("bot_token_sealed").notNull(),
    installedBy: text("installed_by").notNull(),
    installedAt: integer("installed_at").notNull(),
    knowledgeConsentedAt: integer("knowledge_consented_at"),
    welcomedAt: integer("welcomed_at"),
  },
  (table) => [
    uniqueIndex("slack_installations_team_id").on(table.teamId),
    index("slack_installations_org_id").on(table.orgId),
  ],
);

export const slackKnowledgeWipes = sqliteTable(
  "slack_knowledge_wipes",
  {
    teamId: text("team_id").notNull(),
    orgId: text("org_id").notNull(),
    installedAt: integer("installed_at").notNull(),
    consentedAt: integer("consented_at"),
  },
  (table) => [primaryKey({ columns: [table.teamId, table.orgId, table.installedAt] })],
);

export const balances = sqliteTable(
  "balances",
  {
    orgId: text("org_id")
      .primaryKey()
      .references(() => orgs.id),
    available: integer("available_micro_usd").notNull(),
  },
  (table) => [
    check("balances_non_negative", sql`${table.available} >= 0`),
    check("balances_safe_integer", sql`${table.available} <= 9007199254740991`),
  ],
);

export const ledgerEntries = sqliteTable(
  "ledger_entries",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => orgs.id),
    kind: text("kind", { enum: ["topup", "reserve", "settle", "release", "refund"] }).notNull(),
    amount: integer("amount_micro_usd").notNull(),
    reservationId: text("reservation_id"),
    memberId: text("member_id"),
    taskId: text("task_id"),
    spendKind: text("spend_kind", { enum: ["model", "sandbox", "tool"] }),
    idempotencyKey: text("idempotency_key").notNull(),
    priceTableVersion: text("price_table_version"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("ledger_org_idempotency").on(table.orgId, table.idempotencyKey),
    index("ledger_org_created_at").on(table.orgId, table.createdAt),
    uniqueIndex("ledger_org_reservation")
      .on(table.orgId, table.reservationId)
      .where(sql`${table.kind} = 'reserve'`),
    uniqueIndex("ledger_org_terminal")
      .on(table.orgId, table.reservationId)
      .where(sql`${table.kind} IN ('settle', 'release')`),
    check("ledger_amount_range", sql`${table.amount} BETWEEN 0 AND 9007199254740991`),
  ],
);

export const stripeEvents = sqliteTable("stripe_events", {
  id: text("event_id").primaryKey(),
  processedAt: integer("processed_at").notNull(),
});

export const githubInstallations = sqliteTable(
  "github_installations",
  {
    installationId: integer("installation_id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => orgs.id),
    accountLogin: text("account_login").notNull(),
    accountType: text("account_type").notNull(),
    linkedBy: text("linked_by").notNull(),
    linkedAt: integer("linked_at").notNull(),
  },
  (table) => [index("github_installations_org_id").on(table.orgId)],
);

// One row per checkout request, including refused ones, with the country Cloudflare
// detected for the visitor's IP.
export const checkoutAttempts = sqliteTable(
  "checkout_attempts",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => orgs.id),
    pack: integer("pack_micro_usd").notNull(),
    ipCountry: text("ip_country"),
    billingCountry: text("billing_country"),
    outcome: text("outcome", {
      enum: ["created", "blocked_ip_country", "blocked_billing_country"],
    }).notNull(),
    stripeSessionId: text("stripe_session_id").unique(),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [index("checkout_attempts_org_created_at").on(table.orgId, table.createdAt)],
);
