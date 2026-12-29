-- Each comment's page group (D-077, D-150), worked out by the server; the comments already there get
-- theirs when the server starts (fillPageGroups). And each project's page names, none at first.
ALTER TABLE "comment" ADD COLUMN "page_group" varchar(400) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "page_names" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
CREATE INDEX "comment_project_group" ON "comment" USING btree ("project_id","page_group");
