import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { authorizedActor, leadIsVisible } from "@/db/crm-auth";
import { effectiveStage, publicFields } from "@/db/pipeline-sql";
import { lossReasons, transitions, type Stage } from "@/lib/leads/pipeline";
import type { CustomerInput } from "@/lib/validation/crm-lead";

export type WriteResult = "saved" | "replay" | "unavailable" | "conflict" | "invalid";

export async function createManualLead(
  hash: string, input: CustomerInput, operation: string, source: string, target: string | null, locale: string,
): Promise<WriteResult> {
  const { rows } = await getDb().execute(sql`
    /* enquiry.manual_created */ with actor as materialized (${authorizedActor(hash, "leads", true)}),
    destination as materialized (
      select id from crm_users where id = ${target}::uuid and active
        and exists (select 1 from actor where role <> 'representative') for share
    ), created as (
      insert into enquiries (name, phone_e164, email, category, area_sqm, message, unit_type, budget_egp,
        purchase_timeframe, source, locale, sales_stage, manual_operation_id, manual_created_by, assigned_user_id)
      select ${input.name}, ${input.phone}, ${input.email}, 'buy', ${input.area}, ${input.message},
        ${input.unitType}, ${input.budget}::numeric, ${input.timeframe || null}, ${source}, ${locale},
        'new', ${operation}::uuid, actor.id, case when actor.role = 'representative' then actor.id
          else (select id from destination) end
      from actor where actor.role = 'representative' or ${target}::uuid is null or exists (select 1 from destination)
      on conflict (manual_created_by, manual_operation_id) do nothing
      returning id, manual_created_by, assigned_user_id
    )
    insert into audit_events (enquiry_id, actor, actor_user_id, action, to_status, metadata)
    select id, 'staff', manual_created_by, 'enquiry.manual_created', 'new',
      jsonb_build_object('source', ${source}::text, 'assignedUserId', assigned_user_id)
    from created returning id
  `);
  if (rows.length) return "saved";
  // A separate statement sees the winner after a concurrent unique-key wait.
  const replay = await getDb().execute(sql`
    select 1 from enquiries as lead cross join (${authorizedActor(hash, "leads")}) as actor
    where lead.manual_created_by = actor.id and lead.manual_operation_id = ${operation}::uuid
  `);
  return replay.rows.length ? "replay" : "unavailable";
}

function lockLead(id: string, includeArchived = false) {
  return sql`
    select lead.*, ${effectiveStage(sql`lead.sales_stage`, sql`lead.status`)} as stage
    from enquiries as lead cross join actor
    where lead.id = ${id}::uuid and ${leadIsVisible(sql`lead.assigned_user_id`)}
      and (lead.deleted_at is null ${includeArchived ? sql`or actor.role <> 'representative'` : sql.empty()})
    for update of lead
  `;
}

const bump = sql`crm_version = lead.crm_version + 1, crm_updated_at = clock_timestamp()`;

export async function updateCustomer(hash: string, id: string, version: number, input: CustomerInput) {
  const contactChanged = sql`(locked.name, locked.phone_e164, locked.email)
    is distinct from (${input.name}::text, ${input.phone}::text, ${input.email}::text)`;
  const qualificationChanged = sql`(locked.unit_type, locked.area_sqm, locked.budget_egp, locked.purchase_timeframe, locked.message)
    is distinct from (${input.unitType || null}::text, ${input.area}::integer, ${input.budget}::numeric,
      ${input.timeframe || null}::text, ${input.message}::text)`;
  const { rows: [result] } = await getDb().execute<{ result: WriteResult }>(sql`
    /* enquiry.customer_edited */ with actor as materialized (${authorizedActor(hash, "leads", true)}),
    locked as materialized (${lockLead(id, true)}),
    changed as (
      update enquiries as lead set name = ${input.name}, phone_e164 = ${input.phone}, email = ${input.email},
        unit_type = ${input.unitType || null}, area_sqm = ${input.area}, budget_egp = ${input.budget}::numeric,
        purchase_timeframe = ${input.timeframe || null}, message = ${input.message}, ${bump},
        public_original = case when lead.public_original is null
          and (lead.submission_operation_id is not null
            or exists (select 1 from lead_notifications where enquiry_id = lead.id))
          and (${contactChanged} or locked.message is distinct from ${input.message}::text
            or locked.area_sqm is distinct from ${input.area}::integer)
          then ${publicFields} else lead.public_original end
      from locked where lead.id = locked.id and locked.crm_version = ${version}
        and (locked.manual_created_by is null or ${input.unitType}::text <> '')
        and (${contactChanged} or ${qualificationChanged}) returning lead.id
    ), audited as (
      insert into audit_events (enquiry_id, actor, actor_user_id, action, metadata)
      select changed.id, 'staff', actor.id, 'enquiry.customer_edited',
        jsonb_build_object('contact', ${contactChanged}, 'qualification', ${qualificationChanged})
      from changed join locked using (id) cross join actor
    )
    select case when crm_version <> ${version} then 'conflict'
      when manual_created_by is not null and ${input.unitType}::text = '' then 'invalid'
      else 'saved' end as result from locked
  `);
  return result?.result ?? "unavailable";
}

