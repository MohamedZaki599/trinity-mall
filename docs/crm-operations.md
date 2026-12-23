# CRM V1.1 operator procedures

Production actions require separate release authorization. Never paste credentials into chat, command arguments, source control or logs. Use a secret manager or protected process environment and private stdin. Disable shell tracing and command transcripts for secret entry.

## Environment inventory

| Variable | Scope and format |
| --- | --- |
| DATABASE_URL | Runtime: TLS Neon pooled PostgreSQL URL for a non-owner role with only required application privileges. |
| DATABASE_URL_UNPOOLED | Migration process only: direct TLS URL for the schema owner. Do not inject into runtime. |
| CRM_MFA_ENCRYPTION_KEY | Runtime: 32 cryptographically random bytes, 64 lowercase hex characters. No NEXT_PUBLIC prefix. Separate key per environment. Escrow with database backups. |
| IP_HASH_SECRET | Runtime: at least 16 random characters; recommend 32 random bytes encoded as hex. Used for visitor IP HMAC and account rate-limit keys. |
| RESEND_API_KEY | Runtime notification provider: scoped sending key, at least 10 non-whitespace characters. Secret manager only. |
| LEAD_NOTIFICATION_TO | Runtime: approved single email recipient. Use an approved sink in rehearsal. |
| LEAD_NOTIFICATION_FROM | Runtime: verified sender identity without CR/LF. |
| LEAD_NOTIFICATION_CRON_SECRET | Runtime and scheduler: independent random bearer token, 32–256 letters/digits/underscore/hyphen. |
| CRON_SECRET | Retention scheduler only: at least 16 random characters. Confirm policy before enabling retention. |
| NEXT_PUBLIC_SITE_URL | Build/runtime: canonical HTTPS origin, no trailing slash. Preview uses its isolated origin. |
| NODE_ENV | Production builds use production, enabling Secure cookies. |
| SEED_DEMO_DATA | false; do not run demo seeding against production. |
| CRM_BOOTSTRAP_DATABASE_URL | One-time operator process: explicit direct TLS target for bootstrap, never runtime. |
| CRM_RECOVERY_DATABASE_URL | Emergency operator process: explicit direct TLS target, never runtime. |

There is no runtime session signing secret: opaque random session tokens are hashed in PostgreSQL. Retire ADMIN_EMAIL, ADMIN_PASSWORD_HASH, ADMIN_PASSWORD and SESSION_SECRET from deployment configuration. Never enable TRINITY_LEAD_INTEGRATION_TEST, RESEND_TEST_BASE_URL, LEAD_TEST_DB_PORT, PLAYWRIGHT_TEST_BASE_URL or LEAD_NOTIFICATION_TEST_WITHOUT_PROVIDER on hosted environments. The local test harness owns those settings.

The app trusts the first x-forwarded-for value, then x-real-ip. There is no trusted-proxy environment switch. Hosting must strip visitor-supplied forwarding headers and overwrite them at the ingress; verify this on the exact preview deployment. All replicas must share the same PostgreSQL rate-limit table. Password checks allow five attempts per account and IP per 15-minute fixed window; MFA allows five per account and twenty per IP. A fixed-window boundary can permit two adjacent bursts; an ingress abuse limit is also required. Failures must fail closed when the database is unavailable.

## Enrollment and recovery

1. Bootstrap only an empty staff table with `node scripts/bootstrap-crm-owner.mjs '<approved-login>' '<display-name>'`. Supply CRM_BOOTSTRAP_DATABASE_URL privately and the password via private stdin; passwords must meet the shared 15-character policy. Repeat bootstrap refuses. Never supply passwords as arguments.
2. Sign in over HTTPS. Add the displayed setup key manually to a TOTP authenticator (SHA-1, 6 digits, 30 seconds). Confirm a code. Store the ten recovery codes in an approved password manager; they are displayed once. The key is never placed in a URL or browser persistence.
3. Owner creates staff and assists password replacement only after independent identity verification. All affected sessions, including pending MFA sessions, are revoked. A password reset retains MFA, and does not bypass a lost factor.
4. Lost device with a recovery code: password sign-in, select recovery, submit one code. The system consumes it atomically, invalidates all remaining old codes and sessions, then requires confirmation of a new authenticator. Save the new codes. A lost confirmation response can require operator recovery; do not retry a consumed code expecting access.
5. No recovery codes / last-owner lockout: two designated operators independently verify identity and incident authorization. Close CRM ingress, preserve a backup, select the exact approved database and account, and run `node scripts/recover-crm-owner.mjs '<approved-login>' '<INCIDENT-REFERENCE>' --approved-emergency-recovery`, with CRM_RECOVERY_DATABASE_URL in the private operator environment and a new password on private stdin. This works only for an existing active owner. It does not create or reactivate accounts or change roles. It resets the factor, deletes all sessions/codes and audits the non-sensitive incident reference. Next login still requires MFA enrollment. Verify the audit, enroll the owner, test revocation and clear operator environment variables. Reopen CRM only after verification.
6. For a manager without codes, use a separately authorized database operator incident following the same revocation and re-enrollment requirements; the shipped emergency CLI deliberately accepts owners only. Prefer owner-assisted password replacement plus the manager's existing recovery codes. No public bypass endpoint exists.

