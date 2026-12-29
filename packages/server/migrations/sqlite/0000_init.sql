-- Pinpoint's tables on SQLite (D-126): the same tables, columns, rules and indexes as the twelve
-- Postgres migrations 0000 to 0011 together, in SQLite's words. SQLite has no uuid, list, JSON or
-- time types, so: ids are text made by the database in the uuid shape; lists and JSON documents
-- are JSON text; times are text in the shape JavaScript's toISOString writes (UTC, milliseconds,
-- "Z"), which sorts in time order; true and false are 1 and 0.
CREATE TABLE "project" (
	"id" text PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"allowed_origins" text DEFAULT '[]' NOT NULL,
	"shared_folders" text DEFAULT '[]' NOT NULL,
	"next_comment_number" integer DEFAULT 1 NOT NULL,
	"comment_max_chars" integer DEFAULT 5000 NOT NULL,
	"comments_per_day" integer DEFAULT 100,
	"space_limit_bytes" integer DEFAULT 1073741824 NOT NULL,
	"fixed_pictures_keep_days" integer,
	"created_at" text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	CONSTRAINT "project_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "environment" (
	"id" text PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) NOT NULL,
	"project_id" text NOT NULL REFERENCES "project"("id") ON DELETE cascade,
	"name" text NOT NULL,
	"base_url" text,
	"live_commit" text,
	"live_since" text
);
--> statement-breakpoint
CREATE UNIQUE INDEX "environment_project_name" ON "environment" ("project_id", "name");
--> statement-breakpoint
CREATE TABLE "person" (
	"id" text PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"password_hash" text,
	"owner" integer DEFAULT 0 NOT NULL,
	"created_at" text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	"disabled_at" text,
	CONSTRAINT "person_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) NOT NULL,
	"person_id" text NOT NULL REFERENCES "person"("id") ON DELETE cascade,
	"token_hash" text NOT NULL,
	"created_at" text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	"expires_at" text NOT NULL,
	CONSTRAINT "session_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "password_reset" (
	"id" text PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) NOT NULL,
	"person_id" text NOT NULL REFERENCES "person"("id") ON DELETE cascade,
	"token_hash" text NOT NULL,
	"created_at" text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	"expires_at" text NOT NULL,
	"used_at" text,
	CONSTRAINT "password_reset_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "role" (
	"id" text PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) NOT NULL,
	"project_id" text NOT NULL REFERENCES "project"("id") ON DELETE cascade,
	"key" text,
	"name" text NOT NULL,
	"permissions" text NOT NULL,
	"created_at" text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "role_project_name" ON "role" ("project_id", "name");
--> statement-breakpoint
CREATE UNIQUE INDEX "role_project_key" ON "role" ("project_id", "key");
--> statement-breakpoint
CREATE TABLE "membership" (
	"id" text PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) NOT NULL,
	"project_id" text NOT NULL REFERENCES "project"("id") ON DELETE cascade,
	"person_id" text NOT NULL REFERENCES "person"("id") ON DELETE cascade,
	"role_id" text NOT NULL REFERENCES "role"("id") ON DELETE no action,
	"created_at" text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "membership_project_person" ON "membership" ("project_id", "person_id");
--> statement-breakpoint
CREATE INDEX "membership_person" ON "membership" ("person_id");
--> statement-breakpoint
CREATE TABLE "access_key" (
	"id" text PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) NOT NULL,
	"project_id" text NOT NULL REFERENCES "project"("id") ON DELETE cascade,
	"person_id" text NOT NULL REFERENCES "person"("id"),
	"role_id" text REFERENCES "role"("id") ON DELETE set null,
	"role_name" text NOT NULL,
	"name" text NOT NULL,
	"hint" text NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	"last_used_at" text,
	"ends_at" text,
	"turned_off_at" text,
	"turned_off_by" text REFERENCES "person"("id"),
	CONSTRAINT "access_key_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE INDEX "access_key_project_person" ON "access_key" ("project_id", "person_id");
