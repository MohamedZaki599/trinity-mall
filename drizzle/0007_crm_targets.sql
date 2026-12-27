CREATE TABLE "crm_targets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid,
	"metric" text NOT NULL,
	"goal" integer NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"active" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "crm_targets_metric_check" CHECK ("crm_targets"."metric" in ('calls','contacts','tasks_completed','viewings_completed')),
	CONSTRAINT "crm_targets_goal_check" CHECK ("crm_targets"."goal" between 1 and 1000000),
	CONSTRAINT "crm_targets_period_check" CHECK ("crm_targets"."ends_on" - "crm_targets"."starts_on" between 0 and 365)
);
--> statement-breakpoint
ALTER TABLE "crm_targets" ADD CONSTRAINT "crm_targets_user_id_crm_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."crm_users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "crm_targets_active_period" ON "crm_targets" USING btree ("user_id","starts_on","ends_on") WHERE "crm_targets"."active";