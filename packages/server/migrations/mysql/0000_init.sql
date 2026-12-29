-- Pinpoint's tables on MySQL 8.4 (D-128): the same tables, columns, rules and indexes as the twelve
-- Postgres migrations 0000 to 0011 together, in MySQL's words. Ids are char(36) in the uuid shape;
-- lists and documents are JSON; times are datetime(3) in UTC (the server sets each connection's time
-- zone to UTC); true and false are tinyint(1). Text a unique rule or an index reads has a length
-- (MySQL needs one), longer than anything the API accepts. Every table compares text byte for byte
-- (utf8mb4_bin), as Postgres does: "Ada" and "ada" are two names. Foreign keys are their own lines,
-- because MySQL ignores a REFERENCES written on the column itself.
CREATE TABLE `project` (
	`id` char(36) NOT NULL DEFAULT (uuid()) PRIMARY KEY,
	`key` varchar(255) NOT NULL,
	`name` text NOT NULL,
	`allowed_origins` json NOT NULL DEFAULT (json_array()),
	`shared_folders` json NOT NULL DEFAULT (json_array()),
	`next_comment_number` int NOT NULL DEFAULT 1,
	`comment_max_chars` int NOT NULL DEFAULT 5000,
	`comments_per_day` int DEFAULT 100,
	`space_limit_bytes` bigint NOT NULL DEFAULT 1073741824,
	`fixed_pictures_keep_days` int,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `project_key_unique` UNIQUE(`key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `environment` (
	`id` char(36) NOT NULL DEFAULT (uuid()) PRIMARY KEY,
	`project_id` char(36) NOT NULL,
	`name` varchar(255) NOT NULL,
	`base_url` text,
	`live_commit` text,
	`live_since` datetime(3),
	CONSTRAINT `environment_project_id_project_id_fk` FOREIGN KEY (`project_id`) REFERENCES `project`(`id`) ON DELETE cascade
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE UNIQUE INDEX `environment_project_name` ON `environment` (`project_id`, `name`);
--> statement-breakpoint
CREATE TABLE `person` (
	`id` char(36) NOT NULL DEFAULT (uuid()) PRIMARY KEY,
	`email` varchar(320) NOT NULL,
	`name` text NOT NULL,
	`password_hash` text,
	`owner` tinyint(1) NOT NULL DEFAULT 0,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`disabled_at` datetime(3),
	CONSTRAINT `person_email_unique` UNIQUE(`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `session` (
	`id` char(36) NOT NULL DEFAULT (uuid()) PRIMARY KEY,
	`person_id` char(36) NOT NULL,
	`token_hash` varchar(255) NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`expires_at` datetime(3) NOT NULL,
	CONSTRAINT `session_token_hash_unique` UNIQUE(`token_hash`),
	CONSTRAINT `session_person_id_person_id_fk` FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON DELETE cascade
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `password_reset` (
	`id` char(36) NOT NULL DEFAULT (uuid()) PRIMARY KEY,
	`person_id` char(36) NOT NULL,
	`token_hash` varchar(255) NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`expires_at` datetime(3) NOT NULL,
	`used_at` datetime(3),
	CONSTRAINT `password_reset_token_hash_unique` UNIQUE(`token_hash`),
	CONSTRAINT `password_reset_person_id_person_id_fk` FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON DELETE cascade
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `role` (
	`id` char(36) NOT NULL DEFAULT (uuid()) PRIMARY KEY,
	`project_id` char(36) NOT NULL,
	`key` varchar(255),
	`name` varchar(255) NOT NULL,
	`permissions` json NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `role_project_id_project_id_fk` FOREIGN KEY (`project_id`) REFERENCES `project`(`id`) ON DELETE cascade
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE UNIQUE INDEX `role_project_name` ON `role` (`project_id`, `name`);
--> statement-breakpoint
CREATE UNIQUE INDEX `role_project_key` ON `role` (`project_id`, `key`);
--> statement-breakpoint
CREATE TABLE `membership` (
	`id` char(36) NOT NULL DEFAULT (uuid()) PRIMARY KEY,
	`project_id` char(36) NOT NULL,
	`person_id` char(36) NOT NULL,
	`role_id` char(36) NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `membership_project_id_project_id_fk` FOREIGN KEY (`project_id`) REFERENCES `project`(`id`) ON DELETE cascade,
	CONSTRAINT `membership_person_id_person_id_fk` FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON DELETE cascade,
	CONSTRAINT `membership_role_id_role_id_fk` FOREIGN KEY (`role_id`) REFERENCES `role`(`id`) ON DELETE no action
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE UNIQUE INDEX `membership_project_person` ON `membership` (`project_id`, `person_id`);
--> statement-breakpoint
CREATE INDEX `membership_person` ON `membership` (`person_id`);
--> statement-breakpoint
CREATE TABLE `access_key` (
	`id` char(36) NOT NULL DEFAULT (uuid()) PRIMARY KEY,
	`project_id` char(36) NOT NULL,
	`person_id` char(36) NOT NULL,
	`role_id` char(36),
	`role_name` text NOT NULL,
	`name` text NOT NULL,
	`hint` text NOT NULL,
	`token_hash` varchar(255) NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`last_used_at` datetime(3),
	`ends_at` datetime(3),
	`turned_off_at` datetime(3),
	`turned_off_by` char(36),
	CONSTRAINT `access_key_token_hash_unique` UNIQUE(`token_hash`),
	CONSTRAINT `access_key_project_id_project_id_fk` FOREIGN KEY (`project_id`) REFERENCES `project`(`id`) ON DELETE cascade,
	CONSTRAINT `access_key_person_id_person_id_fk` FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON DELETE no action,
	CONSTRAINT `access_key_role_id_role_id_fk` FOREIGN KEY (`role_id`) REFERENCES `role`(`id`) ON DELETE set null,
	CONSTRAINT `access_key_turned_off_by_person_id_fk` FOREIGN KEY (`turned_off_by`) REFERENCES `person`(`id`) ON DELETE no action
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE INDEX `access_key_project_person` ON `access_key` (`project_id`, `person_id`);
--> statement-breakpoint
CREATE TABLE `comment` (
	`id` char(36) NOT NULL DEFAULT (uuid()) PRIMARY KEY,
	`project_id` char(36) NOT NULL,
	`number` int NOT NULL,
	`client_id` varchar(255) NOT NULL,
	`environment_id` char(36) NOT NULL,
	`commit` text,
	`changed` tinyint(1) NOT NULL,
	`author_id` char(36) NOT NULL,
	`author_key_id` char(36),
	`kind` varchar(32) NOT NULL,
	`status` varchar(32) NOT NULL DEFAULT 'open',
	`title` text,
	`text` text NOT NULL,
	`page_url` text NOT NULL,
	`page_path` text NOT NULL,
	`page_title` text NOT NULL,
	`viewport` json NOT NULL,
	`browser` text NOT NULL,
	`app_context` json NOT NULL,
	`anchor` json NOT NULL,
	`plain_name` text NOT NULL,
	`tag` text NOT NULL,
	`code_location` json NOT NULL,
	`requests` json NOT NULL,
	`errors` json NOT NULL,
	`steps` json NOT NULL,
	`claimed_by` char(36),
	`claimed_key_id` char(36),
	`fix_commit` text,
	`screen_left_out` text,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `comment_number_positive` CHECK (`number` > 0),
	CONSTRAINT `comment_project_id_project_id_fk` FOREIGN KEY (`project_id`) REFERENCES `project`(`id`) ON DELETE cascade,
	CONSTRAINT `comment_environment_id_environment_id_fk` FOREIGN KEY (`environment_id`) REFERENCES `environment`(`id`) ON DELETE no action,
	CONSTRAINT `comment_author_id_person_id_fk` FOREIGN KEY (`author_id`) REFERENCES `person`(`id`) ON DELETE no action,
	CONSTRAINT `comment_author_key_id_access_key_id_fk` FOREIGN KEY (`author_key_id`) REFERENCES `access_key`(`id`) ON DELETE no action,
	CONSTRAINT `comment_claimed_by_person_id_fk` FOREIGN KEY (`claimed_by`) REFERENCES `person`(`id`) ON DELETE no action,
	CONSTRAINT `comment_claimed_key_id_access_key_id_fk` FOREIGN KEY (`claimed_key_id`) REFERENCES `access_key`(`id`) ON DELETE no action
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE UNIQUE INDEX `comment_project_number` ON `comment` (`project_id`, `number`);
--> statement-breakpoint
CREATE UNIQUE INDEX `comment_project_client` ON `comment` (`project_id`, `client_id`);
--> statement-breakpoint
CREATE TABLE `event` (
	`id` char(36) NOT NULL DEFAULT (uuid()) PRIMARY KEY,
	`comment_id` char(36) NOT NULL,
	`actor_person_id` char(36),
	`actor_key_id` char(36),
	`type` text NOT NULL,
	`text` text,
	`from_status` text,
	`to_status` text,
	`commit` text,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `event_comment_id_comment_id_fk` FOREIGN KEY (`comment_id`) REFERENCES `comment`(`id`) ON DELETE cascade,
	CONSTRAINT `event_actor_person_id_person_id_fk` FOREIGN KEY (`actor_person_id`) REFERENCES `person`(`id`) ON DELETE no action,
	CONSTRAINT `event_actor_key_id_access_key_id_fk` FOREIGN KEY (`actor_key_id`) REFERENCES `access_key`(`id`) ON DELETE no action
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `picture` (
	`id` char(36) NOT NULL DEFAULT (uuid()) PRIMARY KEY,
	`comment_id` char(36) NOT NULL,
	`kind` varchar(32) NOT NULL,
	`storage_key` text NOT NULL,
	`width` int NOT NULL,
	`height` int NOT NULL,
	`bytes` int NOT NULL,
	`mixed` tinyint(1) NOT NULL DEFAULT 0,
	`removed_at` datetime(3),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `picture_comment_id_comment_id_fk` FOREIGN KEY (`comment_id`) REFERENCES `comment`(`id`) ON DELETE cascade
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE UNIQUE INDEX `picture_comment_kind` ON `picture` (`comment_id`, `kind`);
--> statement-breakpoint
CREATE TABLE `change_record` (
	`seq` bigint NOT NULL AUTO_INCREMENT PRIMARY KEY,
	`project_id` char(36),
	`by_person_id` char(36),
	`what` text NOT NULL,
	`about_person_id` char(36),
	`role` text,
	`before` text,
	`note` text,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `change_record_project_id_project_id_fk` FOREIGN KEY (`project_id`) REFERENCES `project`(`id`) ON DELETE cascade,
	CONSTRAINT `change_record_by_person_id_person_id_fk` FOREIGN KEY (`by_person_id`) REFERENCES `person`(`id`) ON DELETE no action,
	CONSTRAINT `change_record_about_person_id_person_id_fk` FOREIGN KEY (`about_person_id`) REFERENCES `person`(`id`) ON DELETE no action
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE INDEX `change_record_project` ON `change_record` (`project_id`, `seq`);
--> statement-breakpoint
CREATE TABLE `invite` (
	`id` char(36) NOT NULL DEFAULT (uuid()) PRIMARY KEY,
	`project_id` char(36) NOT NULL,
	`role_id` char(36) NOT NULL,
	`token_hash` varchar(255) NOT NULL,
	`made_by` char(36),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`expires_at` datetime(3) NOT NULL,
	`used_at` datetime(3),
	`used_by` char(36),
	`cancelled_at` datetime(3),
	CONSTRAINT `invite_token_hash_unique` UNIQUE(`token_hash`),
	CONSTRAINT `invite_project_id_project_id_fk` FOREIGN KEY (`project_id`) REFERENCES `project`(`id`) ON DELETE cascade,
	CONSTRAINT `invite_role_id_role_id_fk` FOREIGN KEY (`role_id`) REFERENCES `role`(`id`) ON DELETE cascade,
	CONSTRAINT `invite_made_by_person_id_fk` FOREIGN KEY (`made_by`) REFERENCES `person`(`id`) ON DELETE no action,
	CONSTRAINT `invite_used_by_person_id_fk` FOREIGN KEY (`used_by`) REFERENCES `person`(`id`) ON DELETE no action
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `widget_token` (
	`id` char(36) NOT NULL DEFAULT (uuid()) PRIMARY KEY,
	`project_id` char(36) NOT NULL,
	`person_id` char(36) NOT NULL,
	`origin` text NOT NULL,
	`token_hash` varchar(255) NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`last_used_at` datetime(3),
	`expires_at` datetime(3) NOT NULL,
	`ended_at` datetime(3),
	CONSTRAINT `widget_token_token_hash_unique` UNIQUE(`token_hash`),
	CONSTRAINT `widget_token_project_id_project_id_fk` FOREIGN KEY (`project_id`) REFERENCES `project`(`id`) ON DELETE cascade,
	CONSTRAINT `widget_token_person_id_person_id_fk` FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON DELETE no action
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE INDEX `widget_token_project_person` ON `widget_token` (`project_id`, `person_id`);
--> statement-breakpoint
CREATE TABLE `build` (
	`id` char(36) NOT NULL DEFAULT (uuid()) PRIMARY KEY,
	`project_id` char(36) NOT NULL,
	`commit` varchar(255) NOT NULL,
	`changed` tinyint(1) NOT NULL,
	`built_at` datetime(3) NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `build_project_id_project_id_fk` FOREIGN KEY (`project_id`) REFERENCES `project`(`id`) ON DELETE cascade
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE UNIQUE INDEX `build_project_commit` ON `build` (`project_id`, `commit`);
--> statement-breakpoint
CREATE TABLE `piece` (
	`fingerprint` varchar(255) NOT NULL PRIMARY KEY,
	`file` text NOT NULL,
	`elements` json NOT NULL,
	`no_root` json NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `build_file` (
	`build_id` char(36) NOT NULL,
	`file_code` varchar(255) NOT NULL,
	`file` text NOT NULL,
	`piece_fingerprint` varchar(255) NOT NULL,
	CONSTRAINT `build_file_build_id_file_code_pk` PRIMARY KEY(`build_id`, `file_code`),
	CONSTRAINT `build_file_build_id_build_id_fk` FOREIGN KEY (`build_id`) REFERENCES `build`(`id`) ON DELETE cascade
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE INDEX `build_file_piece` ON `build_file` (`piece_fingerprint`);
--> statement-breakpoint
CREATE TABLE `deploy` (
	`id` char(36) NOT NULL DEFAULT (uuid()) PRIMARY KEY,
	`environment_id` char(36) NOT NULL,
	`commit` text NOT NULL,
	`previous_commit` text,
	`by_person_id` char(36),
	`by_key_id` char(36),
	`deployed_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `deploy_environment_id_environment_id_fk` FOREIGN KEY (`environment_id`) REFERENCES `environment`(`id`) ON DELETE cascade,
	CONSTRAINT `deploy_by_person_id_person_id_fk` FOREIGN KEY (`by_person_id`) REFERENCES `person`(`id`) ON DELETE no action,
	CONSTRAINT `deploy_by_key_id_access_key_id_fk` FOREIGN KEY (`by_key_id`) REFERENCES `access_key`(`id`) ON DELETE no action
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `deployed_commit` (
	`environment_id` char(36) NOT NULL,
	`commit` varchar(255) NOT NULL,
	`deploy_id` char(36) NOT NULL,
	CONSTRAINT `deployed_commit_environment_id_commit_pk` PRIMARY KEY(`environment_id`, `commit`),
	CONSTRAINT `deployed_commit_environment_id_environment_id_fk` FOREIGN KEY (`environment_id`) REFERENCES `environment`(`id`) ON DELETE cascade,
	CONSTRAINT `deployed_commit_deploy_id_deploy_id_fk` FOREIGN KEY (`deploy_id`) REFERENCES `deploy`(`id`) ON DELETE cascade
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
