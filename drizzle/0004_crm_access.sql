CREATE TABLE "crm_sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "crm_sessions_token_check" CHECK ("crm_sessions"."token_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "crm_sessions_lifetime_check" CHECK ("crm_sessions"."expires_at" > "crm_sessions"."issued_at" and "crm_sessions"."expires_at" <= "crm_sessions"."issued_at" + interval '8 hours')
);
--> statement-breakpoint
CREATE TABLE "crm_users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"login" text NOT NULL,
	"display_name" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "crm_users_login_unique" UNIQUE("login"),
	CONSTRAINT "crm_users_role_check" CHECK ("crm_users"."role" in ('owner', 'manager', 'representative')),
	CONSTRAINT "crm_users_login_check" CHECK (length("crm_users"."login") between 3 and 254 and "crm_users"."login" ~ '^[a-z0-9._%+@-]+$'),
	CONSTRAINT "crm_users_name_check" CHECK (length(btrim("crm_users"."display_name")) between 1 and 120),
	CONSTRAINT "crm_users_password_check" CHECK ("crm_users"."password_hash" like '$argon2id$%')
);
--> statement-breakpoint
ALTER TABLE "audit_events" ADD COLUMN "actor_user_id" uuid;--> statement-breakpoint
ALTER TABLE "audit_events" ADD COLUMN "target_user_id" uuid;--> statement-breakpoint
ALTER TABLE "enquiries" ADD COLUMN "assigned_user_id" uuid;--> statement-breakpoint
ALTER TABLE "crm_sessions" ADD CONSTRAINT "crm_sessions_user_id_crm_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."crm_users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "crm_sessions_user_idx" ON "crm_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "crm_sessions_expiry_idx" ON "crm_sessions" USING btree ("expires_at");--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_actor_user_id_crm_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."crm_users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_target_user_id_crm_users_id_fk" FOREIGN KEY ("target_user_id") REFERENCES "public"."crm_users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_assigned_user_id_crm_users_id_fk" FOREIGN KEY ("assigned_user_id") REFERENCES "public"."crm_users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "enquiries_active_assignee_idx" ON "enquiries" USING btree ("assigned_user_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "enquiries"."deleted_at" is null;
--> statement-breakpoint
CREATE FUNCTION public.crm_change_staff(session_hash text, target_id uuid, operation text, new_value text)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SET search_path = pg_catalog, public
AS $$
DECLARE
  actor_id uuid;
  target crm_users%ROWTYPE;
  event_name text;
  event_metadata jsonb;
  revoked_count integer;
BEGIN
  -- A fresh statement snapshot after this lock sees every earlier owner change.
  PERFORM pg_advisory_xact_lock(734631, 1);

  SELECT usr.id INTO actor_id
  FROM crm_users AS usr JOIN crm_sessions AS ses ON ses.user_id = usr.id
  WHERE ses.token_hash = session_hash AND ses.expires_at > clock_timestamp()
    AND usr.active AND usr.role = 'owner'
  FOR SHARE OF usr, ses;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;

  SELECT * INTO target FROM crm_users WHERE id = target_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;

  IF target.active AND target.role = 'owner'
    AND (operation = 'deactivate' OR (operation = 'role' AND new_value <> 'owner'))
    AND NOT EXISTS (SELECT 1 FROM crm_users WHERE active AND role = 'owner' AND id <> target_id)
  THEN
    RETURN 'last_owner';
  END IF;

  CASE operation
    WHEN 'role' THEN
      IF new_value IS NULL OR new_value NOT IN ('owner', 'manager', 'representative') THEN
        RETURN 'unavailable';
      END IF;
      IF target.role = new_value THEN RETURN 'ok'; END IF;
      UPDATE crm_users SET role = new_value WHERE id = target_id;
      event_name := 'staff.role_changed';
      event_metadata := jsonb_build_object('from', target.role, 'to', new_value);
    WHEN 'deactivate' THEN
      IF NOT target.active THEN RETURN 'ok'; END IF;
      UPDATE crm_users SET active = false WHERE id = target_id;
      event_name := 'staff.deactivated';
    WHEN 'reactivate' THEN
      IF target.active THEN RETURN 'ok'; END IF;
      UPDATE crm_users SET active = true WHERE id = target_id;
      event_name := 'staff.reactivated';
    WHEN 'password' THEN
      UPDATE crm_users SET password_hash = new_value WHERE id = target_id;
      event_name := 'staff.password_reset';
    WHEN 'revoke' THEN
      event_name := 'staff.sessions_revoked';
    ELSE
      RETURN 'unavailable';
  END CASE;

  DELETE FROM crm_sessions WHERE user_id = target_id;
  GET DIAGNOSTICS revoked_count = ROW_COUNT;
  INSERT INTO audit_events (actor, actor_user_id, target_user_id, action, metadata)
  VALUES ('staff', actor_id, target_id, event_name,
    coalesce(event_metadata, '{}'::jsonb) || jsonb_build_object('sessionsRevoked', revoked_count));
  RETURN 'ok';
END;
$$;
