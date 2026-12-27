CREATE TABLE "activity_corrections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"activity_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"operation" uuid NOT NULL,
	"revision" integer NOT NULL,
	"reason" text NOT NULL,
	"summary" text NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activity_corrections_actor_operation" UNIQUE("actor_id","operation"),
	CONSTRAINT "activity_corrections_activity_revision" UNIQUE("activity_id","revision"),
	CONSTRAINT "activity_corrections_content" CHECK ("activity_corrections"."revision" > 0 and
    length(btrim("activity_corrections"."reason")) between 1 and 300 and length(btrim("activity_corrections"."summary")) between 1 and 1000)
);
--> statement-breakpoint
CREATE TABLE "lead_activities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enquiry_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"operation" uuid NOT NULL,
	"kind" text NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"direction" text,
	"outcome" text,
	"duration_seconds" integer,
	"summary" text NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "lead_activities_actor_operation" UNIQUE("actor_id","operation"),
	CONSTRAINT "lead_activities_shape" CHECK (
    "lead_activities"."kind" in ('call','whatsapp','email','walk_in','meeting','note')
    and "lead_activities"."revision" >= 0 and length("lead_activities"."summary") <= 1000
    and ("lead_activities"."duration_seconds" is null or ("lead_activities"."kind" = 'call' and "lead_activities"."duration_seconds" between 1 and 86400))
    and case when "lead_activities"."kind" = 'note' then
      "lead_activities"."direction" is null and "lead_activities"."outcome" is null and length(btrim("lead_activities"."summary")) > 0
    else coalesce("lead_activities"."direction" in ('incoming','outgoing') and (
      ("lead_activities"."kind" = 'call' and "lead_activities"."outcome" in ('connected','no_answer','unavailable','busy','invalid_number','callback','interested','not_interested'))
      or ("lead_activities"."kind" <> 'call' and "lead_activities"."outcome" in ('connected','attempted','callback','interested','not_interested'))
    ), false) end)
);
--> statement-breakpoint
CREATE TABLE "lead_work" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enquiry_id" uuid NOT NULL,
	"creator_id" uuid NOT NULL,
	"assignee_id" uuid,
	"operation" uuid NOT NULL,
	"kind" text NOT NULL,
	"task_type" text,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"priority" text,
	"state" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone,
	"revision" integer DEFAULT 0 NOT NULL,
	"schedule_revision" integer DEFAULT 0 NOT NULL,
	"activated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"responsibility_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lead_work_actor_operation" UNIQUE("creator_id","operation"),
	CONSTRAINT "lead_work_shape" CHECK (
    length(btrim("lead_work"."title")) between 1 and 120 and length("lead_work"."description") <= 1000
    and "lead_work"."revision" >= "lead_work"."schedule_revision" and "lead_work"."schedule_revision" >= 0
    and case "lead_work"."kind"
      when 'task' then coalesce("lead_work"."task_type" in ('call','whatsapp','email','meeting','other')
        and "lead_work"."priority" in ('urgent','high','normal','low') and "lead_work"."ends_at" is null
        and "lead_work"."state" in ('pending','in_progress','completed','cancelled'), false)
      when 'viewing' then "lead_work"."task_type" is null and "lead_work"."priority" is null and "lead_work"."ends_at" is not null
        and "lead_work"."ends_at" > "lead_work"."starts_at" and "lead_work"."state" in ('scheduled','confirmed','completed','no_show','cancelled')
      else false end)
);
--> statement-breakpoint
CREATE TABLE "reminder_acknowledgements" (
	"work_id" uuid NOT NULL,
	"recipient_id" uuid NOT NULL,
	"schedule_revision" integer NOT NULL,
	"threshold" text NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reminder_acknowledgements_work_id_recipient_id_schedule_revision_threshold_pk" PRIMARY KEY("work_id","recipient_id","schedule_revision","threshold"),
	CONSTRAINT "reminder_acknowledgements_threshold" CHECK ("reminder_acknowledgements"."schedule_revision" >= 0 and
    "reminder_acknowledgements"."threshold" in ('day','hour','overdue'))
);
--> statement-breakpoint
CREATE TABLE "work_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"work_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"event" text NOT NULL,
	"previous_state" text,
	"state" text NOT NULL,
	"previous_starts_at" timestamp with time zone,
	"previous_ends_at" timestamp with time zone,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone,
	"previous_assignee_id" uuid,
	"assignee_id" uuid,
	"reason" text,
	"outcome" text,
	"feedback" text,
	"next_action" text,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "work_history_work_revision" UNIQUE("work_id","revision"),
	CONSTRAINT "work_history_shape" CHECK (
    "work_history"."revision" >= 0 and "work_history"."event" in ('created','started','confirmed','completed','no_show','cancelled','rescheduled','reassigned')
    and ("work_history"."event" not in ('cancelled','rescheduled','reassigned') or
         coalesce(length(btrim("work_history"."reason")) between 1 and 300, false))
    and ("work_history"."outcome" is null or length(btrim("work_history"."outcome")) between 1 and 300)
    and ("work_history"."feedback" is null or length("work_history"."feedback") <= 1000)
    and ("work_history"."next_action" is null or length("work_history"."next_action") <= 300))
);
--> statement-breakpoint
ALTER TABLE "enquiries" ADD COLUMN "work_archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "enquiries" ADD COLUMN "work_assignment_changed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "activity_corrections" ADD CONSTRAINT "activity_corrections_activity_id_lead_activities_id_fk" FOREIGN KEY ("activity_id") REFERENCES "public"."lead_activities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_corrections" ADD CONSTRAINT "activity_corrections_actor_id_crm_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."crm_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_activities" ADD CONSTRAINT "lead_activities_enquiry_id_enquiries_id_fk" FOREIGN KEY ("enquiry_id") REFERENCES "public"."enquiries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_activities" ADD CONSTRAINT "lead_activities_actor_id_crm_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."crm_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_work" ADD CONSTRAINT "lead_work_enquiry_id_enquiries_id_fk" FOREIGN KEY ("enquiry_id") REFERENCES "public"."enquiries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_work" ADD CONSTRAINT "lead_work_creator_id_crm_users_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."crm_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_work" ADD CONSTRAINT "lead_work_assignee_id_crm_users_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."crm_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminder_acknowledgements" ADD CONSTRAINT "reminder_acknowledgements_work_id_lead_work_id_fk" FOREIGN KEY ("work_id") REFERENCES "public"."lead_work"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminder_acknowledgements" ADD CONSTRAINT "reminder_acknowledgements_recipient_id_crm_users_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."crm_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_history" ADD CONSTRAINT "work_history_work_id_lead_work_id_fk" FOREIGN KEY ("work_id") REFERENCES "public"."lead_work"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_history" ADD CONSTRAINT "work_history_actor_id_crm_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."crm_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_history" ADD CONSTRAINT "work_history_previous_assignee_id_crm_users_id_fk" FOREIGN KEY ("previous_assignee_id") REFERENCES "public"."crm_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_history" ADD CONSTRAINT "work_history_assignee_id_crm_users_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."crm_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lead_activities_timeline" ON "lead_activities" USING btree ("enquiry_id","occurred_at","id");--> statement-breakpoint
CREATE INDEX "lead_work_lead_schedule" ON "lead_work" USING btree ("enquiry_id","starts_at","id");--> statement-breakpoint
CREATE INDEX "lead_work_assignee_schedule" ON "lead_work" USING btree ("assignee_id","starts_at","id");--> statement-breakpoint
CREATE INDEX "lead_work_kind_schedule" ON "lead_work" USING btree ("kind","starts_at","id");--> statement-breakpoint
CREATE INDEX "lead_work_open_schedule" ON "lead_work" USING btree ("assignee_id","starts_at","id") WHERE "lead_work"."state" in ('pending','in_progress','scheduled','confirmed');
