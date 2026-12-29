CREATE TABLE "access_key" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"role_id" uuid,
	"role_name" text NOT NULL,
	"name" text NOT NULL,
	"hint" text NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"turned_off_at" timestamp with time zone,
	"turned_off_by" uuid,
	CONSTRAINT "access_key_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "comment" ADD COLUMN "author_key_id" uuid;--> statement-breakpoint
ALTER TABLE "comment" ADD COLUMN "claimed_key_id" uuid;--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "actor_key_id" uuid;--> statement-breakpoint
ALTER TABLE "access_key" ADD CONSTRAINT "access_key_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_key" ADD CONSTRAINT "access_key_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_key" ADD CONSTRAINT "access_key_role_id_role_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."role"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_key" ADD CONSTRAINT "access_key_turned_off_by_person_id_fk" FOREIGN KEY ("turned_off_by") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "access_key_project_person" ON "access_key" USING btree ("project_id","person_id");--> statement-breakpoint
ALTER TABLE "comment" ADD CONSTRAINT "comment_author_key_id_access_key_id_fk" FOREIGN KEY ("author_key_id") REFERENCES "public"."access_key"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comment" ADD CONSTRAINT "comment_claimed_key_id_access_key_id_fk" FOREIGN KEY ("claimed_key_id") REFERENCES "public"."access_key"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event" ADD CONSTRAINT "event_actor_key_id_access_key_id_fk" FOREIGN KEY ("actor_key_id") REFERENCES "public"."access_key"("id") ON DELETE no action ON UPDATE no action;