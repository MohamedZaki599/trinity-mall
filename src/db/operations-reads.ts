import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { authorizedActor, leadIsVisible } from "@/db/crm-auth";
import { currentThreshold } from "./operations-writes";
import { effectiveStage } from "@/db/pipeline-sql";
import { isKey, sources, stages, unitTypes } from "@/lib/leads/pipeline";
import type { ReminderLevel, WorkKind } from "@/lib/leads/operations";

const suspended = sql`coalesce(e.work_archived_at >= w.activated_at, false)`;
const open = sql`w.state in ('pending','in_progress','scheduled','confirmed')`;
const needsReview = sql`(w.assignee_id is null or not u.active or
  (u.role = 'representative' and w.assignee_id is distinct from e.assigned_user_id) or ${suspended}
  or coalesce(e.work_assignment_changed_at >= w.responsibility_at, false))`;
const canRead = leadIsVisible(sql`e.assigned_user_id`);

export type WorkRow = {
  id: string; leadId: string; leadName: string; kind: WorkKind; taskType: string | null;
  title: string; description: string; priority: string | null; state: string; starts: string; ends: string | null;
  assignee: string | null; assigneeName: string | null; revision: number; scheduleRevision: number;
  suspended: boolean; needsReview: boolean; canEdit: boolean; overdue: boolean;
};

const workProjection = sql`w.id, e.id as "leadId", e.name as "leadName", w.kind, w.task_type as "taskType",
  w.title, w.description, w.priority, w.state, w.starts_at::text as starts, w.ends_at::text as ends,
  w.assignee_id as assignee, u.display_name as "assigneeName", w.revision, w.schedule_revision as "scheduleRevision",
  ${suspended} as suspended, (${open} and ${needsReview}) as "needsReview",
  (e.deleted_at is null and ${open} and (actor.role <> 'representative' or w.assignee_id = actor.id)) as "canEdit",
  (${open} and not ${suspended} and e.deleted_at is null and w.starts_at < now()) as overdue`;

export async function readWork(hash: string, options: {
  team?: boolean; lead?: string; workId?: string; page: number; kind?: WorkKind; state?: string; priority?: string;
  type?: string; staff?: string; source?: string; unit?: string; stage?: string; reportScope?: boolean; inactive?: boolean; review?: boolean; overdue?: boolean;
  from?: string; to?: string; calendar?: boolean; upcoming?: boolean; moment?: string;
}) {
  const size = options.calendar ? 100 : 25;
  const { rows } = await getDb().execute<WorkRow>(sql`
    with actor as materialized (${authorizedActor(hash, options.team ? "operations" : "leads")})
    select ${workProjection}
    from lead_work w join enquiries e on e.id = w.enquiry_id cross join actor
    left join crm_users u on u.id = w.assignee_id
    where ${canRead}
    ${options.reportScope ? sql`and not e.is_demo` : sql.empty()}
    ${options.lead ? sql`and e.id = ${options.lead}::uuid and (e.deleted_at is null or actor.role <> 'representative')`
      : sql`and e.deleted_at is null`}
    ${options.workId ? sql`and w.id = ${options.workId}::uuid` : sql.empty()}
    ${!options.lead && !options.team ? sql`and w.assignee_id = actor.id and not ${suspended}` : sql.empty()}
    ${options.kind ? sql`and w.kind = ${options.kind}` : sql.empty()}
    ${options.state ? sql`and w.state = ${options.state}` : sql.empty()}
    ${options.priority ? sql`and w.priority = ${options.priority}` : sql.empty()}
    ${options.type ? sql`and w.task_type = ${options.type}` : sql.empty()}
    ${options.staff ? sql`and w.assignee_id = ${options.staff}::uuid` : sql.empty()}
    ${options.source && (isKey(sources, options.source) || options.source === "unknown")
      ? options.source === "unknown" ? sql`and (e.source is null or e.source not in (${sql.join(Object.keys(sources).map((key) => sql`${key}`), sql`,`)}))`
        : sql`and e.source = ${options.source}` : sql.empty()}
    ${options.unit && (isKey(unitTypes, options.unit) || options.unit === "unknown")
      ? options.unit === "unknown" ? sql`and (e.unit_type is null or e.unit_type not in (${sql.join(Object.keys(unitTypes).map((key) => sql`${key}`), sql`,`)}))`
        : sql`and e.unit_type = ${options.unit}` : sql.empty()}
    ${options.stage && (isKey(stages, options.stage) || options.stage === "review")
      ? options.stage === "review" ? sql`and ${effectiveStage(sql`e.sales_stage`, sql`e.status`)} = 'review'`
        : sql`and ${effectiveStage(sql`e.sales_stage`, sql`e.status`)} = ${options.stage}` : sql.empty()}
    ${options.inactive ? sql`and not u.active and ${open}` : sql.empty()}
    ${options.review ? sql`and ${open} and ${needsReview}` : sql.empty()}
    ${options.overdue ? sql`and ${open} and not ${suspended} and w.starts_at < ${options.moment
      ? sql`${options.moment}::timestamptz` : sql`now()`}` : sql.empty()}
    ${options.upcoming ? sql`and ${open} and not ${suspended} and w.starts_at >= ${options.moment
      ? sql`${options.moment}::timestamptz` : sql`now()`}` : sql.empty()}
    ${options.from ? options.calendar ? sql`and (w.starts_at >= ${options.from}::timestamptz
       or w.ends_at > ${options.from}::timestamptz)` : sql`and w.starts_at >= ${options.from}::timestamptz` : sql.empty()}
    ${options.to ? sql`and w.starts_at < ${options.to}::timestamptz` : sql.empty()}
    ${options.calendar ? sql`and not ${suspended} and w.state <> 'cancelled'` : sql.empty()}
    order by w.starts_at, w.id limit ${size + 1} offset ${(options.page - 1) * size}
  `);
  return { rows: rows.slice(0, size), more: rows.length > size };
}

