import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { authorizedActor, leadIsVisible } from "@/db/crm-auth";
import { effectiveStage } from "@/db/pipeline-sql";
import { successfulContact } from "@/db/report-sql";
import { addCalendarDays, cairoDayStart } from "@/lib/datetime/cairo";
import { sources } from "@/lib/leads/pipeline";
import type { ReportFilters } from "@/lib/leads/report-filters";
import type { ReportData } from "@/lib/leads/report-metrics";

export async function readReport(hash: string, f: ReportFilters, exportTargetRows?: number) {
  const exportCsv = exportTargetRows !== undefined;
  const sourceKeys = sql.join(Object.keys(sources).map((key) => sql`${key}`), sql`,`);
  const source = sql`case when e.source in (${sourceKeys}) then e.source else 'unknown' end`;
  const stageFilter = f.stage ? sql`and e.stage = ${f.stage}` : sql.empty();
  const workKind = f.kind ? sql`and w.kind = ${f.kind}` : sql.empty();
  const staff = f.staff || null;
  const { rows: [result] } = await getDb().execute<ReportData>(sql`
    with actor as materialized (${authorizedActor(hash, exportCsv ? "export" : "leads", exportCsv)}),
    dates as (
      select ${f.now}::timestamptz as moment,
        ${cairoDayStart(f.today)!.toISOString()}::timestamptz as today,
        ${cairoDayStart(f.tomorrow)!.toISOString()}::timestamptz as tomorrow,
        ${cairoDayStart(addCalendarDays(f.today, 7))!.toISOString()}::timestamptz as horizon,
        ${staff}::uuid as staff
    ), periods as (
      select 'current' as bucket, ${f.start}::timestamptz as starts, ${f.end}::timestamptz as ends where ${f.valid}
      union all select 'previous', ${f.compareStart}::timestamptz, ${f.compareEnd}::timestamptz where ${f.comparable}
    ), eligible as materialized (
      select e.id, e.created_at, e.assigned_user_id, e.next_follow_up_at, e.work_archived_at,
        e.work_assignment_changed_at, ${effectiveStage(sql`e.sales_stage`, sql`e.status`)} as stage, ${source} as source
      from enquiries e cross join actor
      where e.deleted_at is null and not e.is_demo and ${leadIsVisible(sql`e.assigned_user_id`)}
        ${f.source ? sql`and (${source}) = ${f.source}` : sql.empty()}
        ${f.unit ? sql`and coalesce(e.unit_type,'unknown') = ${f.unit}` : sql.empty()}
    ), leads as materialized (
      select e.* from eligible e cross join dates where (dates.staff is null or e.assigned_user_id = dates.staff)
      ${stageFilter}
    ), work as materialized (
      select w.id, w.title, w.enquiry_id, w.assignee_id, w.kind, w.state, w.starts_at,
        w.state in ('pending','in_progress','scheduled','confirmed') as open,
        coalesce(e.work_archived_at >= w.activated_at, false) as suspended, u.active is false as inactive,
        (w.assignee_id is null or u.active is false
          or (u.role = 'representative' and w.assignee_id is distinct from e.assigned_user_id)
          or coalesce(e.work_archived_at >= w.activated_at, false)
          or coalesce(e.work_assignment_changed_at >= w.responsibility_at, false)) as review
      from lead_work w join eligible e on e.id = w.enquiry_id cross join actor cross join dates
      left join crm_users u on u.id = w.assignee_id
      where (actor.role <> 'representative' or (w.assignee_id = actor.id
        and not coalesce(e.work_archived_at >= w.activated_at, false)))
        and (dates.staff is null or w.assignee_id = dates.staff) ${stageFilter}
    ), selected_work as materialized (
      select * from work w where true ${workKind} ${f.state ? sql`and w.state = ${f.state}` : sql.empty()}
    ), next_work as (
      select distinct w.enquiry_id from work w cross join dates
      where w.open and not w.review and w.kind = 'task' and w.starts_at >= dates.moment
    ), first_contact as materialized (
      select e.id, min(a.occurred_at) as attempt,
        min(a.occurred_at) filter (where ${successfulContact(sql`a.outcome`)}) as contact
      from leads e join lead_activities a on e.id = a.enquiry_id cross join actor cross join dates
      where a.kind <> 'note' and a.occurred_at >= e.created_at and a.occurred_at <= dates.moment
        and (actor.role <> 'representative' or a.actor_id = actor.id)
      group by e.id
    ), activity as materialized (
      select p.bucket, a.kind, a.outcome, a.actor_id
      from periods p join lead_activities a on a.occurred_at >= p.starts and a.occurred_at < p.ends
      join eligible e on e.id = a.enquiry_id cross join actor cross join dates
      where (actor.role <> 'representative' or a.actor_id = actor.id)
        and (dates.staff is null or a.actor_id = dates.staff) ${stageFilter}
    ), transitions as materialized (
      select p.bucket, a.enquiry_id, a.from_status, a.to_status, a.metadata->>'lossReason' as reason
      from periods p join audit_events a on a.created_at >= p.starts and a.created_at < p.ends
      join eligible e on e.id = a.enquiry_id cross join actor cross join dates
      where a.action = 'enquiry.status_changed' and a.metadata @> '{"pipeline": true}'::jsonb
        and (actor.role <> 'representative' or a.actor_user_id = actor.id)
        and (dates.staff is null or a.actor_user_id = dates.staff)
        ${f.stage ? sql`and a.to_status = ${f.stage}` : sql.empty()}
    ), outcomes as (
      select p.bucket, w.kind, h.event, h.assignee_id
      from periods p join work_history h on h.recorded_at >= p.starts and h.recorded_at < p.ends
      join lead_work w on w.id = h.work_id join eligible e on e.id = w.enquiry_id cross join actor cross join dates
      where h.event in ('completed','no_show','cancelled')
        and (actor.role <> 'representative' or h.assignee_id = actor.id)
        and (dates.staff is null or h.assignee_id = dates.staff) ${stageFilter} ${workKind}
        ${f.state ? sql`and h.state = ${f.state}` : sql.empty()}
    ), people as materialized (
      select u.id, u.display_name as name from crm_users u cross join actor cross join dates
      where actor.role <> 'representative'
      order by (u.id = dates.staff) desc nulls last, u.display_name, u.id limit 100
    ), lead_counts as (
      select count(*)::int as total, count(*) filter (where e.created_at >= dates.today
        and e.created_at < dates.tomorrow)::int as today,
        count(*) filter (where e.assigned_user_id is null)::int as unassigned,
        count(*) filter (where e.stage not in ('lost','won','review') and c.contact is null)::int as no_contact,
        count(*) filter (where e.stage = 'qualified')::int as qualified,
        count(*) filter (where e.stage = 'negotiation')::int as negotiating,
        count(*) filter (where e.stage = 'lost')::int as lost_current,
        count(*) filter (where u.active is false)::int as inactive_leads,
        count(*) filter (where e.stage not in ('lost','won','review') and n.enquiry_id is null
          and (e.next_follow_up_at is null or e.next_follow_up_at < dates.moment))::int as no_followup
      from leads e cross join dates left join first_contact c on c.id = e.id
      left join crm_users u on u.id = e.assigned_user_id left join next_work n on n.enquiry_id = e.id
    ), work_counts as (
      select count(*) filter (where open and not suspended and kind = 'task'
          and starts_at >= dates.today and starts_at < dates.tomorrow)::int as today_tasks,
        count(*) filter (where open and not suspended and kind = 'task' and starts_at < dates.moment)::int as overdue,
        count(*) filter (where open and not suspended and kind = 'task' and starts_at >= dates.moment)::int as followups,
        count(*) filter (where open and not suspended and kind = 'viewing' and starts_at >= dates.moment
          and starts_at < dates.horizon)::int as upcoming,
        count(*) filter (where open and not suspended and kind = 'viewing' and starts_at < dates.moment)::int as waiting,
        count(*) filter (where open and inactive)::int as inactive,
        count(*) filter (where open and review)::int as review
      from selected_work cross join dates
    ), cohort as (
      select p.bucket, count(e.id)::int as leads, count(c.attempt) filter (where c.attempt < p.ends)::int as attempt_samples,
        count(c.contact) filter (where c.contact < p.ends)::int as contact_samples,
        round(avg(extract(epoch from c.attempt-e.created_at)/60) filter (where c.attempt < p.ends), 1) as average_attempt,
        round(avg(extract(epoch from c.contact-e.created_at)/60) filter (where c.contact < p.ends), 1) as average_contact,
        round((percentile_cont(.5) within group (order by extract(epoch from c.attempt-e.created_at)/60)
          filter (where c.attempt < p.ends))::numeric, 1) as attempt,
        round((percentile_cont(.5) within group (order by extract(epoch from c.contact-e.created_at)/60)
          filter (where c.contact < p.ends))::numeric, 1) as contact
      from periods p left join leads e on e.created_at >= p.starts and e.created_at < p.ends
      left join first_contact c on c.id = e.id group by p.bucket
    ), activity_counts as (
      select p.bucket, count(a.kind)::int as activities, count(*) filter (where a.kind = 'call')::int as calls,
        count(*) filter (where ${successfulContact(sql`a.outcome`)})::int as contacts
      from periods p left join activity a using (bucket) group by p.bucket
    ), history(bucket,section,key,value) as (
      select c.bucket,v.section,v.key,v.value from cohort c cross join lateral (values
        ('leads','new_period',c.leads), ('activity','first_attempt',c.attempt), ('activity','first_contact',c.contact),
        ('activity','average_attempt',c.average_attempt), ('activity','average_contact',c.average_contact),
        ('activity','attempt_samples',c.attempt_samples), ('activity','contact_samples',c.contact_samples)
      ) v(section,key,value)
      union all select p.bucket,'sources',e.source,count(*)::int from periods p
        join leads e on e.created_at >= p.starts and e.created_at < p.ends group by p.bucket,e.source
      union all select bucket,'funnel',concat_ws(' → ',from_status,to_status),count(*)::int
        from transitions group by bucket,from_status,to_status
      union all select p.bucket,'losses','lost_leads',count(distinct t.enquiry_id)::int from periods p
        left join transitions t on p.bucket = t.bucket and t.to_status = 'lost' group by p.bucket
      union all select bucket,'losses',coalesce(reason,'unknown'),count(*)::int from transitions
        where to_status = 'lost' group by bucket,reason
      union all select a.bucket,'activity',v.key,v.value from activity_counts a cross join lateral (values
        ('activities',a.activities), ('calls',a.calls), ('contacts',a.contacts)
      ) v(key,value)
      union all select bucket,'activity','kind:' || kind,count(*)::int from activity group by bucket,kind
      union all select bucket,'activity','call:' || outcome,count(*)::int from activity
        where kind = 'call' group by bucket,outcome
      union all select bucket,case when kind = 'task' then 'tasks' else 'viewings' end,event,count(*)::int
        from outcomes group by bucket,kind,event
      union all select p.bucket,'viewings','attendance_rate',
        round(100.0 * count(*) filter (where o.event='completed') /
          nullif(count(*) filter (where o.event in ('completed','no_show')),0), 1)
        from periods p left join outcomes o on o.bucket=p.bucket and o.kind='viewing' group by p.bucket
    ), staff_leads as (
      select assigned_user_id,count(*)::int as total from leads group by assigned_user_id
    ), staff_work as (
      select assignee_id,count(*)::int as total from selected_work where open and not suspended group by assignee_id
    ), staff_activity as (
      select bucket,actor_id,count(*)::int as total,
        count(*) filter (where kind='call')::int as calls,
        count(*) filter (where ${successfulContact(sql`outcome`)})::int as contacts
      from activity group by bucket,actor_id
    ), staff_outcomes as (
      select bucket,assignee_id,count(*) filter (where kind='task')::int as tasks,
        count(*) filter (where kind='viewing')::int as viewings
      from outcomes where event='completed' group by bucket,assignee_id
    ), notification_states as (
      select n.status,count(*)::int as total from lead_notifications n cross join actor
      where actor.role in ('owner','manager') group by n.status
    ), notification_health as (
      select count(*) filter (where n.status = 'processing' and n.lease_until <= dates.moment)::int as expired,
        floor(max(extract(epoch from dates.moment-n.next_attempt_at)/60)
          filter (where n.status in ('pending','retrying') and n.next_attempt_at <= dates.moment)) as oldest
      from lead_notifications n cross join actor cross join dates where actor.role in ('owner','manager')
    ), metrics(section,key,label,value,previous,period) as materialized (
      select 'leads',v.key,null::text,v.value,null::numeric,false from lead_counts c cross join lateral (values
        ('total',c.total), ('new_today',c.today), ('unassigned',c.unassigned), ('no_contact',c.no_contact),
        ('qualified',c.qualified), ('negotiating',c.negotiating), ('lost_current',c.lost_current),
        ('no_followup',c.no_followup), ('inactive_leads',c.inactive_leads)
      ) v(key,value)
      where v.key not in ('unassigned','inactive_leads') or exists(select 1 from actor where role <> 'representative')
      union all select 'pipeline',stage,null,count(*)::int,null,false from leads group by stage
      union all select v.section,v.key,null,v.value,null,false from work_counts c cross join lateral (values
        ('tasks','today_tasks',c.today_tasks), ('tasks','overdue',c.overdue), ('tasks','followups',c.followups),
        ('viewings','until_viewing',c.upcoming), ('viewings','waiting_viewing',c.waiting),
        ('tasks','inactive_work',c.inactive), ('tasks','review_work',c.review)
      ) v(section,key,value)
      where v.key not in ('inactive_work','review_work') or exists(select 1 from actor where role <> 'representative')
      union all select section,key,null,
        case when key in ('first_attempt','first_contact','average_attempt','average_contact','attendance_rate')
          then max(value) filter (where bucket = 'current')
          else coalesce(max(value) filter (where bucket = 'current'),0) end,
        case when not ${f.comparable} then null
          when key in ('first_attempt','first_contact','average_attempt','average_contact','attendance_rate')
            then max(value) filter (where bucket = 'previous')
          else coalesce(max(value) filter (where bucket = 'previous'),0) end,true
        from history group by section,key
      union all select 'staff',v.key,p.name,v.value,v.previous,v.period from people p cross join dates
        left join staff_leads l on l.assigned_user_id = p.id
        left join staff_work w on w.assignee_id = p.id
        left join staff_activity a on a.actor_id = p.id and a.bucket = 'current'
        left join staff_activity b on b.actor_id = p.id and b.bucket = 'previous'
        left join staff_outcomes x on x.assignee_id = p.id and x.bucket = 'current'
        left join staff_outcomes y on y.assignee_id = p.id and y.bucket = 'previous'
        cross join lateral (values ('total',coalesce(l.total,0),null::int,false),
          ('open_work',coalesce(w.total,0),null,false),
          ('activities',coalesce(a.total,0),case when ${f.comparable} then coalesce(b.total,0) end,true),
          ('calls',coalesce(a.calls,0),case when ${f.comparable} then coalesce(b.calls,0) end,true),
          ('contacts',coalesce(a.contacts,0),case when ${f.comparable} then coalesce(b.contacts,0) end,true),
          ('tasks_completed',coalesce(x.tasks,0),case when ${f.comparable} then coalesce(y.tasks,0) end,true),
          ('viewings_completed',coalesce(x.viewings,0),case when ${f.comparable} then coalesce(y.viewings,0) end,true)
        ) v(key,value,previous,period)
        where (dates.staff is null or p.id = dates.staff) and (not v.period or ${f.valid})
      union all select 'notifications',s.key,null,coalesce(n.total,0),null,false
        from (values ('pending'),('processing'),('retrying'),('sent'),('failed'),('uncertain')) s(key)
        left join notification_states n on n.status = s.key where exists(select 1 from actor where role in ('owner','manager'))
      union all select 'notifications',v.key,null,v.value,null,false from notification_health n
        cross join lateral(values ('oldest_due',n.oldest),('expired_lease',n.expired)) v(key,value)
        where exists(select 1 from actor where role in ('owner','manager'))
    )
    ${exportCsv ? sql`, audit as (
      insert into audit_events (actor,actor_user_id,action,metadata)
      select 'staff',actor.id,'crm.report_exported',jsonb_build_object(
        'from',${f.from}::text,'to',${f.to}::text,'staff',${staff}::uuid,'source',${f.source}::text,
        'unit',${f.unit}::text,'stage',${f.stage}::text,'kind',${f.kind}::text,'state',${f.state}::text,
        'rows',(select count(*) from metrics) + ${exportTargetRows ?? 0}::int)
      from actor returning id
    )` : sql.empty()}
    select coalesce((select jsonb_agg(to_jsonb(m) order by m.section,m.label,m.key) from metrics m),'[]') as rows,
      coalesce((select jsonb_agg(to_jsonb(p) order by p.name,p.id) from people p),'[]') as people,
      ${exportCsv ? sql`'[]'::jsonb` : sql`coalesce((
        select jsonb_agg(to_jsonb(s) order by s.starts,s.id) from (
          select w.id,w.enquiry_id as lead,w.title,w.kind,w.starts_at as starts
          from selected_work w cross join dates where w.open and not w.suspended
            and w.starts_at >= dates.moment and w.starts_at < dates.horizon
          order by w.starts_at,w.id limit 12
        ) s
      ),'[]')`} as schedule
    from ${exportCsv ? sql`audit` : sql`actor`}
  `);
  return result;
}
