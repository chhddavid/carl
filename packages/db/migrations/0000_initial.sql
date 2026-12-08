CREATE TABLE `balances` (
	`org_id` text PRIMARY KEY NOT NULL,
	`available_micro_usd` integer NOT NULL,
	FOREIGN KEY (`org_id`) REFERENCES `orgs`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "balances_non_negative" CHECK("balances"."available_micro_usd" >= 0),
	CONSTRAINT "balances_safe_integer" CHECK("balances"."available_micro_usd" <= 9007199254740991)
);
--> statement-breakpoint
CREATE TABLE `ledger_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`kind` text NOT NULL,
	`amount_micro_usd` integer NOT NULL,
	`reservation_id` text,
	`member_id` text,
	`task_id` text,
	`spend_kind` text,
	`idempotency_key` text NOT NULL,
	`price_table_version` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`org_id`) REFERENCES `orgs`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "ledger_amount_range" CHECK("ledger_entries"."amount_micro_usd" BETWEEN 0 AND 9007199254740991)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ledger_org_idempotency` ON `ledger_entries` (`org_id`,`idempotency_key`);--> statement-breakpoint
CREATE INDEX `ledger_org_created_at` ON `ledger_entries` (`org_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `ledger_org_reservation` ON `ledger_entries` (`org_id`,`reservation_id`) WHERE "ledger_entries"."kind" = 'reserve';--> statement-breakpoint
CREATE UNIQUE INDEX `ledger_org_terminal` ON `ledger_entries` (`org_id`,`reservation_id`) WHERE "ledger_entries"."kind" IN ('settle', 'release');--> statement-breakpoint
CREATE TABLE `org_members` (
	`org_id` text NOT NULL,
	`member_id` text NOT NULL,
	PRIMARY KEY(`org_id`, `member_id`),
	FOREIGN KEY (`org_id`) REFERENCES `orgs`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `orgs` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `slack_installations` (
	`team_id` text NOT NULL,
	`org_id` text NOT NULL,
	FOREIGN KEY (`org_id`) REFERENCES `orgs`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `slack_installations_team_id` ON `slack_installations` (`team_id`);--> statement-breakpoint
CREATE TABLE `stripe_events` (
	`event_id` text PRIMARY KEY NOT NULL,
	`processed_at` integer NOT NULL
);
