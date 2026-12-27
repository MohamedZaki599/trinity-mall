import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { authorizedActor, leadIsVisible } from "@/db/crm-auth";
import type { ReminderLevel, WorkKind } from "@/lib/leads/operations";

export type OperationResult = "saved" | "replay" | "unavailable" | "conflict" | "invalid" | "overlap";

function actorAndLead(hash: string, lead: string) {
  return sql`
    actor as materialized (${authorizedActor(hash, "leads", true)}),
    lead as materialized (
      select e.id, e.assigned_user_id, e.work_archived_at, e.work_assignment_changed_at from enquiries e
      cross join actor where e.id = ${lead}::uuid and e.deleted_at is null
      and ${leadIsVisible(sql`e.assigned_user_id`)} for update of e
    )`;
}

// The work responsibility must confer no additional lead access.
function eligibleAssignee(requested: string | null) {
  return sql`
    destination as materialized (
      select u.id from crm_users u cross join actor cross join lead
      where u.id = coalesce(${requested}::uuid, actor.id) and u.active
        and (actor.role <> 'representative' or u.id = actor.id)
        and (u.role <> 'representative' or u.id = lead.assigned_user_id)
      for share of u
    )`;
}

export async function recordActivity(hash: string, input: {
  lead: string; operation: string; kind: string; occurred: string; direction: string | null;
  outcome: string | null; duration: number | null; summary: string; followUp: string | null;
}): Promise<OperationResult> {
  const { rows: [row] } = await getDb().execute<{ result: OperationResult }>(sql`
    /* crm_record_activity */
    with ${actorAndLead(hash, input.lead)}, inserted as (
      insert into lead_activities
        (enquiry_id, actor_id, operation, kind, occurred_at, direction, outcome, duration_seconds, summary)
      select lead.id, actor.id, ${input.operation}::uuid, ${input.kind}, ${input.occurred}::timestamptz,
        ${input.direction}, ${input.outcome}, ${input.duration}::integer, ${input.summary}
      from lead cross join actor
      on conflict (actor_id, operation) do nothing returning id, enquiry_id, actor_id
    ), task as (
      insert into lead_work (enquiry_id, creator_id, assignee_id, operation, kind, task_type, title,
        description, priority, state, starts_at, activated_at, responsibility_at)
      select enquiry_id, actor_id, actor_id, ${input.operation}::uuid,
        'task', 'call', 'Follow up on call', '', 'normal', 'pending',
        ${input.followUp}::timestamptz, clock_timestamp(), clock_timestamp()
      from inserted where ${input.followUp}::timestamptz is not null
      returning *
    ), history as (
      insert into work_history (work_id, actor_id, revision, event, state, starts_at, assignee_id)
      select id, creator_id, revision, 'created', state, starts_at, assignee_id from task
    ), audited as (
      insert into audit_events (enquiry_id, actor, actor_user_id, action)
      select enquiry_id, 'staff', actor_id, 'activity.created' from inserted
      union all select enquiry_id, 'staff', creator_id, 'work.created' from task
    )
    select case when exists (select 1 from inserted) then 'saved'
      when exists (select 1 from lead) then 'replay' else 'unavailable' end as result
  `);
  return row.result;
}

export async function correctActivity(hash: string, input: {
  lead: string; id: string; operation: string; revision: number; reason: string; summary: string;
}): Promise<OperationResult> {
  const { rows: [row] } = await getDb().execute<{ result: OperationResult }>(sql`
    /* crm_correct_activity */
    with ${actorAndLead(hash, input.lead)}, locked as materialized (
      select a.id, a.revision from lead_activities a join lead on lead.id = a.enquiry_id
      cross join actor where a.id = ${input.id}::uuid
        and (actor.role <> 'representative' or actor.id = a.actor_id)
      for update of a
    ), appended as (
      insert into activity_corrections (activity_id, actor_id, operation, revision, reason, summary)
      select locked.id, actor.id, ${input.operation}::uuid, locked.revision + 1, ${input.reason}, ${input.summary}
      from locked cross join actor where locked.revision = ${input.revision}
      on conflict (actor_id, operation) do nothing returning activity_id, revision
    ), updated as (
      update lead_activities a set revision = appended.revision from appended
      where a.id = appended.activity_id returning a.enquiry_id
    ), audited as (
      insert into audit_events (enquiry_id, actor, actor_user_id, action)
      select enquiry_id, 'staff', actor.id, 'activity.corrected' from updated cross join actor
    )
    select case when exists (select 1 from updated) then 'saved'
      when exists (
        select 1 from activity_corrections c join locked on locked.id = c.activity_id cross join actor
        where c.actor_id = actor.id and c.operation = ${input.operation}::uuid
      ) then 'replay'
      when exists (select 1 from locked) then 'conflict' else 'unavailable' end as result
  `);
  return row.result;
}

