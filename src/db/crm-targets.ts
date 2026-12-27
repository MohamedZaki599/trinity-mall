import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { authorizedActor, leadIsVisible } from "@/db/crm-auth";
import { effectiveStage } from "@/db/pipeline-sql";
import { successfulContact } from "@/db/report-sql";
import { addCalendarDays, cairoDayStart, formatCairoDate } from "@/lib/datetime/cairo";
import type { TargetChange, TargetDirection, TargetMetric, TargetPeriod, TargetProgress, TargetRow } from "@/lib/leads/target-metrics";

const fields = sql`t.id, t.user_id as "userId", u.display_name as staff, t.metric, t.goal,
  t.starts_on::text as "from", t.ends_on::text as "to", t.active, t.cadence, t.direction`;

export async function configureTarget(hash: string, target: {
  id: string; user: string | null; metric: TargetMetric; goal: number; from: string; to: string;
  cadence: TargetPeriod; direction: TargetDirection;
}) {
  const { rows } = await getDb().execute(sql`
    with actor as materialized (${authorizedActor(hash, "targets", true)}),
    assignee as materialized (select id from crm_users where id = ${target.user}::uuid and active for share),
    saved as (
      insert into crm_targets (id,user_id,metric,goal,starts_on,ends_on,cadence,direction)
      select ${target.id}::uuid,${target.user}::uuid,${target.metric},${target.goal},${target.from}::date,${target.to}::date,
        ${target.cadence},${target.direction}
      from actor where ${target.user}::uuid is null or exists(select 1 from assignee)
      on conflict(id) do nothing returning *
    )
    insert into audit_events(actor,actor_user_id,target_user_id,action,metadata)
    select 'staff',actor.id,s.user_id,'crm.target_created',jsonb_build_object(
      'target',s.id,'metric',s.metric,'goal',s.goal,'from',s.starts_on,'to',s.ends_on,'active',s.active,
      'cadence',s.cadence,'direction',s.direction)
    from saved s cross join actor returning id
  `);
  return rows.length === 1;
}

export async function changeTargetState(hash: string, id: string, active: boolean) {
  const { rows } = await getDb().execute(sql`
    with actor as materialized (${authorizedActor(hash, "targets", true)}),
    saved as (
      update crm_targets t set active = ${active}, updated_at = now() from actor
      where t.id = ${id}::uuid and t.active <> ${active}
      returning t.id, t.user_id, t.active
    )
    insert into audit_events(actor,actor_user_id,target_user_id,action,metadata)
    select 'staff',actor.id,t.user_id,'crm.target_state_changed',jsonb_build_object(
      'target',t.id,'active',t.active,'previousActive',not t.active)
    from saved t cross join actor returning id
  `);
  return rows.length === 1;
}

export async function readTargetSettings(hash: string, page: number) {
  const { rows: [result] } = await getDb().execute<{
    targets: TargetRow[]; history: TargetChange[]; people: { id: string; name: string }[];
  }>(sql`
    with actor as materialized (${authorizedActor(hash, "targets")}), targets as (
      select ${fields},t.created_at from actor cross join crm_targets t left join crm_users u on u.id = t.user_id
      order by t.created_at desc,t.id desc limit 26 offset ${(page - 1) * 25}
    ), history as (
      select a.id,a.action,a.metadata->>'target' as target,a.created_at as at,u.display_name as actor,
        a.metadata @> '{"active": true}'::jsonb as active
      from actor cross join audit_events a join crm_users u on u.id = a.actor_user_id
      where a.action in ('crm.target_created','crm.target_state_changed')
      order by a.created_at desc,a.id desc limit 26 offset ${(page - 1) * 25}
    ), people as (
      select u.id,u.display_name as name from actor cross join crm_users u where u.active
      order by u.display_name,u.id limit 100
    )
    select coalesce((select jsonb_agg(to_jsonb(t) - 'created_at' order by t.created_at desc,t.id desc) from targets t),'[]') as targets,
      coalesce((select jsonb_agg(to_jsonb(h) order by h.at desc,h.id desc) from history h),'[]') as history,
      coalesce((select jsonb_agg(to_jsonb(p) order by p.name,p.id) from people p),'[]') as people
    from actor
  `);
  return result;
}

