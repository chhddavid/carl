CREATE TABLE `org_ai_settings` (
	`org_id` text PRIMARY KEY NOT NULL,
	`own_key` integer NOT NULL,
	`set_by` text NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`org_id`) REFERENCES `orgs`(`id`) ON UPDATE no action ON DELETE no action
);
