PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_balances` (
	`org_id` text PRIMARY KEY NOT NULL,
	`included_micro_usd` integer NOT NULL,
	`purchased_micro_usd` integer NOT NULL,
	FOREIGN KEY (`org_id`) REFERENCES `orgs`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "balances_non_negative" CHECK("purchased_micro_usd" >= 0),
	CONSTRAINT "balances_included_non_negative" CHECK("included_micro_usd" >= 0),
	CONSTRAINT "balances_safe_integer" CHECK("purchased_micro_usd" <= 9007199254740991),
	CONSTRAINT "balances_included_safe_integer" CHECK("included_micro_usd" <= 9007199254740991)
);
--> statement-breakpoint
-- Credits bought before the plan existed never expire: they all move to the purchased bucket.
INSERT INTO `__new_balances`("org_id", "included_micro_usd", "purchased_micro_usd") SELECT "org_id", 0, "available_micro_usd" FROM `balances`;--> statement-breakpoint
DROP TABLE `balances`;--> statement-breakpoint
ALTER TABLE `__new_balances` RENAME TO `balances`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
ALTER TABLE `ledger_entries` ADD `included_micro_usd` integer DEFAULT 0 NOT NULL;