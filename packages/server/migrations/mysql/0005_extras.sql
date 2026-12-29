-- Extras on a comment (D-108, D-156): links and small images added after it was made, each with
-- who added it and when, and the project's most extras on one comment (5 to start, 0 to 20). An
-- image's bytes are kept where pictures are, under storage_key, and count toward the space.
CREATE TABLE `extra` (
	`id` char(36) NOT NULL DEFAULT (uuid()) PRIMARY KEY,
	`comment_id` char(36) NOT NULL,
	`kind` varchar(32) NOT NULL,
	`url` text,
	`label` text,
	`storage_key` text,
	`width` int,
	`height` int,
	`bytes` int,
	`added_by` char(36) NOT NULL,
	`added_key_id` char(36),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `extra_comment_id_comment_id_fk` FOREIGN KEY (`comment_id`) REFERENCES `comment`(`id`) ON DELETE cascade,
	CONSTRAINT `extra_added_by_person_id_fk` FOREIGN KEY (`added_by`) REFERENCES `person`(`id`) ON DELETE no action,
	CONSTRAINT `extra_added_key_id_access_key_id_fk` FOREIGN KEY (`added_key_id`) REFERENCES `access_key`(`id`) ON DELETE no action
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE INDEX `extra_comment` ON `extra` (`comment_id`, `created_at`);--> statement-breakpoint
ALTER TABLE `project` ADD COLUMN `extras_most` int NOT NULL DEFAULT 5;
