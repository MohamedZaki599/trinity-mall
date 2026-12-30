import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { authorizedActor, leadIsVisible } from "@/db/crm-auth";
import { auditEvents, enquiries, leadNotifications } from "@/db/schema";
import { effectiveStage, publicFields } from "@/db/pipeline-sql";
import type { EnquiryValues } from "@/lib/validation/enquiry";
import type { LeadAttribution } from "@/lib/leads/attribution";

type LeadSubmission = EnquiryValues & {
  submissionOperationId: string;
  consentPolicyVersion: string;
  attribution: LeadAttribution;
};

type LeadAttempt = LeadSubmission & Pick<typeof enquiries.$inferInsert, "consentAt" | "ipHash" | "userAgent">;

// A single PostgreSQL statement commits or rolls back all of its writes on
// both Neon HTTP and node-postgres. RETURNING passes data between the writes.
export async function createLead(values: LeadAttempt): Promise<string | null> {
  const db = getDb();
  const insert = db.insert(enquiries).values({ ...values, source: "website" })
    .onConflictDoNothing({ target: enquiries.submissionOperationId })
    .returning({ id: enquiries.id });
  const { rows: [created] } = await db.execute<{ id: string }>(sql`
    with created as (${insert.getSQL()}), audited as (
      insert into ${auditEvents} (enquiry_id, actor, action, to_status, metadata)
      select id, 'visitor', 'enquiry.created', 'new',
             jsonb_build_object('source', 'website', 'locale', ${values.locale}::text)
      from created
      returning enquiry_id
    ), event as (
      select gen_random_uuid() as id, enquiry_id from audited
    )
    insert into ${leadNotifications} (id, enquiry_id, type, provider_key)
    select id, enquiry_id, 'lead.created', 'lead.created/' || id::text from event
    returning enquiry_id as id
  `);
  return created?.id ?? null;
}

export async function compareLeadSubmission(values: LeadSubmission): Promise<"replay" | "conflict" | "missing"> {
  // A separate statement sees the winning commit even if the INSERT had to
  // wait for it and its original statement snapshot was older.
  const { rows: [existing] } = await getDb().execute<{ matches: boolean }>(sql`
    select (
      coalesce(public_original, ${publicFields}) = jsonb_build_object(
        'name', ${values.name}::text, 'phone_e164', ${values.phoneE164}::text,
        'email', ${values.email}::text, 'area_sqm', ${values.areaSqm}::integer, 'message', ${values.message}::text)
      and category is not distinct from ${values.category}::text
      and business is not distinct from ${values.business}::text
      and consent_policy_version is not distinct from ${values.consentPolicyVersion}::text
      and (attribution is null or attribution is not distinct from ${JSON.stringify(values.attribution)}::jsonb)
    ) as matches
    from ${enquiries} as lead
    where submission_operation_id = ${values.submissionOperationId}::uuid
  `);
  if (!existing) return "missing";
  return existing.matches ? "replay" : "conflict";
}

// Row locking rechecks the lead's current assignment after a concurrent update.
function lockLead(id: string) {
  return sql`
    select lead.id, lead.status, lead.sales_stage, lead.assigned_user_id, lead.next_follow_up_at
    from ${enquiries} as lead cross join actor
    where lead.id = ${id} and lead.deleted_at is null
      and ${leadIsVisible(sql`lead.assigned_user_id`)}
    for update of lead
  `;
}

type FollowUpChanges = {
  assignedUserId?: string | null;
  nextFollowUpAt?: Date | null;
};

export async function saveLeadFollowUp(id: string, hash: string, changes: FollowUpChanges) {
  const assigning = changes.assignedUserId !== undefined;
  const target = changes.assignedUserId ?? null;
  const assignee = assigning ? sql`${target}::uuid` : sql`locked.assigned_user_id`;
  const date = changes.nextFollowUpAt === undefined
    ? sql`locked.next_follow_up_at`
    : sql`${changes.nextFollowUpAt?.toISOString() ?? null}::timestamptz`;
  const { rows } = await getDb().execute<{ id: string }>(sql`
    with actor as materialized (${authorizedActor(hash, assigning ? "assign" : "leads", true)}),
    destination as materialized (
      select id from crm_users where id = ${target} and active
        and exists (select 1 from actor) for share
    ),
    locked as materialized (${lockLead(id)}),
    permitted as (
      select * from locked where ${target}::uuid is null or exists (select 1 from destination)
    ),
    changed as (
      update ${enquiries} as lead
      set assigned_user_id = ${assignee}, next_follow_up_at = ${date},
        work_assignment_changed_at = case when locked.assigned_user_id is distinct from ${assignee}
          then clock_timestamp() else lead.work_assignment_changed_at end,
        crm_version = lead.crm_version + 1, crm_updated_at = clock_timestamp()
      from permitted as locked
      where lead.id = locked.id
        and (locked.assigned_user_id is distinct from ${assignee}
          or locked.next_follow_up_at is distinct from ${date})
      returning lead.id, lead.assigned_user_id, lead.next_follow_up_at
    ),
    audited as (
      insert into ${auditEvents} (enquiry_id, actor, actor_user_id, action, metadata)
      select changed.id, 'staff', actor.id, 'enquiry.follow_up_changed',
             jsonb_build_object(
               'assignedUserId', jsonb_build_object('from', locked.assigned_user_id, 'to', changed.assigned_user_id),
               'nextFollowUpAt', jsonb_build_object(
                 'from', to_char(locked.next_follow_up_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                 'to', to_char(changed.next_follow_up_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
               )
             )
      from changed join locked using (id) cross join actor
    ), ownership_review as (
      insert into ${auditEvents} (enquiry_id, actor, actor_user_id, action)
      select changed.id, 'staff', actor.id, 'work.open_ownership_retained_for_review'
      from changed join locked using (id) cross join actor
      where changed.assigned_user_id is distinct from locked.assigned_user_id
        and exists (select 1 from lead_work w where w.enquiry_id = changed.id
          and w.state in ('pending','in_progress','scheduled','confirmed'))
    )
    select id from permitted
  `);
  return rows.length > 0;
}

export async function softDeleteLead(id: string, hash: string) {
  await getDb().execute(sql`
    with actor as materialized (${authorizedActor(hash, "archive", true)}),
    locked as (${lockLead(id)}),
    removed as (
      update ${enquiries} as lead set deleted_at = clock_timestamp(), work_archived_at = clock_timestamp(),
        crm_version = lead.crm_version + 1, crm_updated_at = clock_timestamp()
      from locked where lead.id = locked.id returning lead.id
    )
    insert into ${auditEvents} (enquiry_id, actor, actor_user_id, action, from_status)
    select removed.id, 'staff', actor.id, 'enquiry.deleted',
      case when locked.sales_stage is null then locked.status
        else ${effectiveStage(sql`locked.sales_stage`, sql`locked.status`)} end
    from removed join locked using (id) cross join actor
  `);
}

export async function deleteDemoLeads(hash: string) {
  await getDb().execute(sql`
    with actor as materialized (${authorizedActor(hash, "demoCleanup", true)}),
    removed as (
      delete from ${enquiries} where is_demo and exists (select 1 from actor) returning id
    )
    insert into ${auditEvents} (actor, actor_user_id, action)
    select 'staff', actor.id, 'enquiry.demo_removed' from actor cross join (select count(*) from removed) as summary
  `);
}
