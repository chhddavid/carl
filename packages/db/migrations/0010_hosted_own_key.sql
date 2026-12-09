CREATE TABLE `workspace_ai_settings` (
	`team_id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`own_key` integer NOT NULL,
	`set_by` text NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`org_id`) REFERENCES `orgs`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `workspace_ai_settings_org_id` ON `workspace_ai_settings` (`org_id`);