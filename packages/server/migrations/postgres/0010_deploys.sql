CREATE TABLE "deploy" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"environment_id" uuid NOT NULL,
	"commit" text NOT NULL,
	"previous_commit" text,
	"by_person_id" uuid,
	"by_key_id" uuid,
	"deployed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "deployed_commit" (
	"environment_id" uuid NOT NULL,
	"commit" text NOT NULL,
	"deploy_id" uuid NOT NULL,
	CONSTRAINT "deployed_commit_environment_id_commit_pk" PRIMARY KEY("environment_id","commit")
);
--> statement-breakpoint
ALTER TABLE "deploy" ADD CONSTRAINT "deploy_environment_id_environment_id_fk" FOREIGN KEY ("environment_id") REFERENCES "public"."environment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deploy" ADD CONSTRAINT "deploy_by_person_id_person_id_fk" FOREIGN KEY ("by_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deploy" ADD CONSTRAINT "deploy_by_key_id_access_key_id_fk" FOREIGN KEY ("by_key_id") REFERENCES "public"."access_key"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deployed_commit" ADD CONSTRAINT "deployed_commit_environment_id_environment_id_fk" FOREIGN KEY ("environment_id") REFERENCES "public"."environment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deployed_commit" ADD CONSTRAINT "deployed_commit_deploy_id_deploy_id_fk" FOREIGN KEY ("deploy_id") REFERENCES "public"."deploy"("id") ON DELETE cascade ON UPDATE no action;