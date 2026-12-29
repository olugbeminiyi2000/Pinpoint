-- Passing a comment on (D-108, D-155): who each comment was last passed to, who each thread line
-- passed it to, and the project's most passes for one comment (null: no limit). The roles every
-- project started with that pass comments on by default (Admin, Developer, Reviewer) get the new
-- permission, as new projects' roles do.
ALTER TABLE `comment` ADD `passed_to` text REFERENCES `person`(`id`);--> statement-breakpoint
ALTER TABLE `event` ADD `to_person_id` text REFERENCES `person`(`id`);--> statement-breakpoint
ALTER TABLE `project` ADD `passes_most` integer;--> statement-breakpoint
UPDATE `role` SET `permissions` = json_insert(`permissions`, '$[#]', 'pass_on') WHERE `key` IN ('admin', 'developer', 'reviewer') AND NOT EXISTS (SELECT 1 FROM json_each(`role`.`permissions`) WHERE json_each.value = 'pass_on');
