import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { authorizedActor } from "@/db/crm-auth";
import { assertAdmin } from "@/lib/auth/session";
import { csvCell } from "@/lib/leads/csv";

const privateHeaders = { "Cache-Control": "no-store", "Vary": "Cookie" };

export async function GET() {
  const auth = await assertAdmin();
  if (!auth.ok) return new Response("Unauthorized", { status: 401, headers: privateHeaders });
  try {
    const { rows: [result] } = await getDb().execute<{ records: unknown[][] }>(sql`
      with actor as materialized (${authorizedActor(auth.hash, "export", true)}),
      payload as materialized (
        select coalesce(jsonb_agg(jsonb_build_array(
          lead.id, to_char(lead.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
          lead.name, lead.phone_e164, lead.email, lead.category, lead.business, lead.area_sqm,
          lead.message, lead.locale, lead.status, lead.is_demo,
          to_char(lead.consent_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
          lead.consent_policy_version
        ) order by lead.created_at desc, lead.id desc), '[]'::jsonb) as records, count(*) as total
        from enquiries as lead
        where lead.deleted_at is null and exists (select 1 from actor)
      ), audited as (
        insert into audit_events (actor, actor_user_id, action, metadata)
        select 'staff', actor.id, 'enquiry.exported',
          jsonb_build_object('scope', 'all_active', 'rows', payload.total)
        from actor cross join payload returning id
      )
      select records from payload cross join audited
    `);
    if (!result) return new Response("Forbidden", { status: 403, headers: privateHeaders });

    const header = [
      "id", "created_at", "name", "phone", "email", "category", "business", "area_sqm",
      "message", "locale", "status", "is_demo", "consent_at", "consent_version",
    ];
    const lines = [header.join(","), ...result.records.map((record) => record.map(csvCell).join(","))];
    const filename = `trinity-leads-${new Date().toISOString().slice(0, 10)}.csv`;
    return new Response(`\uFEFF${lines.join("\r\n")}`, {
      headers: {
        ...privateHeaders,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch {
    console.error("crm_export_failed");
    return new Response("Export unavailable", { status: 503, headers: privateHeaders });
  }
}
