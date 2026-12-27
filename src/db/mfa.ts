import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";

export async function mfaChallenge(hash: string) {
  const { rows } = await getDb().execute<{
    id: string; secret: string; enrolled: boolean;
  }>(sql`
    select usr.id, coalesce(usr.mfa_secret, ses.pending_secret) as secret,
      usr.mfa_secret is not null as enrolled
    from crm_users usr join crm_sessions ses on ses.user_id = usr.id
    where ses.token_hash = ${hash} and ses.scope = 'mfa' and usr.active
      and usr.role in ('owner', 'manager') and ses.expires_at > clock_timestamp()
  `).catch(() => { throw new Error("MFA challenge unavailable"); });
  return rows[0];
}

export async function completeMfa(hash: string, secret: string, step: number | null,
  replacement: string, codes: string[], recovery: string | null, pending: string | null) {
  const { rows } = await getDb().execute<{ ok: boolean }>(sql`
    select crm_complete_mfa(${hash}, ${secret}, ${step}, ${replacement},
      ${JSON.stringify(codes)}::jsonb, ${recovery}, ${pending}) as ok
  `).catch(() => { throw new Error("MFA verification unavailable"); });
  return rows[0]?.ok === true;
}
