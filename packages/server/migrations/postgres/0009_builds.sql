CREATE TABLE "build" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"commit" text NOT NULL,
	"changed" boolean NOT NULL,
	"built_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "build_file" (
	"build_id" uuid NOT NULL,
	"file_code" text NOT NULL,
	"file" text NOT NULL,
	"piece_fingerprint" text NOT NULL,
	CONSTRAINT "build_file_build_id_file_code_pk" PRIMARY KEY("build_id","file_code")
);
--> statement-breakpoint
CREATE TABLE "piece" (
	"fingerprint" text PRIMARY KEY NOT NULL,
	"file" text NOT NULL,
	"elements" jsonb NOT NULL,
	"no_root" text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "build" ADD CONSTRAINT "build_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "build_file" ADD CONSTRAINT "build_file_build_id_build_id_fk" FOREIGN KEY ("build_id") REFERENCES "public"."build"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "build_project_commit" ON "build" USING btree ("project_id","commit");--> statement-breakpoint
CREATE INDEX "build_file_piece" ON "build_file" USING btree ("piece_fingerprint");