export async function operationalStaff(hash: string, includeInactive: boolean) {
  const { rows } = await getDb().execute<{ id: string; name: string; active: boolean; role: string }>(sql`
    select u.id, u.display_name as name, u.active, u.role from crm_users u
    where exists (${authorizedActor(hash, "operations")}) and (${includeInactive} or u.active)
    order by u.display_name, u.id
  `);
  return rows;
}

export type TimelineEntry = {
  id: string; subject: string; source: "manual" | "system" | "correction"; kind: string;
  event: string | null; at: string; recorded: string; actor: string | null; actorIsViewer: boolean;
  direction: string | null; outcome: string | null; duration: number | null;
  text: string | null; reason: string | null; revision: number | null;
  previousStarts: string | null; previousEnds: string | null; starts: string | null; ends: string | null;
  from: string | null; to: string | null; feedback: string | null; nextAction: string | null;
};

export async function readTimeline(hash: string, lead: string, page: number, activityId?: string) {
  const { rows } = await getDb().execute<TimelineEntry>(sql`
    with actor as materialized (${authorizedActor(hash, "leads")}), allowed as materialized (
      select e.id, actor.id as viewer from enquiries e cross join actor where e.id = ${lead}::uuid
        and ${canRead} and (e.deleted_at is null or actor.role <> 'representative')
    ), events (
      id, subject, source, kind, event, at, recorded, actor_id, viewer, direction, outcome, duration, body,
      reason, revision, previous_start, previous_end, starts, ends, previous_value, current_value, feedback, next_action
    ) as (
      select a.id, a.id, 'manual', a.kind, null, a.occurred_at, a.recorded_at, a.actor_id, allowed.viewer,
        a.direction, a.outcome, a.duration_seconds, a.summary, null, a.revision,
        null::timestamptz, null::timestamptz, null::timestamptz, null::timestamptz, null, null, null, null
      from lead_activities a join allowed on a.enquiry_id = allowed.id
      ${activityId ? sql`where a.id = ${activityId}::uuid` : sql.empty()}
      union all
      select c.id, a.id, 'correction', a.kind, null, c.recorded_at, c.recorded_at, c.actor_id, allowed.viewer,
        null, null, null, c.summary, c.reason, c.revision, null, null, null, null, null, null, null, null
      from activity_corrections c join lead_activities a on a.id = c.activity_id join allowed on a.enquiry_id = allowed.id
      ${activityId ? sql`where a.id = ${activityId}::uuid` : sql.empty()}
      union all
      select h.id, w.id, 'system', w.kind, h.event, h.recorded_at, h.recorded_at, h.actor_id, allowed.viewer,
        null, h.outcome, null, w.title, h.reason, h.revision,
        h.previous_starts_at, h.previous_ends_at, h.starts_at, h.ends_at,
        old_worker.display_name, new_worker.display_name, h.feedback, h.next_action
      from work_history h join lead_work w on w.id = h.work_id join allowed on w.enquiry_id = allowed.id
      left join crm_users old_worker on old_worker.id = h.previous_assignee_id
      left join crm_users new_worker on new_worker.id = h.assignee_id
      ${activityId ? sql`where false` : sql.empty()}
      union all
      select evt.id, evt.id, 'system', case when evt.action = 'enquiry.status_changed' then 'stage' else 'assignment' end,
        null, evt.created_at, evt.created_at, evt.actor_user_id, allowed.viewer, null, null, null,
        null, null, null, null, null, null, null,
        case when evt.action = 'enquiry.status_changed' then evt.from_status else old_worker.display_name end,
        case when evt.action = 'enquiry.status_changed' then evt.to_status else new_worker.display_name end,
        null, null
      from audit_events evt join allowed on evt.enquiry_id = allowed.id
      left join crm_users old_worker on old_worker.id::text = evt.metadata#>>'{assignedUserId,from}'
      left join crm_users new_worker on new_worker.id::text = evt.metadata#>>'{assignedUserId,to}'
      where ${activityId ? sql`false and` : sql.empty()} (evt.action = 'enquiry.status_changed' or (evt.action = 'enquiry.follow_up_changed'
        and evt.metadata#>>'{assignedUserId,from}' is distinct from evt.metadata#>>'{assignedUserId,to}'))
    )
    select events.id, subject, source, kind, event, at::text, recorded::text, u.display_name as actor,
      coalesce(actor_id = viewer, false) as "actorIsViewer", direction, outcome, duration, body as text, reason, revision,
      previous_start::text as "previousStarts", previous_end::text as "previousEnds",
      starts::text, ends::text, previous_value as "from", current_value as "to", feedback, next_action as "nextAction"
    from events left join crm_users u on u.id = events.actor_id
    order by ${activityId ? sql`case when source = 'manual' then 0 else 1 end,` : sql.empty()}
      events.at desc, source, events.id desc limit 26 offset ${(page - 1) * 25}
  `);
  return { rows: rows.slice(0, 25), more: rows.length > 25 };
}

