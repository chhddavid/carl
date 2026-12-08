CREATE TABLE `github_installations` (
	`installation_id` integer PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`account_login` text NOT NULL,
	`account_type` text NOT NULL,
	`linked_by` text NOT NULL,
	`linked_at` integer NOT NULL,
	FOREIGN KEY (`org_id`) REFERENCES `orgs`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `github_installations_org_id` ON `github_installations` (`org_id`);