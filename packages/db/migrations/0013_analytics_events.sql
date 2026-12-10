CREATE TABLE `analytics_clients` (
	`org_id` text PRIMARY KEY NOT NULL,
	`client_id` text NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`org_id`) REFERENCES `orgs`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `analytics_events` (
	`key` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL
);
