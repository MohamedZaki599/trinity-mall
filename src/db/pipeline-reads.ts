import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { authorizedActor, leadIsVisible, permits, type CrmIdentity } from "@/db/crm-auth";
import { effectiveStage } from "@/db/pipeline-sql";
import { isKey, sources, stages, unitTypes, type PipelineStage, type UnitType } from "@/lib/leads/pipeline";
import { normalizeEgyptianPhone } from "@/lib/validation/enquiry";
import type { LeadAttribution } from "@/lib/leads/attribution";
import { z } from "zod";

export type LeadRow = {
  id: string;
  name: string;
  phone: string;
  category: string;
  unitType: UnitType | null;
  source: string;
  status: PipelineStage;
  legacyAssignment: string | null;
  assignedUserId: string | null;
  assignedName: string | null;
  assignedActive: boolean | null;
  nextFollowUpAt: string | null;
  taskFollowUpAt: string | null;
  legacyFollowUpAt: string | null;
  isOverdue: boolean;
  isDemo: boolean;
  createdAt: string;
  archived: boolean;
  version: number;
};

export type Params = Record<string, string | string[] | undefined>;
const validDate = z.iso.date();
const PAGE_SIZE = 25;
const COLUMN_SIZE = 8;
const maxPage = 10_000;

export function pipelineFilters(params: Params, user: CrmIdentity) {
  const read = (key: string) => typeof params[key] === "string" ? params[key] : "";
  const date = (key: string) => {
    const value = read(key);
    return !value.startsWith("0000-") && validDate.safeParse(value).success ? value : "";
  };
  const boundedPage = (key: string) => Math.min(maxPage, Math.max(1, Number.parseInt(read(key), 10) || 1));
  const canManage = permits(user.role, "assign");
  const status = read("status");
  const source = read("source");
  const unit = read("unit");
  const asOf = read("asOf");
  const followUp = read("followUp");
  const assignee = read("assignee");
  const column = read("column");
  return {
    q: read("q").trim().slice(0, 80),
    view: read("view") === "kanban" ? "kanban" as const : "table" as const,
    sort: read("sort") === "oldest" ? "oldest" : "",
    status: isKey(stages, status) || status === "review" ? status : "",
    source: isKey(sources, source) || source === "unknown" ? source : "",
    unit: isKey(unitTypes, unit) || unit === "unknown" ? unit : "",
    reportScope: read("scope") === "report",
    asOf: read("scope") === "report" && z.iso.datetime().safeParse(asOf).success ? asOf : "",
    followUp: followUp === "overdue" || followUp === "missing" || followUp === "unassigned"
      || (canManage && followUp === "inactive") ? followUp : "",
    assignee: canManage && z.uuid().safeParse(assignee).success ? assignee : "",
    archive: canManage && read("archive") === "archived" ? "archived" : "",
    from: date("from"),
    to: date("to"),
    page: boundedPage("page"),
    column: isKey(stages, column) || column === "review" ? column : "",
    cardPage: boundedPage("cardPage"),
  };
}

export type PipelineFilters = ReturnType<typeof pipelineFilters>;

const nextTask = sql`left join lateral (
  select w.starts_at from lead_work w join crm_users worker on worker.id = w.assignee_id
  where w.enquiry_id = lead.id and w.kind = 'task' and w.state in ('pending','in_progress')
    and lead.deleted_at is null and worker.active
    and (worker.role <> 'representative' or worker.id = lead.assigned_user_id)
    and (lead.work_archived_at is null or w.activated_at > lead.work_archived_at)
  order by w.starts_at, w.id limit 1
) task on true`;
const followUpAt = sql`coalesce(task.starts_at, lead.next_follow_up_at)`;

export async function assigneeChoices(hash: string) {
  const { rows } = await getDb().execute<{ id: string; name: string }>(sql`
    select usr.id, usr.display_name as name from crm_users usr
    where usr.active and exists (${authorizedActor(hash, "assign")})
    order by usr.display_name, usr.id
  `);
  return rows;
}

