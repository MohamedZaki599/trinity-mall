import "server-only";
import { sql, type SQL } from "drizzle-orm";

export function effectiveStage(explicit: SQL, legacy: SQL) {
  return sql`coalesce(${explicit}, case when ${legacy} in ('new','contacted','negotiation')
    then ${legacy} else 'review' end)`;
}

// Callers use the same keys for the original submission and its replay comparison.
export const publicFields = sql`jsonb_build_object(
  'name', lead.name, 'phone_e164', lead.phone_e164, 'email', lead.email,
  'area_sqm', lead.area_sqm, 'message', lead.message)`;
