-- Extras on a comment (D-108, D-156): links and small images added after it was made, each with
-- who added it and when, and the project's most extras on one comment (5 to start, 0 to 20). An
-- image's bytes are kept where pictures are, under storage_key, and count toward the space.
CREATE TABLE "extra" (
	"id" text PRIMARY KEY NOT NULL,
	"comment_id" text NOT NULL REFERENCES "comment"("id") ON DELETE cascade,
	"kind" text NOT NULL,
	"url" text,
	"label" text,
	"storage_key" text,
	"width" integer,
	"height" integer,
	"bytes" integer,
	"added_by" text NOT NULL REFERENCES "person"("id"),
	"added_key_id" text REFERENCES "access_key"("id"),
	"created_at" text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX "extra_comment" ON "extra" ("comment_id", "created_at");--> statement-breakpoint
ALTER TABLE `project` ADD `extras_most` integer DEFAULT 5 NOT NULL;
