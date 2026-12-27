import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { getDb } from "@/db";
import { crmSessions, crmUsers, type CrmRole } from "@/db/schema";

const access = {
  leads: ["owner", "manager", "representative"],
  assign: ["owner", "manager"],
  archive: ["owner", "manager"],
  operations: ["owner", "manager"],
  staff: ["owner"],
  export: ["owner"],
  targets: ["owner"],
  demoCleanup: ["owner"],
} satisfies Record<string, CrmRole[]>;

export type Permission = keyof typeof access;
export type CrmIdentity = { id: string; name: string; role: CrmRole };

export function permits(role: CrmRole, permission: Permission) {
  const roles: readonly CrmRole[] = access[permission];
  return roles.includes(role);
}

// Mutations hold the account and session locks until the statement commits.
export function authorizedActor(tokenHash: string, permission: Permission, lock = false) {
  const roles = sql.join(access[permission].map((role) => sql`${role}`), sql`, `);
  return sql`
    select usr.id, usr.display_name as name, usr.role
    from ${crmUsers} as usr
    join ${crmSessions} as ses on ses.user_id = usr.id
    where ses.token_hash = ${tokenHash} and ses.expires_at > clock_timestamp()
      and ses.scope = 'full'
      and (usr.role = 'representative'
        or (usr.role = 'manager' and not usr.mfa_required and usr.mfa_secret is null)
        or (ses.mfa_verified and usr.mfa_secret is not null))
      and usr.active and usr.role in (${roles})
    ${lock ? sql`for share of usr, ses` : sql.empty()}
  `;
}

export async function currentIdentity(tokenHash: string) {
  try {
    const { rows } = await getDb().execute<CrmIdentity>(authorizedActor(tokenHash, "leads"));
    return rows[0];
  } catch {
    throw new Error("CRM identity lookup unavailable");
  }
}

export function leadIsVisible(assignment: SQL) {
  return sql`(actor.role in ('owner', 'manager')
    or (actor.role = 'representative' and ${assignment} = actor.id))`;
}

export async function canReadLeadDetail(hash: string, id: string) {
  const { rows } = await getDb().execute(sql`
    select 1 from enquiries as lead cross join (${authorizedActor(hash, "leads")}) as actor
    where lead.id = ${id}::uuid and ${leadIsVisible(sql`lead.assigned_user_id`)}
      and (lead.deleted_at is null or actor.role <> 'representative')
  `);
  return rows.length > 0;
}
