import { notFound } from "next/navigation";
import { connection } from "next/server";
import { z } from "zod";
import { CrmNav } from "@/components/admin/crm-nav";
import { WorkWorkspace } from "@/components/admin/work-workspace";
import { permits } from "@/db/crm-auth";
import { operationalStaff, readReminders, readWork } from "@/db/operations-reads";
import { requireAdmin } from "@/lib/auth/session";
import { addCalendarDays, cairoDayStart, formatCairoDate } from "@/lib/datetime/cairo";
import { priorities, taskTypes, workStates } from "@/lib/leads/operations";
import { isKey } from "@/lib/leads/pipeline";

export const instant = false;

export default async function WorkPage({ params, searchParams }: PageProps<"/admin/work/[view]">) {
  await connection();
  const { user, hash } = await requireAdmin();
  const { view } = await params;
  if (view !== "tasks" && view !== "team-tasks" && view !== "calendar" && view !== "team-calendar" && view !== "reminders") notFound();
  const team = view.startsWith("team-");
  if (team && !permits(user.role, "operations")) notFound();
  const query = await searchParams;
  const get = (key: string) => typeof query[key] === "string" ? query[key] : "";
  const page = /^\d{1,4}$/.test(get("page")) ? Math.max(1, Number(get("page"))) : 1;
  const today = formatCairoDate(new Date());
  const calendar = view === "calendar" || view === "team-calendar";
  const period = get("period") === "day" || get("period") === "month" ? get("period") as "day" | "month" : "week";
  const rollingSeven = get("rolling") === "1";
  const validDay = (value: string) => /^(20\d\d|2100)-\d{2}-\d{2}$/.test(value) && cairoDayStart(value);
  const date = validDay(get("date")) ? get("date") : today;
  const monday = addCalendarDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));
  const first = rollingSeven || period === "day" ? date : period === "week" ? monday : `${date.slice(0, 7)}-01`;
  const shiftMonth = (offset: number) => {
    const value = new Date(`${first}T00:00:00Z`);
    value.setUTCMonth(value.getUTCMonth() + offset);
    return value.toISOString().slice(0, 10);
  };
  const previous = period === "month" ? shiftMonth(-1) : addCalendarDays(first, period === "day" ? -1 : -7);
  const end = period === "month" ? shiftMonth(1) : addCalendarDays(first, period === "day" || rollingSeven ? (rollingSeven ? 7 : 1) : 7);
  const dayFilter = get("due");
  const from = calendar ? first : dayFilter === "today" ? today : validDay(get("date")) ? date : undefined;
  const to = calendar ? end : from ? addCalendarDays(from, 1) : undefined;
  const state = get("state");
  const priority = get("priority");
  const type = get("type");
  const eventType = get("kind");
  const leadSource = get("source");
  const leadUnit = get("unit");
  const leadStage = get("stage");
  const reportScope = get("scope") === "report";
  const asOf = reportScope && z.iso.datetime().safeParse(get("asOf")).success ? get("asOf") : "";
  const staffFilter = z.uuid().safeParse(get("staff"));
  const reminderFilter = get("reminder");
  const filters = {
    period, date: calendar || validDay(get("date")) ? date : "", due: dayFilter,
    state: isKey(workStates, state) ? state : "", priority: isKey(priorities, priority) ? priority : "",
    type: isKey(taskTypes, type) ? type : "", kind: eventType === "task" || eventType === "viewing" ? eventType : "",
    staff: team && staffFilter.success ? staffFilter.data : "", reminder: reminderFilter,
    queue: get("queue"),
  };
  const [work, people, reminders] = await Promise.all([
    view !== "reminders" ? readWork(hash, {
      team, page, calendar, kind: calendar
        ? eventType === "task" || eventType === "viewing" ? eventType : undefined
        : view === "team-tasks" && filters.queue ? undefined : "task", state: filters.state,
      priority: filters.priority, type: filters.type, staff: filters.staff,
      source: leadSource, unit: leadUnit, stage: leadStage,
      reportScope,
      moment: asOf,
      from: from ? cairoDayStart(from)?.toISOString() : undefined,
      to: to ? cairoDayStart(to)?.toISOString() : undefined,
      inactive: team && filters.queue === "inactive", review: team && filters.queue === "review",
      overdue: dayFilter === "overdue", upcoming: dayFilter === "upcoming",
    }) : null,
    team ? operationalStaff(hash, true) : [],
    view === "reminders" ? readReminders(hash, page, reminderFilter) : null,
  ]).catch(() => { throw new Error("CRM work workspace unavailable"); });
  return <main className="inner-page dashboard-page">
    <CrmNav user={user} showStaff={permits(user.role, "staff")} />
    <WorkWorkspace view={view} filters={filters} people={people.map(({ id, name, active }) => ({ id, name, active }))}
      work={work} reminders={reminders} page={page}
      bounds={{ first, previous, next: end, last: addCalendarDays(end, -1), today }} />
  </main>;
}