--> statement-breakpoint
CREATE TABLE "comment" (
	"id" text PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) NOT NULL,
	"project_id" text NOT NULL REFERENCES "project"("id") ON DELETE cascade,
	"number" integer NOT NULL,
	"client_id" text NOT NULL,
	"environment_id" text NOT NULL REFERENCES "environment"("id"),
	"commit" text,
	"changed" integer NOT NULL,
	"author_id" text NOT NULL REFERENCES "person"("id"),
	"author_key_id" text REFERENCES "access_key"("id"),
	"kind" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"title" text,
	"text" text NOT NULL,
	"page_url" text NOT NULL,
	"page_path" text NOT NULL,
	"page_title" text NOT NULL,
	"viewport" text NOT NULL,
	"browser" text NOT NULL,
	"app_context" text NOT NULL,
	"anchor" text NOT NULL,
	"plain_name" text NOT NULL,
	"tag" text NOT NULL,
	"code_location" text NOT NULL,
	"requests" text NOT NULL,
	"errors" text NOT NULL,
	"steps" text NOT NULL,
	"claimed_by" text REFERENCES "person"("id"),
	"claimed_key_id" text REFERENCES "access_key"("id"),
	"fix_commit" text,
	"screen_left_out" text,
	"created_at" text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	"updated_at" text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	CONSTRAINT "comment_number_positive" CHECK ("number" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "comment_project_number" ON "comment" ("project_id", "number");
--> statement-breakpoint
CREATE UNIQUE INDEX "comment_project_client" ON "comment" ("project_id", "client_id");
--> statement-breakpoint
CREATE TABLE "event" (
	"id" text PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) NOT NULL,
	"comment_id" text NOT NULL REFERENCES "comment"("id") ON DELETE cascade,
	"actor_person_id" text REFERENCES "person"("id"),
	"actor_key_id" text REFERENCES "access_key"("id"),
	"type" text NOT NULL,
	"text" text,
	"from_status" text,
	"to_status" text,
	"commit" text,
	"created_at" text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "picture" (
	"id" text PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) NOT NULL,
	"comment_id" text NOT NULL REFERENCES "comment"("id") ON DELETE cascade,
	"kind" text NOT NULL,
	"storage_key" text NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"bytes" integer NOT NULL,
	"mixed" integer DEFAULT 0 NOT NULL,
	"removed_at" text,
	"created_at" text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "picture_comment_kind" ON "picture" ("comment_id", "kind");
--> statement-breakpoint
CREATE TABLE "change_record" (
	"seq" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	"project_id" text REFERENCES "project"("id") ON DELETE cascade,
	"by_person_id" text REFERENCES "person"("id"),
	"what" text NOT NULL,
	"about_person_id" text REFERENCES "person"("id"),
	"role" text,
	"before" text,
	"note" text,
	"created_at" text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX "change_record_project" ON "change_record" ("project_id", "seq");
--> statement-breakpoint
CREATE TABLE "invite" (
	"id" text PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) NOT NULL,
	"project_id" text NOT NULL REFERENCES "project"("id") ON DELETE cascade,
	"role_id" text NOT NULL REFERENCES "role"("id") ON DELETE cascade,
	"token_hash" text NOT NULL,
	"made_by" text REFERENCES "person"("id"),
	"created_at" text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	"expires_at" text NOT NULL,
	"used_at" text,
	"used_by" text REFERENCES "person"("id"),
	"cancelled_at" text,
	CONSTRAINT "invite_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "widget_token" (
	"id" text PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) NOT NULL,
	"project_id" text NOT NULL REFERENCES "project"("id") ON DELETE cascade,
	"person_id" text NOT NULL REFERENCES "person"("id"),
	"origin" text NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	"last_used_at" text,
	"expires_at" text NOT NULL,
	"ended_at" text,
	CONSTRAINT "widget_token_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE INDEX "widget_token_project_person" ON "widget_token" ("project_id", "person_id");
--> statement-breakpoint
CREATE TABLE "build" (
	"id" text PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) NOT NULL,
	"project_id" text NOT NULL REFERENCES "project"("id") ON DELETE cascade,
	"commit" text NOT NULL,
	"changed" integer NOT NULL,
	"built_at" text NOT NULL,
	"created_at" text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	"updated_at" text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "build_project_commit" ON "build" ("project_id", "commit");
--> statement-breakpoint
CREATE TABLE "piece" (
	"fingerprint" text PRIMARY KEY NOT NULL,
	"file" text NOT NULL,
	"elements" text NOT NULL,
	"no_root" text NOT NULL,
	"created_at" text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "build_file" (
	"build_id" text NOT NULL REFERENCES "build"("id") ON DELETE cascade,
	"file_code" text NOT NULL,
	"file" text NOT NULL,
	"piece_fingerprint" text NOT NULL,
	CONSTRAINT "build_file_build_id_file_code_pk" PRIMARY KEY("build_id", "file_code")
);
--> statement-breakpoint
CREATE INDEX "build_file_piece" ON "build_file" ("piece_fingerprint");
--> statement-breakpoint
CREATE TABLE "deploy" (
	"id" text PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) NOT NULL,
	"environment_id" text NOT NULL REFERENCES "environment"("id") ON DELETE cascade,
	"commit" text NOT NULL,
	"previous_commit" text,
	"by_person_id" text REFERENCES "person"("id"),
	"by_key_id" text REFERENCES "access_key"("id"),
	"deployed_at" text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "deployed_commit" (
	"environment_id" text NOT NULL REFERENCES "environment"("id") ON DELETE cascade,
	"commit" text NOT NULL,
	"deploy_id" text NOT NULL REFERENCES "deploy"("id") ON DELETE cascade,
	CONSTRAINT "deployed_commit_environment_id_commit_pk" PRIMARY KEY("environment_id", "commit")
);
