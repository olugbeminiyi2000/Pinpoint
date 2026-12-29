-- Extras on a comment (D-108, D-156): links and small images added after it was made, each with
-- who added it and when, and the project's most extras on one comment (5 to start, 0 to 20). An
-- image's bytes are kept where pictures are, under storage_key, and count toward the space.
CREATE TABLE "extra" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"comment_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"url" text,
	"label" text,
	"storage_key" text,
	"width" integer,
	"height" integer,
	"bytes" integer,
	"added_by" uuid NOT NULL,
	"added_key_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "extra" ADD CONSTRAINT "extra_comment_id_comment_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."comment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "extra" ADD CONSTRAINT "extra_added_by_person_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "extra" ADD CONSTRAINT "extra_added_key_id_access_key_id_fk" FOREIGN KEY ("added_key_id") REFERENCES "public"."access_key"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "extra_comment" ON "extra" USING btree ("comment_id","created_at");--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "extras_most" integer DEFAULT 5 NOT NULL;
