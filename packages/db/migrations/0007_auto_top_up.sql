CREATE TABLE `auto_top_up_charges` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`amount_micro_usd` integer NOT NULL,
	`month` text NOT NULL,
	`status` text NOT NULL,
	`payment_method_id` text NOT NULL,
	`payment_intent_id` text,
	`failure_code` text,
	`billing_country` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`org_id`) REFERENCES `orgs`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `auto_top_up_charges_payment_intent_id_unique` ON `auto_top_up_charges` (`payment_intent_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `auto_top_up_charges_one_open` ON `auto_top_up_charges` (`org_id`) WHERE "auto_top_up_charges"."status" = 'pending';--> statement-breakpoint
CREATE INDEX `auto_top_up_charges_org_month` ON `auto_top_up_charges` (`org_id`,`month`);--> statement-breakpoint
CREATE TABLE `auto_top_ups` (
	`org_id` text PRIMARY KEY NOT NULL,
	`enabled` integer NOT NULL,
	`threshold_micro_usd` integer NOT NULL,
	`amount_micro_usd` integer NOT NULL,
	`monthly_cap_micro_usd` integer NOT NULL,
	`stopped_reason` text,
	`consented_by` text,
	`consented_at` integer,
	`consent_ip_country` text,
	`cap_notice_month` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`org_id`) REFERENCES `orgs`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "auto_top_ups_positive" CHECK("auto_top_ups"."threshold_micro_usd" > 0 AND "auto_top_ups"."amount_micro_usd" > 0),
	CONSTRAINT "auto_top_ups_cap_covers_amount" CHECK("auto_top_ups"."monthly_cap_micro_usd" >= "auto_top_ups"."amount_micro_usd")
);
--> statement-breakpoint
CREATE TABLE `saved_cards` (
	`org_id` text PRIMARY KEY NOT NULL,
	`payment_method_id` text NOT NULL,
	`brand` text,
	`last4` text,
	`exp_month` integer,
	`exp_year` integer,
	`billing_country` text,
	`saved_at` integer NOT NULL,
	FOREIGN KEY (`org_id`) REFERENCES `orgs`(`id`) ON UPDATE no action ON DELETE no action
);
