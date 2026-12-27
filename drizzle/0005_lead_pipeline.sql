ALTER TABLE "enquiries" ALTER COLUMN "consent_at" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "enquiries" ALTER COLUMN "consent_policy_version" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "enquiries" ADD COLUMN "sales_stage" text;--> statement-breakpoint
ALTER TABLE "enquiries" ADD COLUMN "unit_type" text;--> statement-breakpoint
ALTER TABLE "enquiries" ADD COLUMN "budget_egp" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "enquiries" ADD COLUMN "purchase_timeframe" text;--> statement-breakpoint
ALTER TABLE "enquiries" ADD COLUMN "manual_operation_id" uuid;--> statement-breakpoint
ALTER TABLE "enquiries" ADD COLUMN "manual_created_by" uuid;--> statement-breakpoint
ALTER TABLE "enquiries" ADD COLUMN "crm_version" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "enquiries" ADD COLUMN "crm_updated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "enquiries" ADD COLUMN "public_original" jsonb;--> statement-breakpoint
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_manual_created_by_crm_users_id_fk" FOREIGN KEY ("manual_created_by") REFERENCES "public"."crm_users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "enquiries_archive_order_idx" ON "enquiries" USING btree ("created_at" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "enquiries"."deleted_at" is not null;--> statement-breakpoint
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_manual_operation_unique" UNIQUE("manual_created_by","manual_operation_id");--> statement-breakpoint
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_sales_stage_check" CHECK ("enquiries"."sales_stage" in ('new','contacted','qualified','viewing_scheduled','viewing_completed','negotiation','nurturing','lost'));--> statement-breakpoint
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_unit_type_check" CHECK ("enquiries"."unit_type" in ('commercial','administrative'));--> statement-breakpoint
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_budget_check" CHECK ("enquiries"."budget_egp" > 0 and "enquiries"."budget_egp" <= 999999999999.99);--> statement-breakpoint
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_timeframe_check" CHECK ("enquiries"."purchase_timeframe" in ('within_3_months','within_6_months','later','undecided'));--> statement-breakpoint
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_crm_version_check" CHECK ("enquiries"."crm_version" >= 0);--> statement-breakpoint
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_provenance_check" CHECK ((
      ("enquiries"."manual_created_by" is null and "enquiries"."manual_operation_id" is null
        and "enquiries"."consent_at" is not null and "enquiries"."consent_policy_version" is not null)
      or ("enquiries"."manual_created_by" is not null and "enquiries"."manual_operation_id" is not null
        and "enquiries"."consent_at" is null and "enquiries"."consent_policy_version" is null
        and "enquiries"."submission_operation_id" is null and "enquiries"."unit_type" is not null
        and "enquiries"."source" in ('website','telephone','whatsapp','direct_visit','advertising','referral','other'))
    ));