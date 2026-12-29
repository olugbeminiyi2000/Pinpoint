-- Each line of a thread gets its place in it, 1 for the first, and the thread is read in that order (D-129).
-- The lines already there are numbered by time (lines of the same time in any order: MySQL kept none).
ALTER TABLE `event` ADD COLUMN `seq` int NOT NULL DEFAULT 0;--> statement-breakpoint
UPDATE `event` JOIN (SELECT `id`, row_number() OVER (PARTITION BY `comment_id` ORDER BY `created_at`, `id`) AS `place` FROM `event`) AS `ordered` ON `ordered`.`id` = `event`.`id` SET `event`.`seq` = `ordered`.`place`;--> statement-breakpoint
CREATE UNIQUE INDEX `event_comment_seq` ON `event` (`comment_id`,`seq`);
