"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/language-provider";
import { Pagination, ReminderList, SelectField, StaffField, WorkList } from "./operations";
import type { ReminderRow, WorkRow } from "@/db/operations-reads";
import { formatCairoDate } from "@/lib/datetime/cairo";
import { priorities, taskTypes, workStates } from "@/lib/leads/operations";
import type { Labels } from "@/lib/leads/pipeline";

const titles = {
  tasks: ["مهامي", "My Tasks"], "team-tasks": ["مهام الفريق", "Team Tasks"],
  calendar: ["تقويمي", "My Calendar"], "team-calendar": ["تقويم الفريق", "Team Calendar"],
  reminders: ["التذكيرات", "Reminders"],
} satisfies Record<string, Labels>;
const all: Labels = ["الكل", "All"];

function ReminderRefresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [router]);
  return null;
}

export function WorkWorkspace({ view, filters, people, work, reminders, page, bounds }: {
  view: keyof typeof titles;
  filters: Record<string, string>;
  people: { id: string; name: string; active: boolean }[];
  work: { rows: WorkRow[]; more: boolean } | null;
  reminders: { reminders: ReminderRow[]; unread: number; more: boolean } | null;
  page: number; bounds: { first: string; previous: string; next: string; last: string; today: string };
}) {
  const { tr, locale } = useLanguage();
  const calendar = view.endsWith("calendar");
  const team = view.startsWith("team-");
  const path = `/admin/work/${view}`;
  const url = (changes: Record<string, string>) => {
    const query = new URLSearchParams(Object.entries({ ...filters, ...changes }).filter(([, value]) => value));
    return `${path}?${query}`;
  };
  const dateLabel = (day: string) => new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    timeZone: "UTC", dateStyle: "full",
  }).format(new Date(`${day}T00:00:00Z`));
  const days = new Map<string, WorkRow[]>();
  if (calendar) for (const row of work?.rows ?? []) {
    const local = formatCairoDate(new Date(row.starts));
    const day = local < bounds.first ? bounds.first : local;
    const events = days.get(day) ?? [];
    events.push(row);
    days.set(day, events);
  }
  const staff = team ? people.filter((person) => person.active) : null;
  return <section className="crm-operations">
    <h1>{tr(...titles[view])}</h1>
    <form method="get" action={path} className="crm-operation-form">
      {calendar && <SelectField name="period" label={["عرض التقويم", "Calendar view"]} value={filters.period}
        options={{ day: ["يومي", "Daily"], week: ["أسبوعي", "Weekly"], month: ["شهري", "Monthly"] }} />}
      {view !== "reminders" && <label>{tr("التاريخ (القاهرة)", "Date (Cairo)")}
        <input type="date" name="date" defaultValue={filters.date} /></label>}
      {calendar && <SelectField name="kind" label={["نوع الحدث", "Event type"]} value={filters.kind} all={all}
        options={{ task: ["مهام", "Tasks"], viewing: ["معاينات", "Viewings"] }} />}
      {!calendar && view !== "reminders" && <>
        <SelectField name="state" label={["الحالة", "State"]} value={filters.state} all={all}
          options={{ pending: workStates.pending, in_progress: workStates.in_progress,
            completed: workStates.completed, cancelled: workStates.cancelled }} />
        <SelectField name="priority" label={["الأولوية", "Priority"]} value={filters.priority} all={all} options={priorities} />
        <SelectField name="type" label={["نوع المهمة", "Task type"]} value={filters.type} all={all} options={taskTypes} />
        <SelectField name="due" label={["الاستحقاق", "Due"]} value={filters.due} all={all}
          options={{ overdue: ["متأخرة", "Overdue"], today: ["اليوم", "Today"], upcoming: ["القادمة", "Upcoming"] }} />
      </>}
      {reminders && <SelectField name="reminder" label={["التذكيرات", "Reminders"]} value={filters.reminder} all={all}
        options={{ unread: ["غير مقروءة", "Unread"], overdue: ["متأخرة", "Overdue"], upcoming: ["القادمة", "Upcoming"] }} />}
      {team && <>
        <StaffField staff={people.map((person) => ({ ...person, name: person.active ? person.name
          : `${person.name} (${tr("غير نشط", "Inactive")})` }))} value={filters.staff} filter />
        <SelectField name="queue" label={["مراجعة العمل", "Work review"]} value={filters.queue} all={all}
          options={{ inactive: ["حساب غير نشط", "Inactive assignee"], review: ["تحتاج إلى معالجة", "Requires resolution"] }} />
      </>}
      <button className="text-cta" type="submit">{tr("تطبيق", "Apply")}</button>
    </form>
    {reminders && <><ReminderRefresh /><ReminderList rows={reminders.reminders} unread={reminders.unread} /></>}
    {calendar && <>
      <nav className="pagination" aria-label={tr("التنقل في التقويم", "Calendar navigation")}>
        <a href={url({ date: bounds.previous })}>{tr("الفترة السابقة", "Previous period")}</a>
        <a href={url({ date: bounds.today })}>{tr("اليوم", "Today")}</a>
        <a href={url({ date: bounds.next })}>{tr("الفترة التالية", "Next period")}</a>
      </nav>
      <h2>{dateLabel(bounds.first)}{bounds.last !== bounds.first && <> – {dateLabel(bounds.last)}</>}</h2>
      {days.size ? [...days].map(([day, rows]) => <section key={day}>
        <h3>{dateLabel(day)}</h3><WorkList rows={rows} staff={staff} actions={false} />
      </section>) : <p>{tr("لا توجد أحداث في هذه الفترة.", "No events in this period.")}</p>}
    </>}
    {!calendar && work && <WorkList rows={work.rows} staff={staff} />}
    <Pagination page={page} previous={page > 1 ? url({ page: String(page - 1) }) : undefined}
      next={(work?.more || reminders?.more) && page < 9999 ? url({ page: String(page + 1) }) : undefined} />
  </section>;
}
