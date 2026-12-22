ALTER TABLE "enquiries" ADD COLUMN "assigned_to" text;--> statement-breakpoint
ALTER TABLE "enquiries" ADD COLUMN "next_follow_up_at" timestamp with time zone;