Emergency owner recovery is rehearsed against synthetic local accounts by the guarded security suite. Hosted rehearsal and real operator identity checks remain release prerequisites.

## MFA key custody and rotation

Back up the MFA encryption key separately from the database; encrypted secrets are unusable without it. Envelopes use AES-256-GCM with a random 96-bit nonce and account-bound authenticated data. Do not simply replace the key while existing envelopes remain. For planned rotation: close CRM access and pause authentication writers; back up DB and old key; use an audited, reviewed offline transaction to decrypt and re-encrypt every crm_users.mfa_secret with the new key and matching account ID; delete all crm_sessions (including pending enrollment secrets); atomically switch protected runtime configuration and restart all instances; verify enrollment/verification on staging first. Retain the old key only for approved backup restoration. Never print decrypted material. This re-encryption tool is not shipped; an independently reviewed operator script and isolated rehearsal are required before rotation. If the key is lost or compromised, treat it as an incident, revoke all sessions and require independently verified factor re-enrollment; replacing the key alone is not recovery.

## Hosted rehearsal (not production)

1. Obtain approval for a disposable Neon project/database and a private preview deployment. Verify project/branch IDs and network endpoints privately. Prefer an empty independent project; a branch of production copies production data unless expressly configured otherwise. Do not copy real staff/customer data.
2. Install the exact locked candidate (`npm ci`). Use separate migration and runtime roles. The runtime role needs CONNECT, public schema USAGE, application SELECT/INSERT/UPDATE/DELETE, required sequence USAGE/SELECT, and EXECUTE on crm_change_staff and crm_complete_mfa. Functions are SECURITY INVOKER. Deny CREATE/ALTER/DROP, role management and migration-schema access; revoke public schema CREATE and unnecessary PUBLIC function grants. Prove these denials on staging. Keep the migration/bootstrap/recovery credentials out of deployment.
3. Apply `node node_modules/drizzle-kit/bin.cjs migrate --config=drizzle.config.ts` using private DATABASE_URL_UNPOOLED; compare all eleven ordered migration hashes to drizzle/meta/_journal.json and SQL. Rehearse from the actual intended starting journal. Validate preserved leads, audit, assignments, tasks and outbox state, and rerun migrations to prove idempotency.
4. Take `pg_dump --format=custom --file='<private-backup-path>' --dbname='<approved-service-name>'` using a private pg_service/pgpass configuration. Restore to a second disposable database with `pg_restore --exit-on-error --dbname='<approved-restore-service>' '<private-backup-path>'`. Compare journal hashes, constraints, row counts, staff, session revocation and outbox states. Record storage encryption, access, retention, Neon recovery window and restoration duration. Never restore over the live database as a rehearsal.
5. Bootstrap a synthetic owner; test enrollment, protected cookies, direct pages/actions/APIs, concurrent OTP/recovery consumption, owner password reset, emergency owner recovery and last-owner guard through the production Neon HTTP adapter. Verify manager/representative assignment scope, 8-hour maximum and immediate revocation across instances.
6. Use an approved preview-only mail sink and scoped provider configuration; never use production recipients. Verify synthetic public intake persists exactly one lead/audit/outbox event on repeated submissions. Rehearse authenticated processing, lease recovery, bounded retries and uncertain provider results. The loopback harness cannot be pointed at hosted Neon: use an independently approved staging test script/manual acceptance with fixed staging identifiers.
7. Verify forwarding-header sanitation, HTTPS, secret/environment scopes, no-cache headers, dynamic route behavior, runtime duration, logs without sensitive data and public-site compatibility. Rehearse rollback and scheduler disablement. Delete only the authorized disposable staging resources after evidence is preserved.

## Notification scheduling proposal (disabled)

Current vercel.json contains only daily retention at 03:00 UTC. It is configuration intent, not proof of live ownership or plan. Do not deploy it without checking whether it activates retention. The notification processor requires its own bearer token, accepts GET and returns 405 for HEAD. It processes at most four items per invocation, starts work within a 20-second budget, and declares a 30-second route duration.