export async function readTargetProgress(hash: string, now = new Date()) {
  const today = formatCairoDate(now);
  const { rows } = await getDb().execute<TargetProgress>(sql`
    with actor as materialized (${authorizedActor(hash, "leads")}),
    dates as (select ${today}::date as today, ${now.toISOString()}::timestamptz as moment),
    active_targets as materialized (
      select ${fields},
        greatest(t.starts_on, case t.cadence when 'daily' then dates.today
          when 'weekly' then date_trunc('week',dates.today::timestamp)::date
          else date_trunc('month',dates.today::timestamp)::date end) as cycle_from,
        least(t.ends_on, case t.cadence when 'daily' then dates.today
          when 'weekly' then date_trunc('week',dates.today::timestamp)::date + 6
          else (date_trunc('month',dates.today::timestamp) + interval '1 month')::date - 1 end) as cycle_to
      from actor cross join crm_targets t left join crm_users u on u.id = t.user_id
      cross join dates
      where t.active and t.starts_on <= dates.today and t.ends_on >= dates.today
        and (actor.role <> 'representative' or t.user_id = actor.id)
      order by t.ends_on,t.id limit 100
    ), targets as materialized (
      select t.*, t.cycle_from::timestamp at time zone 'Africa/Cairo' as starts,
        dates.moment from active_targets t cross join dates
    ), eligible as materialized (
      select e.id,e.created_at,e.assigned_user_id,e.next_follow_up_at,e.work_archived_at,e.work_assignment_changed_at,
        ${effectiveStage(sql`e.sales_stage`,sql`e.status`)} as stage
      from enquiries e cross join actor
      where exists(select 1 from targets) and e.deleted_at is null and not e.is_demo
        and ${leadIsVisible(sql`e.assigned_user_id`)}
    ), first_response as (
      select t.id,e.id as lead_id,e.created_at,min(a.occurred_at) as response
      from targets t join eligible e on e.created_at >= t.starts and e.created_at < t.moment
      join lead_activities a on a.enquiry_id=e.id and a.occurred_at >= e.created_at and a.occurred_at < t.moment
      where a.kind <> 'note' and (t."userId" is null or t."userId" = a.actor_id)
        and (t.metric='first_attempt_minutes' or (t.metric='first_contact_minutes' and ${successfulContact(sql`a.outcome`)}))
      group by t.id,e.id,e.created_at
    ), followup_leads as (
      select t.id as target_id,e.id,e.next_follow_up_at,t.moment,
        bool_or(w.id is not null and u.active and (u.role <> 'representative' or w.assignee_id = e.assigned_user_id)
          and not coalesce(e.work_archived_at >= w.activated_at,false)
          and not coalesce(e.work_assignment_changed_at >= w.responsibility_at,false)) as future_task
      from targets t join eligible e on (t."userId" is null or t."userId" = e.assigned_user_id)
      left join lead_work w on w.enquiry_id=e.id and w.kind='task' and w.state in ('pending','in_progress')
        and w.starts_at >= t.moment and (t."userId" is null or w.assignee_id=t."userId")
      left join crm_users u on u.id=w.assignee_id
      where t.metric='no_future_followup' and e.stage not in ('lost','won','review')
      group by t.id,e.id,e.next_follow_up_at,t.moment
    ), work_events as (
      select t.id,t.metric,w.kind,h.event,h.recorded_at,h.starts_at
      from targets t join work_history h on h.recorded_at >= t.starts and h.recorded_at < t.moment
      join lead_work w on w.id=h.work_id join eligible e on e.id=w.enquiry_id
      where (t."userId" is null or t."userId"=h.assignee_id) and (
        t.metric in ('tasks_completed','on_time_tasks') and w.kind='task' and h.event='completed'
        or t.metric in ('viewings_completed','viewing_attendance') and w.kind='viewing' and h.event in ('completed','no_show'))
    ), actuals as (
      select t.id,count(*)::numeric as amount from targets t
      join lead_activities a on a.occurred_at >= t.starts and a.occurred_at < t.moment
      join eligible e on e.id = a.enquiry_id
      where (t.metric = 'calls' and a.kind = 'call' or
        t.metric = 'contacts' and ${successfulContact(sql`a.outcome`)})
        and (t."userId" is null or t."userId" = a.actor_id)
      group by t.id
      union all
      select id,case metric
        when 'on_time_tasks' then 100.0 * count(*) filter (where recorded_at <= starts_at) / count(*)
        when 'viewing_attendance' then 100.0 * count(*) filter (where event='completed') / count(*)
        else count(*) filter (where event='completed') end from work_events group by id,metric
      union all
      select id,percentile_cont(.5) within group (order by extract(epoch from response-created_at)/60)
      from first_response group by id
      union all
      select target_id,count(*) filter (where not coalesce(future_task,false)
        and (next_follow_up_at is null or next_follow_up_at < moment)) from followup_leads group by target_id
    )
    select t.id,t."userId",t.staff,t.metric,t.goal,t."from",t."to",t.active,t.cadence,t.direction,
      t.cycle_from::text as "cycleFrom",t.cycle_to::text as "cycleTo",
      (case when t.metric in ('calls','contacts','tasks_completed','viewings_completed')
        then coalesce(a.amount,0) else a.amount end)::double precision as actual
    from targets t left join actuals a on a.id=t.id order by t."to",t.id
  `);
  return rows;
}

export function validTargetPeriod(from: string, to: string) {
  return /^20\d{2}-\d{2}-\d{2}$/.test(from) && /^20\d{2}-\d{2}-\d{2}$/.test(to)
    && cairoDayStart(from) !== null && cairoDayStart(to) !== null
    && from <= to && to <= addCalendarDays(from, 365);
}
