-- Passing a comment on (D-108, D-155): who each comment was last passed to, who each thread line
-- passed it to, and the project's most passes for one comment (null: no limit). The roles every
-- project started with that pass comments on by default (Admin, Developer, Reviewer) get the new
-- permission, as new projects' roles do.
ALTER TABLE `comment` ADD COLUMN `passed_to` char(36) NULL;--> statement-breakpoint
ALTER TABLE `comment` ADD CONSTRAINT `comment_passed_to_person_id_fk` FOREIGN KEY (`passed_to`) REFERENCES `person`(`id`) ON DELETE no action;--> statement-breakpoint
ALTER TABLE `event` ADD COLUMN `to_person_id` char(36) NULL;--> statement-breakpoint
ALTER TABLE `event` ADD CONSTRAINT `event_to_person_id_person_id_fk` FOREIGN KEY (`to_person_id`) REFERENCES `person`(`id`) ON DELETE no action;--> statement-breakpoint
ALTER TABLE `project` ADD COLUMN `passes_most` int NULL;--> statement-breakpoint
UPDATE `role` SET `permissions` = JSON_ARRAY_APPEND(`permissions`, '$', 'pass_on') WHERE `key` IN ('admin', 'developer', 'reviewer') AND NOT JSON_CONTAINS(`permissions`, '"pass_on"');