export async function readPipeline(hash: string, filters: PipelineFilters, user: CrmIdentity) {
  const archived = filters.archive === "archived";
  const kanban = filters.view === "kanban";
  const stage = effectiveStage(sql`lead.sales_stage`, sql`lead.status`);
  const order = filters.sort ? sql`"createdAt", id` : sql`"createdAt" desc, id desc`;
  const search = "%" + filters.q.replace(/[\\%_]/g, "\\$&") + "%";
  const assigneeFilter = filters.followUp === "unassigned" ? sql`and lead.assigned_user_id is null`
    : filters.followUp === "inactive" ? sql`and usr.active = false` : sql.empty();
  const noFutureFollowUp = filters.followUp === "missing" ? sql`
    and ${stage} not in ('lost','won','review')
    and not exists (
      select 1 from lead_work work_item join crm_users worker on worker.id = work_item.assignee_id cross join actor
      where work_item.enquiry_id = lead.id and work_item.kind = 'task'
        and work_item.state in ('pending','in_progress','scheduled','confirmed')
        and work_item.starts_at >= ${filters.asOf || new Date().toISOString()}::timestamptz and worker.active
        ${filters.assignee ? sql`and work_item.assignee_id = ${filters.assignee}::uuid` : sql.empty()}
        and (actor.role <> 'representative' or work_item.assignee_id = actor.id)
        and (worker.role <> 'representative' or work_item.assignee_id = lead.assigned_user_id)
        and not coalesce(lead.work_archived_at >= work_item.activated_at, false)
        and not coalesce(lead.work_assignment_changed_at >= work_item.responsibility_at, false)
    ) and (lead.next_follow_up_at is null or lead.next_follow_up_at < ${filters.asOf || new Date().toISOString()}::timestamptz)` : sql.empty();

  const [list, assignees, notificationCounts] = await Promise.all([
    getDb().execute<{ leads: LeadRow[]; counts: Record<string, number>; total: number; hasDemo: boolean }>(sql`
      with actor as materialized (${authorizedActor(hash, archived ? "archive" : "leads")}),
      filtered as materialized (
        select lead.id, lead.name, ${kanban ? sql`''::text` : sql`lead.phone_e164`} as phone,
          lead.category, lead.unit_type as "unitType", lead.source, ${stage} as status,
          case when actor.role <> 'representative' then lead.assigned_to end as "legacyAssignment",
          lead.assigned_user_id as "assignedUserId", usr.display_name as "assignedName", usr.active as "assignedActive",
          ${followUpAt} as "nextFollowUpAt", task.starts_at as "taskFollowUpAt", lead.next_follow_up_at as "legacyFollowUpAt",
          (lead.deleted_at is null and coalesce(task.starts_at < now(),
            lead.next_follow_up_at < now() and ${stage} not in ('lost','won','review'), false)) as "isOverdue",
          lead.is_demo as "isDemo", lead.created_at as "createdAt",
          lead.deleted_at is not null as archived, lead.crm_version as version
        from enquiries lead cross join actor left join crm_users usr on usr.id = lead.assigned_user_id
        ${nextTask}
        where ${leadIsVisible(sql`lead.assigned_user_id`)}
          and lead.deleted_at is ${archived ? sql`not null` : sql`null`}
          ${filters.reportScope ? sql`and not lead.is_demo` : sql.empty()}
          ${filters.reportScope && filters.asOf ? sql`and lead.created_at <= ${filters.asOf}::timestamptz` : sql.empty()}
          ${filters.status ? sql`and ${stage} = ${filters.status}` : sql.empty()}
          ${filters.source ? filters.source === "unknown"
            ? sql`and (lead.source is null or lead.source not in (${sql.join(Object.keys(sources).map((key) => sql`${key}`), sql`,`)}))`
            : sql`and lead.source = ${filters.source}` : sql.empty()}
          ${filters.unit ? filters.unit === "unknown"
            ? sql`and (lead.unit_type is null or lead.unit_type not in (${sql.join(Object.keys(unitTypes).map((key) => sql`${key}`), sql`,`)}))`
            : sql`and lead.unit_type = ${filters.unit}` : sql.empty()}
          ${filters.assignee ? sql`and actor.role <> 'representative' and lead.assigned_user_id = ${filters.assignee}::uuid` : sql.empty()}
          ${assigneeFilter}
          ${noFutureFollowUp}
          ${filters.followUp === "overdue" ? sql`and coalesce(task.starts_at < now(),
            lead.next_follow_up_at < now() and ${stage} not in ('lost','won','review'), false)` : sql.empty()}
          ${filters.from ? sql`and lead.created_at >= (${filters.from}::date::timestamp at time zone 'Africa/Cairo')` : sql.empty()}
          ${filters.to ? sql`and lead.created_at < ((${filters.to}::date + 1)::timestamp at time zone 'Africa/Cairo')` : sql.empty()}
          ${filters.q ? sql`and (lead.name ilike ${search} or lead.phone_e164 ilike ${search}
             or lead.email ilike ${search} or lead.phone_e164 = ${normalizeEgyptianPhone(filters.q)})` : sql.empty()}
      ), counts as (
        select status, count(*)::integer as total from filtered group by status
      ), displayed as (
        ${kanban ? sql`
          select * from (
            select filtered.*, row_number() over (partition by status order by ${order}) as position from filtered
          ) ranked cross join lateral (
            select case when ranked.status = ${filters.column} then ${(filters.cardPage - 1) * COLUMN_SIZE}::integer
              else 0 end as start_at
          ) bounds where position > start_at and position <= start_at + ${COLUMN_SIZE}
        ` : sql`select * from filtered order by ${order} limit ${PAGE_SIZE} offset ${(filters.page - 1) * PAGE_SIZE}`}
      )
      select coalesce((select jsonb_agg(displayed order by ${order}) from displayed), '[]') as leads,
        coalesce((select jsonb_object_agg(status, total) from counts), '{}') as counts,
        coalesce((select sum(total)::integer from counts), 0) as total,
        exists (select 1 from enquiries cross join actor where is_demo and deleted_at is null
          and ${leadIsVisible(sql`enquiries.assigned_user_id`)}) as "hasDemo"
    `),
    permits(user.role, "assign") ? assigneeChoices(hash) : [],
    permits(user.role, "operations") ? getDb().execute<{ status: string; value: number }>(sql`
      select status, count(*)::integer as value from lead_notifications
      where exists (${authorizedActor(hash, "operations")}) group by status
    `) : null,
  ]).catch(() => { throw new Error("CRM lead desk unavailable"); });

  const listResult = list.rows[0];
  return { ...listResult, assignees, notifications: notificationCounts?.rows ?? null,
    pages: Math.min(maxPage, Math.max(1, Math.ceil(listResult.total / PAGE_SIZE))), columnSize: COLUMN_SIZE };
}

