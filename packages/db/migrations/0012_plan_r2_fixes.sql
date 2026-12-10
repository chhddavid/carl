ALTER TABLE `orgs` ADD `plan_stripe_customer_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `orgs_plan_stripe_customer_id_unique` ON `orgs` (`plan_stripe_customer_id`);--> statement-breakpoint
ALTER TABLE `subscriptions` ADD `paid_period_end` integer;--> statement-breakpoint
ALTER TABLE `subscriptions` ADD `stripe_created` integer;--> statement-breakpoint
ALTER TABLE `subscriptions` ADD `refused_at` integer;