Proposed job: every minute, HTTPS GET /api/cron/lead-notifications, Authorization: Bearer from the protected LEAD_NOTIFICATION_CRON_SECRET, no query-string secret, no redirects to a different host, 30-second timeout, one active scheduled invocation, bounded transport retries, alert after two failures or pending age above five minutes. Keep disabled until hosted verification. Never turn failed/uncertain records back into pending without reconciling provider idempotency and the unchanged original payload.

Choose a scheduler only after verifying its support for protected custom headers, frequency, observability and invocation budget on the actual account. The legacy Vercel cron mechanism injects CRON_SECRET, which does not satisfy this route's dedicated token unless an explicitly reviewed adapter is added. Do not reuse retention credentials or silently add a schedule. An existing approved scheduler supporting secret headers is the smallest no-code option. Vercel's current Schedules and plan-specific frequency rules also require account verification; changing to that mechanism is a separate reviewed deployment change. Provider acceptance is distinct from inbox delivery.

## Cutover

1. Approve the exact scanned commit, hosted rehearsal, known advisory disposition, public asset/content rights and auto-deployment behavior. Confirm who can stop the release.
2. Preserve the live public site. Close CRM access and pause incompatible writers/schedules during migration. Take the approved backup and prove restoration capability and recovery-point objectives.
3. Compare destination journal/hashes. Apply additive migrations through 0010 with the migration operator before starting new application writers. Do not modify historical SQL. Existing password-only privileged sessions remain unusable under the new code.
4. Deploy the rehearsed compatible candidate and protected configuration. Remove legacy authentication settings. Keep CRM ingress closed to the public until the owner completes MFA; operator access must use the approved protected ingress.
5. Bootstrap only if the staff table is empty, otherwise use the existing named owner. Enroll the owner; unenrolled managers sign in with a password. Preserve enrolled manager MFA and recovery; create representatives only under separate real-account authorization. Verify assignment scope and recovery custody.
6. Authorize synthetic production smoke writes and delivery separately. Check public pages, approved intake, authorization, password/MFA failure paths, cookie/cache controls, revocation and export auditing.
7. Activate the approved notification scheduler only after confirming recipients, sender, independent secret and outbox health. Confirm retention policy separately. Monitor error rates, MFA failures, pending age, leases and uncertain delivery; retain an operator on watch for the agreed window.

## Rollback

Triggers: broken public intake, authorization failure, secret/config mismatch, unacceptable errors/latency, incorrect data changes, or unsafe notification behavior. Close CRM, stop affected writers and pause scheduler. Retain additive schema and queue state; route public traffic to the rehearsed compatible deployment. Never re-enable a password-only CRM as rollback. Keep the previous public deployment's admin paths blocked. Reconcile in-flight provider requests before retries and verify lead/outbox consistency. Restore the database only under incident authorization, to a separate target first, reconciling intervening legitimate writes and notification acceptance. Record timeline, cause and follow-up. Reopen CRM only on an MFA-enforcing verified version.

## V1.1 authentication policy

Owners always require password plus confirmed TOTP. Managers without prior MFA enrollment require a password only. Enrolled managers and managers recovering a factor still require MFA; migration 0010 preserves this requirement without changing factors or recovery hashes. Representatives use passwords. Role changes and deactivation revoke sessions. All sessions last at most eight hours. Account administration and exports remain owner-only.

Migration 0010 revokes and audits existing unverified manager sessions so previously denied sessions cannot acquire access through a policy change. Unenrolled managers with old pending challenges can sign in with a password after those challenges are revoked. The sticky mfa_required flag prevents recovery, factor removal or role changes from silently downgrading an enrolled manager. No automatic unenrollment endpoint is provided. A requested downgrade needs independent identity verification, supervisor authorization, reviewed maintenance tooling, session revocation and an audit; do not change the flag manually during normal operations.

Passwords retain the shared minimum of 15 Unicode characters and maximum of 1024 UTF-8 bytes, with Argon2id hashing. Use unique randomly generated work passwords and a password manager. Password-only managers have greater phishing and credential-theft exposure; they still cannot administer accounts, export owner reports or acquire owner privileges without owner MFA. Financial authorization is a separate future phase.

Public tracking is off until explicit consent. Public and admin pages have separate root layouts, so navigation between them replaces the document and unloads third-party scripts. Declining tracking never prevents enquiry submission. Withdraw consent through Tracking preferences; this reloads the document. Hosted Meta verification and final privacy approval remain release gates.
