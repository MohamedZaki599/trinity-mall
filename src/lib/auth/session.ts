import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { currentIdentity } from "@/db/crm-auth";
import { ADMIN_SESSION_MAX_AGE, SESSION_COOKIE } from "@/lib/auth/types";
import { encryptMfa, newMfaSecret } from "@/lib/auth/mfa-crypto.mjs";

function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function sessionTokenHash() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token && /^[\w-]{43}$/.test(token) ? tokenHash(token) : null;
}

export async function issueSession(userId: string, expectedPasswordHash: string, requiresMfa: boolean) {
  const token = randomBytes(32).toString("base64url");
  const previous = await sessionTokenHash();
  const pendingSecret = requiresMfa ? encryptMfa(newMfaSecret(), userId) : null;
  const { rows } = await getDb().execute<{ created: boolean }>(sql`
    with account as materialized (
      select id, role, mfa_secret,
        (role = 'owner' or (role = 'manager' and (mfa_required or mfa_secret is not null))) as requires_mfa
      from crm_users where id = ${userId} and active
        and password_hash = ${expectedPasswordHash} for share
    ), created as (
      insert into crm_sessions (token_hash, user_id, issued_at, expires_at, scope, pending_secret)
      select ${tokenHash(token)}, id, statement_timestamp(), statement_timestamp() +
        case when requires_mfa then interval '10 minutes' else interval '8 hours' end,
        case when requires_mfa then 'mfa' else 'full' end,
        case when requires_mfa and mfa_secret is null then ${pendingSecret} else null end
      from account where requires_mfa = ${requiresMfa} returning 1
    ), rotated as (
      delete from crm_sessions where token_hash = ${previous} and exists (select 1 from created)
    )
    select exists(select 1 from created) as created
  `).catch(() => { throw new Error("CRM session creation unavailable"); });
  if (!rows[0]?.created) return false;
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: requiresMfa ? 600 : ADMIN_SESSION_MAX_AGE,
  });
  return true;
}

export async function endSession() {
  const hash = await sessionTokenHash();
  if (hash) {
    await getDb().execute(sql`
      with revoked as (
        delete from crm_sessions where token_hash = ${hash} returning user_id
      )
      insert into audit_events (actor, actor_user_id, target_user_id, action)
      select 'staff', user_id, user_id, 'session.logout' from revoked
    `).catch(() => { throw new Error("CRM session revocation unavailable"); });
  }
  (await cookies()).delete(SESSION_COOKIE);
}

export async function assertAdmin() {
  const hash = await sessionTokenHash();
  if (!hash) return { ok: false as const };
  const user = await currentIdentity(hash);
  return user ? { ok: true as const, user, hash } : { ok: false as const };
}

export async function requireAdmin(nextPath = "/admin/leads") {
  const auth = await assertAdmin();
  if (!auth.ok) {
    const params = new URLSearchParams({ next: safeAdminPath(nextPath) });
    if ((await cookies()).has(SESSION_COOKIE)) params.set("reason", "session");
    redirect(`/admin/login?${params}`);
  }
  return auth;
}

export function safeAdminPath(value?: string | null) {
  return value === "/admin/staff" || value === "/admin/dashboard" || value === "/admin/reports" ||
    value === "/admin/targets" ? value : "/admin/leads";
}
