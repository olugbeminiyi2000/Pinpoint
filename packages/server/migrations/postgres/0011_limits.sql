ALTER TABLE "comment" ADD COLUMN "screen_left_out" text;--> statement-breakpoint
ALTER TABLE "picture" ADD COLUMN "removed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "comments_per_day" integer DEFAULT 100;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "space_limit_bytes" bigint DEFAULT 1073741824 NOT NULL;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "fixed_pictures_keep_days" integer;