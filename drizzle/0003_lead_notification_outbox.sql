CREATE TABLE "lead_notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enquiry_id" uuid NOT NULL,
	"type" text NOT NULL,
	"payload_version" integer DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"lease_owner" uuid,
	"lease_until" timestamp with time zone,
	"dispatch_started" boolean DEFAULT false NOT NULL,
	"first_attempt_at" timestamp with time zone,
	"may_have_accepted" boolean DEFAULT false NOT NULL,
	"provider_key" text NOT NULL,
	"request_digest" text,
	"provider_message_id" text,
	"error_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"accepted_at" timestamp with time zone,
	CONSTRAINT "lead_notifications_provider_key_unique" UNIQUE("provider_key"),
	CONSTRAINT "lead_notifications_enquiry_type_unique" UNIQUE("enquiry_id","type"),
	CONSTRAINT "lead_notifications_status_check" CHECK ("lead_notifications"."status" in ('pending', 'processing', 'retrying', 'sent', 'failed', 'uncertain')),
	CONSTRAINT "lead_notifications_attempt_check" CHECK ("lead_notifications"."attempt_count" >= 0),
	CONSTRAINT "lead_notifications_lease_check" CHECK (
      ("lead_notifications"."status" = 'processing' and "lead_notifications"."lease_owner" is not null and "lead_notifications"."lease_until" is not null)
      or ("lead_notifications"."status" <> 'processing' and "lead_notifications"."lease_owner" is null and "lead_notifications"."lease_until" is null
          and not "lead_notifications"."dispatch_started")
    )
);
--> statement-breakpoint
ALTER TABLE "lead_notifications" ADD CONSTRAINT "lead_notifications_enquiry_id_enquiries_id_fk" FOREIGN KEY ("enquiry_id") REFERENCES "public"."enquiries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lead_notifications_due_idx" ON "lead_notifications" USING btree ("next_attempt_at","id") WHERE "lead_notifications"."status" in ('pending', 'retrying');--> statement-breakpoint
CREATE INDEX "lead_notifications_expired_lease_idx" ON "lead_notifications" USING btree ("lease_until","id") WHERE "lead_notifications"."status" = 'processing';