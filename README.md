# Trinity Mall CRM

Bilingual public lead intake and internal sales CRM built with Next.js, PostgreSQL/Neon, Drizzle and Resend. Named staff accounts use Argon2id passwords and revocable database sessions. Owners and managers must enroll and verify TOTP; representatives retain assignment-scoped access.

## Development and verification

Install locked dependencies with `npm ci`. Copy `.env.example` to a private local environment file and configure an isolated development database. Do not reuse production credentials. Apply migrations with `npm run db:migrate`; start with `npm run dev`.

The guarded regression runner supplies synthetic credentials, a disposable PostgreSQL 17 container on `127.0.0.1:15432`, the app on `127.0.0.1:3108`, and fake email on `127.0.0.1:4011`. Run it from a shell without application environment overrides, with local Linux Docker and workspace-local Playwright Chromium installed:

```powershell
node --test tests/lead-test-config.test.mjs tests/mfa-crypto.test.mjs
node scripts/test-leads-integration.mjs --phase3g-only
node scripts/test-leads-integration.mjs --phase2e
foreach ($baseline in 0..8) {
  node scripts/test-leads-integration.mjs --upgrade-only $baseline
  if ($LASTEXITCODE -ne 0) { throw "Upgrade failed: $baseline" }
}
npm run typecheck
npm run lint
```

## Authentication and recovery

An operator bootstraps the first owner into an empty staff table. Password authentication creates only a ten-minute MFA session for owners and managers. They enter a setup key in an authenticator, confirm a code, and store ten single-use recovery codes privately. Recovery invalidates all old sessions and codes and requires a new authenticator before CRM access. Full sessions expire no later than eight hours after password authentication. Staff password resets and revocation are owner-only; the final active owner cannot be deactivated or demoted.

The server requires `CRM_MFA_ENCRYPTION_KEY`, a protected 32-byte random key encoded as 64 lowercase hexadecimal characters. Keep it out of source, browser variables and logs. Neither `ADMIN_PASSWORD_HASH` nor `SESSION_SECRET` enables legacy login. See [operator procedures](docs/crm-operations.md).

## Lead delivery

The public form validates consent and abuse controls, then atomically persists the lead, audit and notification outbox record. Immediate processing is best effort; an authenticated scheduler must recover pending work. Bounded retries, durable leases and provider idempotency prevent unbounded or duplicate delivery. Provider acceptance does not establish inbox delivery. Never blindly retry uncertain delivery or alter notification payloads during dispatch.

## Release

[Deployment and recovery runbook](docs/crm-operations.md). Live hosting, restricted Neon roles, ingress, restoration and scheduler capabilities must be rehearsed before production activation. A branch push may deploy automatically. Preview credentials must be separate, and real accounts, leads or email require explicit authorization. Legal content and public asset rights require owner review.
