CREATE TABLE `checkout_attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`pack_micro_usd` integer NOT NULL,
	`ip_country` text,
	`billing_country` text,
	`outcome` text NOT NULL,
	`stripe_session_id` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`org_id`) REFERENCES `orgs`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `checkout_attempts_stripe_session_id_unique` ON `checkout_attempts` (`stripe_session_id`);--> statement-breakpoint
CREATE INDEX `checkout_attempts_org_created_at` ON `checkout_attempts` (`org_id`,`created_at`);