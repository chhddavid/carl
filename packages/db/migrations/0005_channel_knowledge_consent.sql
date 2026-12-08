ALTER TABLE `slack_installations` ADD `knowledge_consented_at` integer;
--> statement-breakpoint
CREATE TABLE `slack_knowledge_wipes` (
  `team_id` text NOT NULL,
  `org_id` text NOT NULL,
  `installed_at` integer NOT NULL,
  `consented_at` integer,
  PRIMARY KEY (`team_id`, `org_id`, `installed_at`)
);
--> statement-breakpoint
CREATE TRIGGER `slack_installation_knowledge_wipe`
AFTER DELETE ON `slack_installations`
BEGIN
  INSERT OR IGNORE INTO `slack_knowledge_wipes` (`team_id`, `org_id`, `installed_at`, `consented_at`)
  VALUES (OLD.`team_id`, OLD.`org_id`, OLD.`installed_at`, OLD.`knowledge_consented_at`);
END;
