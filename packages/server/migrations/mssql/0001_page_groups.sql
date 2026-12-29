-- Each comment's page group (D-077, D-150), worked out by the server; the comments already there get
-- theirs when the server starts (fillPageGroups). And each project's page names, none at first.
ALTER TABLE [comment] ADD [page_group] nvarchar(400) COLLATE Latin1_General_100_BIN2 NOT NULL DEFAULT N'';--> statement-breakpoint
ALTER TABLE [project] ADD [page_names] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL DEFAULT N'[]';--> statement-breakpoint
CREATE INDEX [comment_project_group] ON [comment] ([project_id], [page_group]);
