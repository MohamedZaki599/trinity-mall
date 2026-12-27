import { z } from "zod";
import { addCalendarDays, cairoDayStart, formatCairoDate, formatCairoDateTimeInput, parseCairoDateTimeLocal } from "@/lib/datetime/cairo";
import { assessmentKinds, reportPresets } from "./report-metrics";
import { isKey, sources, stages, unitTypes } from "./pipeline";
import { workStates } from "./operations";

export type ReportParams = Record<string, string | string[] | undefined>;

export function parseReportFilters(params: ReportParams, personal: boolean, now = new Date()) {
  const get = (key: string) => typeof params[key] === "string" ? params[key] : "";
  const presetKey = get("period");
  const preset = isKey(reportPresets, presetKey) ? presetKey : "month";
  const today = formatCairoDate(now);
  const tomorrow = addCalendarDays(today, 1);
  const month = today.slice(0, 7) + "-01";
  const lastMonthEnd = addCalendarDays(month, -1);
  const presetDays = {
    today: [today, today],
    yesterday: [addCalendarDays(today, -1), addCalendarDays(today, -1)],
    week: [addCalendarDays(today, -6), today],
    days30: [addCalendarDays(today, -29), today],
    days90: [addCalendarDays(today, -89), today],
    month: [month, today],
    lastMonth: [lastMonthEnd.slice(0, 7) + "-01", lastMonthEnd],
    custom: [get("from"), get("to")],
  };
  const [from, to] = presetDays[preset];
  const date = z.iso.date();
  const validDate = (value: string) => /^(19[7-9]\d|20\d\d|2100)-/.test(value) && date.safeParse(value).success;
  const valid = validDate(from) && validDate(to) && from <= to && to <= today && to <= addCalendarDays(from, 365);
  const days = valid ? (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1 : 0;
  const previousFrom = valid ? addCalendarDays(from, -days) : "";
  const partialDay = today === to;
  const previousMinute = !valid ? null : partialDay
    ? parseCairoDateTimeLocal(addCalendarDays(to, -days) + formatCairoDateTimeInput(now).slice(10), true)
    : cairoDayStart(from);
  const previousEnd = previousMinute && partialDay ? new Date(previousMinute.getTime() + now.getTime() % 60_000) : previousMinute;
  const currentEnd = !valid ? null : partialDay ? now : cairoDayStart(addCalendarDays(to, 1));
  const currentStart = valid ? cairoDayStart(from) : null;
  const previousStart = valid ? cairoDayStart(previousFrom) : null;
  const staff = z.uuid().safeParse(get("staff"));
  const source = get("source");
  const unit = get("unit");
  const stage = get("stage");
  const kind = get("kind");
  const state = get("state");
  return {
    preset, from, to, today, tomorrow, previousFrom, valid, partialDay, now: now.toISOString(),
    start: currentStart?.toISOString() ?? null, end: currentEnd?.toISOString() ?? null,
    compareStart: previousStart?.toISOString() ?? null, compareEnd: previousEnd?.toISOString() ?? null,
    comparable: Boolean(currentStart && currentEnd && previousStart && previousEnd
      && currentEnd > currentStart && previousEnd > previousStart),
    staff: !personal && staff.success ? staff.data : "",
    source: isKey(sources, source) || source === "unknown" ? source : "",
    unit: isKey(unitTypes, unit) || unit === "unknown" ? unit : "",
    stage: isKey(stages, stage) || stage === "review" ? stage : "",
    kind: isKey(assessmentKinds, kind) ? kind : "",
    state: isKey(workStates, state) && state !== "rescheduled" ? state : "",
  };
}

export type ReportFilters = ReturnType<typeof parseReportFilters>;

export function reportQuery(filters: ReportFilters) {
  const query = new URLSearchParams({ period: filters.preset });
  if (filters.preset === "custom") {
    query.set("from", filters.from);
    query.set("to", filters.to);
  }
  for (const key of ["staff", "source", "unit", "stage", "kind", "state"] as const) {
    if (filters[key]) query.set(key, filters[key]);
  }
  return query;
}

/** Build lead-list links with the same dimensions that shaped a dashboard lead KPI. */
export function leadDrilldownQuery(filters: ReportFilters, overrides: Record<string, string> = {}, period = false) {
  const query = new URLSearchParams({ scope: "report" });
  query.set("asOf", filters.now);
  if (period) {
    query.set("from", filters.from);
    query.set("to", filters.to);
  }
  if (filters.staff) query.set("assignee", filters.staff);
  if (filters.source) query.set("source", filters.source);
  if (filters.unit) query.set("unit", filters.unit);
  if (filters.stage) query.set("status", filters.stage);
  for (const [key, value] of Object.entries(overrides)) {
    if (value) query.set(key, value);
    else query.delete(key);
  }
  return query;
}
