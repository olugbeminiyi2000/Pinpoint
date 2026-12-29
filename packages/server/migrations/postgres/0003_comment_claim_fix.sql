ALTER TABLE "comment" ADD COLUMN "claimed_by" uuid;--> statement-breakpoint
ALTER TABLE "comment" ADD COLUMN "fix_commit" text;--> statement-breakpoint
ALTER TABLE "comment" ADD CONSTRAINT "comment_claimed_by_person_id_fk" FOREIGN KEY ("claimed_by") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;