export type ReminderRow = Pick<WorkRow, "id" | "leadId" | "leadName" | "kind" | "title" | "starts" | "scheduleRevision"> & {
  threshold: ReminderLevel; acknowledged: boolean;
};

export async function readReminders(hash: string, page: number, filter: string, excludeDemo = false) {
  const { rows: [result] } = await getDb().execute<{ reminders: ReminderRow[]; unread: number; more: boolean }>(sql`
    with actor as materialized (${authorizedActor(hash, "leads")}), eligible as (
      select w.id, e.id as "leadId", e.name as "leadName", w.kind, w.title, w.starts_at as starts,
        w.schedule_revision as "scheduleRevision", ${currentThreshold} as threshold, actor.id as recipient
      from lead_work w join enquiries e on e.id = w.enquiry_id cross join actor
      where w.assignee_id = actor.id and ${canRead} and e.deleted_at is null and not ${suspended}
        and (not ${excludeDemo} or not e.is_demo)
        and ${open} and w.starts_at <= now() + interval '24 hours'
    ), projected as materialized (
      select e.id, e."leadId", e."leadName", e.kind, e.title, e.starts, e."scheduleRevision", e.threshold,
        ack.work_id is not null as acknowledged
      from eligible e left join reminder_acknowledgements ack on ack.work_id = e.id and ack.recipient_id = e.recipient
        and ack.schedule_revision = e."scheduleRevision" and ack.threshold = e.threshold
    ), displayed as (
      select * from projected where case ${filter}::text when 'upcoming' then threshold <> 'overdue'
        when 'overdue' then threshold = 'overdue' when 'unread' then not acknowledged else true end
      order by acknowledged, starts, id limit 26 offset ${(page - 1) * 25}
    )
    select coalesce((select jsonb_agg(d order by acknowledged, starts, id) from displayed d), '[]') as reminders,
      (select count(*)::integer from projected where not acknowledged) as unread,
      (select count(*) > 25 from displayed) as more
  `);
  return { ...result, reminders: result.reminders.slice(0, 25) };
}
