-- Each comment's page group (D-077, D-150), worked out by the server; the comments already there get
-- theirs when the server starts (fillPageGroups). And each project's page names, none at first.
-- TiDB takes no default worked out by a function on a column added to a table already there, so the
-- column may be empty: the projects there get an empty list now, and the store writes one into
-- every project it makes.
ALTER TABLE `comment` ADD COLUMN `page_group` varchar(400) NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE `project` ADD COLUMN `page_names` json NULL;--> statement-breakpoint
UPDATE `project` SET `page_names` = json_array();--> statement-breakpoint
CREATE INDEX `comment_project_group` ON `comment` (`project_id`, `page_group`);
