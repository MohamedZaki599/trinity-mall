-- Retain enrolled factors and recovery requirements across role changes and recovery.
ALTER TABLE crm_users ADD COLUMN mfa_required boolean NOT NULL DEFAULT false;
--> statement-breakpoint
UPDATE crm_users SET mfa_required = true
WHERE mfa_secret IS NOT NULL
   OR EXISTS (SELECT 1 FROM audit_events a WHERE a.target_user_id = crm_users.id
              AND a.action IN ('mfa.enrolled', 'mfa.recovered'));
--> statement-breakpoint
CREATE FUNCTION public.crm_preserve_mfa_requirement() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  NEW.mfa_required := NEW.mfa_required OR NEW.mfa_secret IS NOT NULL;
  IF TG_OP = 'UPDATE' THEN
    NEW.mfa_required := NEW.mfa_required OR OLD.mfa_required OR OLD.mfa_secret IS NOT NULL;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER crm_preserve_mfa_requirement BEFORE INSERT OR UPDATE ON crm_users
FOR EACH ROW EXECUTE FUNCTION public.crm_preserve_mfa_requirement();
--> statement-breakpoint
-- Prevent historical password-only manager sessions from becoming newly authorized.
WITH revoked AS (
  DELETE FROM crm_sessions s USING crm_users u
  WHERE s.user_id = u.id AND u.role = 'manager' AND NOT s.mfa_verified
  RETURNING s.user_id
)
INSERT INTO audit_events(actor, target_user_id, action, metadata)
SELECT 'system', user_id, 'session.policy_revoked', jsonb_build_object('sessionsRevoked', count(*))
FROM revoked GROUP BY user_id;
