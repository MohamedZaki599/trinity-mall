CREATE TABLE "crm_recovery_codes" (
	"user_id" uuid NOT NULL,
	"code_hash" text NOT NULL,
	CONSTRAINT "crm_recovery_codes_user_id_code_hash_pk" PRIMARY KEY("user_id","code_hash")
);
--> statement-breakpoint
ALTER TABLE "crm_sessions" ADD COLUMN "scope" text DEFAULT 'full' NOT NULL;--> statement-breakpoint
ALTER TABLE "crm_sessions" ADD COLUMN "mfa_verified" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "crm_sessions" ADD COLUMN "pending_secret" text;--> statement-breakpoint
ALTER TABLE "crm_users" ADD COLUMN "mfa_secret" text;--> statement-breakpoint
ALTER TABLE "crm_users" ADD COLUMN "mfa_last_step" integer DEFAULT -1 NOT NULL;--> statement-breakpoint
ALTER TABLE "crm_recovery_codes" ADD CONSTRAINT "crm_recovery_codes_user_id_crm_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."crm_users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_sessions" ADD CONSTRAINT "crm_sessions_scope_check" CHECK ("crm_sessions"."scope" in ('full', 'mfa'));--> statement-breakpoint
ALTER TABLE "crm_sessions" ADD CONSTRAINT "crm_sessions_preauth_lifetime" CHECK ("crm_sessions"."scope" <> 'mfa' or "crm_sessions"."expires_at" <= "crm_sessions"."issued_at" + interval '10 minutes');
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.crm_change_staff(session_hash text, target_id uuid, operation text, new_value text)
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
    AND usr.active AND usr.role = 'owner' AND ses.scope = 'full'
    AND ses.mfa_verified AND usr.mfa_secret IS NOT NULL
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

--> statement-breakpoint
CREATE FUNCTION public.crm_complete_mfa(old_hash text, expected_secret text, otp_step integer,
  new_hash text, code_hashes jsonb, recovery_hash text, new_pending text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, public AS $$
DECLARE
  account crm_users%ROWTYPE;
  challenge crm_sessions%ROWTYPE;
  account_id uuid;
  enrolling boolean;
BEGIN
  SELECT user_id INTO account_id FROM crm_sessions WHERE token_hash = old_hash;
  IF NOT FOUND THEN RETURN false; END IF;
  -- Lock the user before the session, consistently with administrative revocation.
  SELECT * INTO account FROM crm_users WHERE id = account_id FOR UPDATE;
  SELECT * INTO challenge FROM crm_sessions WHERE token_hash = old_hash FOR UPDATE;
  IF NOT FOUND OR NOT account.active OR account.role NOT IN ('owner','manager')
    OR challenge.scope <> 'mfa' OR challenge.expires_at <= clock_timestamp()
    OR coalesce(account.mfa_secret, challenge.pending_secret) IS DISTINCT FROM expected_secret
  THEN RETURN false; END IF;
  enrolling := account.mfa_secret IS NULL;
  IF recovery_hash IS NOT NULL THEN
    IF enrolling OR new_pending IS NULL THEN RETURN false; END IF;
    DELETE FROM crm_recovery_codes WHERE user_id = account.id AND code_hash = recovery_hash;
    IF NOT FOUND THEN RETURN false; END IF;
    UPDATE crm_users SET mfa_secret = NULL, mfa_last_step = -1 WHERE id = account.id;
    DELETE FROM crm_sessions WHERE user_id = account.id;
    DELETE FROM crm_recovery_codes WHERE user_id = account.id;
    INSERT INTO crm_sessions(token_hash,user_id,issued_at,expires_at,scope,pending_secret)
      VALUES(new_hash,account.id,statement_timestamp(),statement_timestamp()+interval '10 minutes','mfa',new_pending);
    INSERT INTO audit_events(actor,actor_user_id,target_user_id,action)
      VALUES('staff',account.id,account.id,'mfa.recovered');
    RETURN true;
  END IF;
  IF otp_step IS NULL OR otp_step <= account.mfa_last_step
    OR abs(otp_step - floor(extract(epoch from clock_timestamp()) / 30)) > 1
  THEN RETURN false; END IF;
  IF enrolling THEN
    IF challenge.pending_secret IS NULL OR jsonb_typeof(code_hashes) <> 'array'
      OR jsonb_array_length(code_hashes) <> 10 THEN RETURN false; END IF;
    UPDATE crm_users SET mfa_secret = challenge.pending_secret, mfa_last_step = otp_step WHERE id = account.id;
    DELETE FROM crm_recovery_codes WHERE user_id = account.id;
    INSERT INTO crm_recovery_codes(user_id,code_hash)
      SELECT account.id,value FROM jsonb_array_elements_text(code_hashes);
    DELETE FROM crm_sessions WHERE user_id = account.id;
  ELSE
    UPDATE crm_users SET mfa_last_step = otp_step WHERE id = account.id;
    DELETE FROM crm_sessions WHERE token_hash = old_hash;
  END IF;
  INSERT INTO crm_sessions(token_hash,user_id,issued_at,expires_at,scope,mfa_verified)
    VALUES(new_hash,account.id,challenge.issued_at,challenge.issued_at+interval '8 hours','full',true);
  INSERT INTO audit_events(actor,actor_user_id,target_user_id,action)
    VALUES('staff',account.id,account.id,case when enrolling then 'mfa.enrolled' else 'mfa.verified' end);
  RETURN true;
END;
$$;