function overlaps(assignee: ReturnType<typeof sql>, start: string, end: string | null, except: string | null) {
  return sql`exists (
    select 1 from lead_work w join enquiries e on e.id = w.enquiry_id
    where w.assignee_id = ${assignee} and w.kind = 'viewing' and w.state in ('scheduled','confirmed')
      and w.id is distinct from ${except}::uuid and e.deleted_at is null
      and (e.work_archived_at is null or w.activated_at > e.work_archived_at)
      and w.starts_at < ${end}::timestamptz and w.ends_at > ${start}::timestamptz
  )`;
}

export async function createWork(hash: string, input: {
  lead: string; operation: string; kind: WorkKind; assignee: string | null; taskType: string | null;
  title: string; description: string; priority: string | null; start: string; end: string | null; acceptOverlap: boolean;
}): Promise<OperationResult> {
  const { rows: [row] } = await getDb().execute<{ result: OperationResult }>(sql`
    /* crm_create_work */
    with ${actorAndLead(hash, input.lead)}, ${eligibleAssignee(input.assignee)},
    decision as materialized (
      select lead.id as enquiry_id, actor.id as creator_id, destination.id as assignee_id,
        ${!input.acceptOverlap} and ${input.kind === "viewing"}
          and ${overlaps(sql`destination.id`, input.start, input.end, null)} as overlap
      from lead cross join actor cross join destination
    ), inserted as (
      insert into lead_work (enquiry_id, creator_id, assignee_id, operation, kind, task_type,
        title, description, priority, state, starts_at, ends_at, activated_at, responsibility_at)
      select enquiry_id, creator_id, assignee_id, ${input.operation}::uuid, ${input.kind}, ${input.taskType},
        ${input.title}, ${input.description}, ${input.priority}, ${input.kind === "task" ? "pending" : "scheduled"},
        ${input.start}::timestamptz, ${input.end}::timestamptz, clock_timestamp(), clock_timestamp()
      from decision where not overlap
      on conflict (creator_id, operation) do nothing returning *
    ), history as (
      insert into work_history (work_id, actor_id, revision, event, state, starts_at, ends_at, assignee_id)
      select id, creator_id, revision, 'created', state, starts_at, ends_at, assignee_id from inserted
    ), audited as (
      insert into audit_events (enquiry_id, actor, actor_user_id, action)
      select enquiry_id, 'staff', creator_id, 'work.created' from inserted
    )
    select case when exists (select 1 from inserted) then 'saved'
      when not exists (select 1 from decision) then 'unavailable'
      when exists (select 1 from lead_work w join decision d on w.creator_id = d.creator_id
        where w.operation = ${input.operation}::uuid) then 'replay'
      when exists (select 1 from decision where overlap) then 'overlap' else 'replay' end as result
  `);
  return row.result;
}

export const workEvents = ["started", "confirmed", "completed", "no_show", "cancelled", "rescheduled", "reassigned"] as const;
export type WorkEvent = (typeof workEvents)[number];