export type HistoryEntry = {
  id: string; action: string; from: string | null; to: string | null;
  actor: string | null; at: string; reason: string | null; lossReason: string | null; pipeline: boolean;
};

export type LeadDetail = LeadRow & {
  email: string | null; area: number | null; budget: string | null; timeframe: string | null;
  message: string | null; business: string | null; intake: "manual" | "website" | "legacy";
  attribution: LeadAttribution | null;
  legacyStatus: string; updatedAt: string | null; createdBy: string | null; duplicate: boolean;
  history: HistoryEntry[]; moreHistory: boolean;
};

export async function readLeadDetail(hash: string, id: string, page: number) {
  const { rows: [lead] } = await getDb().execute<LeadDetail>(sql`
    with actor as materialized (${authorizedActor(hash, "leads")}), permitted as (
      select lead.*, actor.role as viewer_role, actor.id as viewer_id
      from enquiries lead cross join actor
      where lead.id = ${id}::uuid and ${leadIsVisible(sql`lead.assigned_user_id`)}
        and (lead.deleted_at is null or actor.role <> 'representative')
    )
    select lead.id, lead.name, lead.phone_e164 as phone, lead.email, lead.category, lead.business,
      lead.unit_type as "unitType", lead.area_sqm as area, lead.budget_egp::text as budget,
      lead.purchase_timeframe as timeframe, lead.message, lead.source, lead.attribution,
      case when lead.manual_created_by is not null then 'manual'
        when lead.submission_operation_id is not null then 'website' else 'legacy' end as intake,
      ${effectiveStage(sql`lead.sales_stage`, sql`lead.status`)} as status, lead.status as "legacyStatus",
      lead.assigned_user_id as "assignedUserId", usr.display_name as "assignedName", usr.active as "assignedActive",
      case when lead.viewer_role <> 'representative' then lead.assigned_to end as "legacyAssignment",
      ${followUpAt}::text as "nextFollowUpAt", task.starts_at::text as "taskFollowUpAt", lead.next_follow_up_at::text as "legacyFollowUpAt",
      (lead.deleted_at is null and coalesce(task.starts_at < now(), lead.next_follow_up_at < now()
        and ${effectiveStage(sql`lead.sales_stage`, sql`lead.status`)} not in ('lost','won','review'), false)) as "isOverdue",
      lead.is_demo as "isDemo", lead.created_at::text as "createdAt", lead.crm_updated_at::text as "updatedAt",
      creator.display_name as "createdBy", lead.deleted_at is not null as archived, lead.crm_version as version,
      exists (select 1 from enquiries other where other.phone_e164 = lead.phone_e164 and other.id <> lead.id
        and (lead.viewer_role <> 'representative' or (other.deleted_at is null and other.assigned_user_id = lead.viewer_id))
        limit 1) as duplicate,
      history.entries as history, history.more as "moreHistory"
    from permitted lead left join crm_users usr on usr.id = lead.assigned_user_id
    ${nextTask}
    left join crm_users creator on creator.id = lead.manual_created_by
    cross join lateral (
      select coalesce(jsonb_agg(entry order by entry.at desc, entry.id desc) filter (where position <= 25), '[]') as entries,
        count(*) > 25 as more
      from (
        select evt.id, evt.action, evt.from_status as "from", evt.to_status as "to",
          evt.created_at as at, staff.display_name as actor,
          evt.metadata->>'reason' as reason, evt.metadata->>'lossReason' as "lossReason",
          coalesce(evt.metadata->>'pipeline' = 'true', false) as pipeline,
          row_number() over (order by evt.created_at desc, evt.id desc) - ${(page - 1) * 25} as position
        from audit_events evt left join crm_users staff on staff.id = evt.actor_user_id
        where evt.enquiry_id = lead.id and evt.action in ('enquiry.status_changed', 'enquiry.deleted',
          'enquiry.restored', 'enquiry.manual_created', 'enquiry.created', 'enquiry.follow_up_changed', 'enquiry.customer_edited')
        order by evt.created_at desc, evt.id desc offset ${(page - 1) * 25} limit 26
      ) entry
    ) history
  `).catch(() => { throw new Error("CRM lead detail unavailable"); });
  return lead;
}
