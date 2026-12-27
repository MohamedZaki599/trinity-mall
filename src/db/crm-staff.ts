import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { authorizedActor } from "@/db/crm-auth";
import type { CrmRole } from "@/db/schema";

export type StaffAccount = {
  id: string;
  login: string;
  name: string;
  role: CrmRole;
  active: boolean;
};

export async function listStaff(hash: string) {
  try {
    const { rows } = await getDb().execute<StaffAccount>(sql`
      select usr.id, usr.login, usr.display_name as name, usr.role, usr.active
      from crm_users as usr cross join (${authorizedActor(hash, "staff")}) as actor
      order by usr.display_name, usr.id
    `);
    return rows;
  } catch {
    throw new Error("CRM staff list unavailable");
  }
}

export async function createStaff(hash: string, login: string, name: string, role: CrmRole, passwordHash: string) {
  const { rows } = await getDb().execute<{ id: string }>(sql`
    with actor as materialized (${authorizedActor(hash, "staff", true)}),
    created as (
      insert into crm_users (login, display_name, role, password_hash)
      select ${login}, ${name}, ${role}, ${passwordHash} from actor
      on conflict (login) do nothing returning id, role
    )
    insert into audit_events (actor, actor_user_id, target_user_id, action, metadata)
    select 'staff', actor.id, created.id, 'staff.created', jsonb_build_object('role', created.role)
    from created cross join actor returning id
  `);
  return rows.length > 0;
}

export async function changeStaff(hash: string, id: string, operation: string, value: string | null) {
  const { rows } = await getDb().execute<{ result: "ok" | "last_owner" | "unavailable" }>(sql`
    select crm_change_staff(${hash}, ${id}::uuid, ${operation}, ${value}) as result
  `);
  return rows[0]?.result ?? "unavailable";
}