const stageEdges = sql.join(Object.entries(transitions).flatMap(([from, targets]) =>
  targets.map((to) => sql`(${from}::text, ${to}::text)`)), sql`, `);

export async function transitionLead(
  hash: string, id: string, version: number, stage: Stage, lossCode: string | null, reason: string,
) {
  const codes = sql.join(Object.keys(lossReasons).map((code) => sql`${code}`), sql`, `);
  const { rows: [result] } = await getDb().execute<{ result: WriteResult }>(sql`
    /* enquiry.status_changed */ with actor as materialized (${authorizedActor(hash, "leads", true)}),
    locked as materialized (${lockLead(id)}), decision as (
      select locked.*, case
        when locked.crm_version <> ${version} then 'conflict'
        when ${stage}::text in ('reserved', 'won') then 'invalid'
        when not exists (select 1 from (values ${stageEdges}) as edge(previous, next)
          where edge.previous = locked.stage and edge.next = ${stage}) then 'invalid'
        when locked.stage = 'lost' and (actor.role = 'representative' or length(btrim(${reason})) not between 1 and 300)
          then 'invalid'
        when ${stage}::text = 'lost' and (${lossCode}::text is null or ${lossCode}::text not in (${codes})
          or length(${reason}) > 300 or (${lossCode}::text = 'other' and length(btrim(${reason})) = 0)) then 'invalid'
        else 'saved' end as result
      from locked cross join actor
    ), changed as (
      update enquiries as lead set sales_stage = ${stage}, ${bump}
      from decision where lead.id = decision.id and decision.result = 'saved' returning lead.id
    ), audited as (
      insert into audit_events (enquiry_id, actor, actor_user_id, action, from_status, to_status, metadata)
      select changed.id, 'staff', actor.id, 'enquiry.status_changed', decision.stage, ${stage},
        jsonb_strip_nulls(jsonb_build_object('pipeline', true,
          'lossReason', case when ${stage}::text = 'lost' then ${lossCode}::text end,
          'reason', case when ${stage}::text = 'lost' or decision.stage = 'lost' then nullif(${reason}::text, '') end))
      from changed join decision using (id) cross join actor
    )
    select result from decision
  `);
  return result?.result ?? "unavailable";
}

export async function restoreLead(hash: string, id: string) {
  const { rows } = await getDb().execute(sql`
    with actor as materialized (${authorizedActor(hash, "archive", true)}),
    restored as (
      update enquiries as lead set deleted_at = null, ${bump}
      where lead.id = ${id}::uuid and lead.deleted_at is not null and exists (select 1 from actor)
      returning lead.id
    )
    insert into audit_events (enquiry_id, actor, actor_user_id, action)
    select restored.id, 'staff', actor.id, 'enquiry.restored' from restored cross join actor returning 1
  `);
  return rows.length ? "saved" : "unavailable";
}

export async function hasDuplicate(hash: string, phone: string, exclude?: string) {
  const { rows } = await getDb().execute(sql`
    select 1 from enquiries as lead cross join (${authorizedActor(hash, "leads")}) as actor
    where lead.phone_e164 = ${phone} and ${leadIsVisible(sql`lead.assigned_user_id`)}
      and (lead.deleted_at is null or actor.role <> 'representative')
      ${exclude ? sql`and lead.id <> ${exclude}::uuid` : sql.empty()}
    limit 1
  `);
  return rows.length > 0;
}
