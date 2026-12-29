-- Each line of a thread gets its place in it, 1 for the first, and the thread is read in that order (D-129).
-- The lines already there are numbered in the order they were shown so far: by time, then as Postgres kept them.
ALTER TABLE "event" ADD COLUMN "seq" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE "event" SET "seq" = "ordered"."place" FROM (SELECT "id", row_number() OVER (PARTITION BY "comment_id" ORDER BY "created_at", ctid) AS "place" FROM "event") AS "ordered" WHERE "event"."id" = "ordered"."id";--> statement-breakpoint
CREATE UNIQUE INDEX "event_comment_seq" ON "event" USING btree ("comment_id","seq");
