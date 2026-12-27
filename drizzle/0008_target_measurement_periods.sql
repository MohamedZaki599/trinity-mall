ALTER TABLE "crm_targets" DROP CONSTRAINT "crm_targets_metric_check";--> statement-breakpoint
ALTER TABLE "crm_targets" DROP CONSTRAINT "crm_targets_goal_check";--> statement-breakpoint
ALTER TABLE "crm_targets" ADD COLUMN "cadence" text DEFAULT 'monthly' NOT NULL;--> statement-breakpoint
ALTER TABLE "crm_targets" ADD COLUMN "direction" text DEFAULT 'minimum' NOT NULL;--> statement-breakpoint
ALTER TABLE "crm_targets" ADD CONSTRAINT "crm_targets_cadence_check" CHECK ("crm_targets"."cadence" in ('daily','weekly','monthly'));--> statement-breakpoint
ALTER TABLE "crm_targets" ADD CONSTRAINT "crm_targets_direction_check" CHECK ("crm_targets"."direction" in ('minimum','maximum'));--> statement-breakpoint
ALTER TABLE "crm_targets" ADD CONSTRAINT "crm_targets_metric_check" CHECK ("crm_targets"."metric" in ('calls','contacts','tasks_completed','viewings_completed',
    'first_attempt_minutes','first_contact_minutes','on_time_tasks','viewing_attendance','no_future_followup'));--> statement-breakpoint
ALTER TABLE "crm_targets" ADD CONSTRAINT "crm_targets_goal_check" CHECK ("crm_targets"."goal" between 0 and case when "crm_targets"."metric" in ('on_time_tasks','viewing_attendance')
    then 100 else 1000000 end);