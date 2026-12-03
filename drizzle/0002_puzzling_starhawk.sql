CREATE TABLE `guest_sessions` (
	`token` text PRIMARY KEY NOT NULL,
	`dni` text NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `client_profiles` ADD `partner_one` text;--> statement-breakpoint
ALTER TABLE `client_profiles` ADD `partner_two` text;--> statement-breakpoint
ALTER TABLE `client_profiles` ADD `event_date` text;--> statement-breakpoint
ALTER TABLE `client_profiles` ADD `maps_url` text;--> statement-breakpoint
ALTER TABLE `client_profiles` ADD `drive_url` text;--> statement-breakpoint
ALTER TABLE `client_profiles` ADD `contacts_json` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `client_profiles` ADD `guest_slug` text;--> statement-breakpoint
ALTER TABLE `client_profiles` ADD `invite_salt` text;--> statement-breakpoint
ALTER TABLE `client_profiles` ADD `invite_hash` text;--> statement-breakpoint
CREATE UNIQUE INDEX `client_profiles_guest_slug_unique` ON `client_profiles` (`guest_slug`);