export async function changeWork(hash: string, input: {
  lead: string; id: string; revision: number; event: WorkEvent; assignee: string | null;
  start: string | null; end: string | null; reason: string | null; outcome: string | null;
  feedback: string | null; nextAction: string | null; acceptOverlap: boolean;
}): Promise<OperationResult> {
  const reschedule = input.event === "rescheduled";
  const reassign = input.event === "reassigned";
  const state = {
    started: sql`'in_progress'`, confirmed: sql`'confirmed'`, completed: sql`'completed'`,
    no_show: sql`'no_show'`, cancelled: sql`'cancelled'`,
    rescheduled: sql`case when old.kind = 'viewing' then 'scheduled' else old.state end`,
    reassigned: sql`old.state`,
  }[input.event];
  const policy = {
    started: sql`old.state = 'pending'`,
    confirmed: sql`old.state = 'scheduled'`,
    completed: sql`((old.kind = 'task' and ${input.outcome}::text is null and ${input.feedback}::text is null
      and ${input.nextAction}::text is null) or (old.kind = 'viewing' and ${input.outcome}::text is not null))`,
    no_show: sql`old.kind = 'viewing' and old.starts_at <= clock_timestamp()`,
    cancelled: sql`true`,
    rescheduled: sql`${input.start}::timestamptz > clock_timestamp()
      and ((old.kind = 'task' and ${input.end}::timestamptz is null)
        or (old.kind = 'viewing' and ${input.end}::timestamptz > ${input.start}::timestamptz))
      and (old.starts_at, old.ends_at) is distinct from (${input.start}::timestamptz, ${input.end}::timestamptz)`,
    reassigned: sql`actor.role <> 'representative' and destination.id is not null
      and (old.assignee_id is distinct from destination.id or old.work_assignment_changed_at >= old.responsibility_at)`,
  }[input.event];
  const assignee = reassign ? sql`destination.id` : sql`old.assignee_id`;
  const start = reschedule ? sql`${input.start}::timestamptz` : sql`old.starts_at`;
  const end = reschedule ? sql`${input.end}::timestamptz` : sql`old.ends_at`;
  const { rows: [row] } = await getDb().execute<{ result: OperationResult }>(sql`
    /* crm_change_work */
    with ${actorAndLead(hash, input.lead)}, ${eligibleAssignee(input.assignee)},
    locked as materialized (
      select w.*, lead.work_archived_at, lead.work_assignment_changed_at from lead_work w join lead on lead.id = w.enquiry_id
      cross join actor where w.id = ${input.id}::uuid
        and (actor.role <> 'representative' or actor.id = w.assignee_id)
      for update of w
    ), decision as materialized (
      select old.*, ${assignee} as next_assignee, ${state} as next_state, ${start} as next_start, ${end} as next_end,
        case
          when old.revision <> ${input.revision} then 'conflict'
          when old.state not in ('pending','in_progress','scheduled','confirmed')
            or not coalesce((${policy}), false) then 'invalid'
          when old.work_archived_at >= old.activated_at
            and ${!["cancelled", "rescheduled", "reassigned"].includes(input.event)} then 'invalid'
          when old.kind = 'viewing' and ${(reschedule || reassign) && !input.acceptOverlap} and exists (
            select 1 from lead_work w join enquiries e on e.id = w.enquiry_id
            where w.assignee_id = ${assignee} and w.kind = 'viewing' and w.state in ('scheduled','confirmed')
              and w.id <> old.id and e.deleted_at is null
              and (e.work_archived_at is null or w.activated_at > e.work_archived_at)
              and w.starts_at < ${end} and w.ends_at > ${start}
          ) then 'overlap'
          else 'saved'
        end as result
      from locked old cross join actor left join destination on true
    ), changed as (
      update lead_work w set assignee_id = d.next_assignee, state = d.next_state,
        starts_at = d.next_start, ends_at = d.next_end,
        updated_at = clock_timestamp(), revision = w.revision + 1,
        schedule_revision = w.schedule_revision + case when ${reschedule} or w.assignee_id is distinct from d.next_assignee then 1 else 0 end,
        responsibility_at = case when ${reassign} then clock_timestamp() else w.responsibility_at end,
        activated_at = case when ${reschedule} then clock_timestamp() else w.activated_at end
      from decision d where w.id = d.id and d.result = 'saved' returning w.*
    ), history as (
      insert into work_history (work_id, actor_id, revision, event, previous_state, state, previous_starts_at,
        previous_ends_at, starts_at, ends_at, previous_assignee_id, assignee_id, reason, outcome, feedback, next_action)
      select w.id, actor.id, w.revision, ${input.event}, d.state, w.state, d.starts_at, d.ends_at,
        w.starts_at, w.ends_at, d.assignee_id, w.assignee_id, ${input.reason}, ${input.outcome},
        ${input.feedback}, ${input.nextAction}
      from changed w join decision d using (id) cross join actor
    ), audited as (
      insert into audit_events (enquiry_id, actor, actor_user_id, action, from_status, to_status)
      select w.enquiry_id, 'staff', actor.id, ${`work.${input.event}`}, d.state, w.state
      from changed w join decision d using (id) cross join actor
    )
    select result from decision
  `);
  return row?.result ?? "unavailable";
}

export const currentThreshold = sql`case
  when w.starts_at < now() then 'overdue'
  when w.starts_at <= now() + interval '1 hour' then 'hour'
  when w.starts_at <= now() + interval '24 hours' then 'day'
end`;

export async function acknowledgeReminder(hash: string, input: {
  lead: string; id: string; revision: number; threshold: ReminderLevel;
}): Promise<OperationResult> {
  const { rows: [row] } = await getDb().execute<{ result: OperationResult }>(sql`
    /* crm_acknowledge_reminder */
    with ${actorAndLead(hash, input.lead)}, eligible as materialized (
      select w.id, actor.id as recipient_id, w.schedule_revision, w.enquiry_id
      from lead_work w join lead on lead.id = w.enquiry_id cross join actor
      where w.id = ${input.id}::uuid and w.assignee_id = actor.id and w.schedule_revision = ${input.revision}
        and w.state in ('pending','in_progress','scheduled','confirmed')
        and (lead.work_archived_at is null or w.activated_at > lead.work_archived_at)
        and (${currentThreshold}) = ${input.threshold}
      for update of w
    ), ack as (
      insert into reminder_acknowledgements (work_id, recipient_id, schedule_revision, threshold)
      select id, recipient_id, schedule_revision, ${input.threshold} from eligible
      on conflict do nothing returning work_id
    ), audited as (
      insert into audit_events (enquiry_id, actor, actor_user_id, action)
      select enquiry_id, 'staff', recipient_id, 'work.reminder_acknowledged'
      from eligible join ack on ack.work_id = eligible.id
    )
    select case when exists (select 1 from ack) then 'saved'
      when exists (select 1 from eligible) then 'replay' else 'unavailable' end as result
  `);
  return row.result;
}
