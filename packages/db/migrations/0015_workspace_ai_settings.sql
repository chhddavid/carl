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
--> statement-breakpoint
-- The switch was per organization: every workspace linked to it keeps the organization's choice.
INSERT INTO `workspace_ai_settings` (`team_id`, `org_id`, `own_key`, `set_by`, `updated_at`)
SELECT `slack_installations`.`team_id`, `org_ai_settings`.`org_id`, `org_ai_settings`.`own_key`, `org_ai_settings`.`set_by`, `org_ai_settings`.`updated_at`
FROM `org_ai_settings` INNER JOIN `slack_installations` ON `slack_installations`.`org_id` = `org_ai_settings`.`org_id`;
