"use client";

/* eslint-disable @next/next/no-html-link-for-pages -- Reports and drill-downs request fresh document authorization. */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/language-provider";
import type { CrmRole } from "@/db/schema";
import type { ReminderRow } from "@/db/operations-reads";
import { formatCairoDateTime } from "@/lib/datetime/cairo";
import { activityKinds, outcomes, workStates } from "@/lib/leads/operations";
import { isKey, lossReasons, reviewLabel, sources, stages, unitTypes, type Labels } from "@/lib/leads/pipeline";
import { leadDrilldownQuery, reportQuery, type ReportFilters } from "@/lib/leads/report-filters";
import { targetDirections, targetMetrics, targetPeriods, type TargetProgress } from "@/lib/leads/target-metrics";
import {
  assessmentKinds, metricLabels, reportPresets, reportSections, type MetricRow, type ReportData,
} from "@/lib/leads/report-metrics";

function reportLabel(row: MetricRow, tr: (ar: string, en: string) => string) {
  const [prefix, code] = row.key.split(":");
  let label: Labels | undefined;
  if (row.section === "pipeline" && row.key === "review") label = reviewLabel;
  else if (row.section === "pipeline" && isKey(stages, row.key)) label = stages[row.key];
  else if (row.section === "sources" && isKey(sources, row.key)) label = sources[row.key];
  else if (row.section === "funnel") {
    return row.key.split(" → ").map((stage) => isKey(stages, stage) ? tr(...stages[stage]) : tr(...reviewLabel))
      .join(" → ");
  } else if (row.section === "losses" && isKey(lossReasons, row.key)) label = lossReasons[row.key];
  else if (prefix === "kind" && isKey(activityKinds, code)) label = activityKinds[code];
  else if (prefix === "call" && isKey(outcomes, code)) {
    return tr("المكالمة", "Call") + " · " + tr(...outcomes[code]);
  } else if (isKey(metricLabels, row.key)) label = metricLabels[row.key];
  else if (isKey(workStates, row.key)) label = workStates[row.key];
  return label ? tr(...label) : tr(...metricLabels.unknown);
}

function ReportChart({ rows, comparable, compact = false }: { rows: MetricRow[]; comparable: boolean; compact?: boolean }) {
  const { locale, tr } = useLanguage();
  const [previous, setPrevious] = useState(false);
  const [selected, setSelected] = useState("");
  const number = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB");
  const amount = (row: MetricRow) => (comparable && previous ? row.previous : row.value) ?? 0;
  const max = Math.max(1, ...rows.map(amount));
  return <div className={`crm-report-chart${compact ? " crm-report-chart-compact" : ""}`}>
    {!compact && <div className="lead-toolbar-actions crm-report-controls">
      <label>{tr("إبراز فئة", "Highlight category")} <select value={selected} onChange={(event) => setSelected(event.target.value)}>
        <option value="">{tr("الكل", "All")}</option>
        {rows.map((row) => <option key={row.key} value={row.key}>{reportLabel(row, tr)}</option>)}
      </select></label>
      {comparable && <label>{tr("فترة الرسم", "Chart period")} <select value={previous ? "previous" : "current"}
        onChange={(event) => setPrevious(event.target.value === "previous")}>
        <option value="current">{tr("الفترة الحالية", "Current period")}</option>
        <option value="previous">{tr("الفترة السابقة", "Previous period")}</option>
      </select></label>}
    </div>}
    <ul aria-label={tr("الرسم البياني", "Chart")} aria-live="polite">
      {rows.filter((row) => !selected || row.key === selected).map((row) => <li key={row.key}>
        {reportLabel(row, tr)} · {number.format(amount(row))}
        <meter aria-hidden="true" min={0} max={max} value={amount(row)} />
      </li>)}
    </ul>
  </div>;
}

export function CrmReport({ data, targets, reminders, filters, role, dashboard, printable }: {
  data: ReportData; targets: TargetProgress[]; filters: ReportFilters; role: CrmRole; dashboard: boolean; printable: boolean;
  reminders: { unread: number; records: ReminderRow[] } | null;
}) {
  const { locale, tr } = useLanguage();
  const router = useRouter();
  const [custom, setCustom] = useState(filters.preset === "custom");
  useEffect(() => {
    if (!dashboard || printable) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && !document.activeElement?.closest("form")) router.refresh();
    }, 120_000);
    return () => window.clearInterval(timer);
  }, [dashboard, printable, router]);
  const personal = role === "representative";
  const teamSuffix = personal ? "" : "team-";
  const query = reportQuery(filters).toString();
  const sections = Object.entries(reportSections).filter(([key]) => {
    if (key === "staff") return !personal;
    if (key === "notifications") return !personal;
    return !personal || ["leads", "activity", "tasks", "viewings"].includes(key);
  }) as [keyof typeof reportSections, Labels][];
  const title = dashboard
    ? role === "owner" ? tr("لوحة الإدارة التنفيذية", "Executive dashboard")
      : personal ? tr("لوحة عملي", "My dashboard") : tr("لوحة الفريق", "Team dashboard")
    : tr("تقارير إدارة العملاء", "CRM reports");
  const date = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeZone: "UTC" });
  const day = (value: string) => date.format(new Date(value + "T12:00:00Z"));
  const number = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 });
  const kpiNumber = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 });
  const targetNumber = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 6 });
  const value = (amount: number | null) => amount === null ? tr("غير متاح", "Unavailable") : number.format(amount);
  const options = (choices: Record<string, Labels>) => Object.entries(choices)
    .map(([key, label]) => <option key={key} value={key}>{tr(...label)}</option>);
  const all = <option value="">{tr("الكل", "All")}</option>;
  const activeFilters = Number(filters.preset !== "month") + Number(Boolean(filters.staff))
    + Number(Boolean(filters.source)) + Number(Boolean(filters.unit)) + Number(Boolean(filters.stage))
    + Number(Boolean(filters.kind)) + Number(Boolean(filters.state));
  const metric = (section: string, key: string) => data.rows.find((row) => row.section === section && row.key === key);
  const leadHref = (overrides: Record<string, string> = {}, period = false) => {
    const query = leadDrilldownQuery(filters, overrides, period).toString();
    return `/admin/leads${query ? `?${query}` : ""}`;
  };
  const workHref = (view: string, due: string) => {
    const query = new URLSearchParams({ due, scope: "report", asOf: filters.now });
    if (due === "upcoming") {
      query.set("rolling", "1");
      query.set("date", filters.today);
      query.set("kind", "viewing");
    }
    if (filters.staff && !personal) query.set("staff", filters.staff);
    for (const key of ["source", "unit", "stage", "kind", "state"] as const) {
      if (filters[key]) query.set(key, filters[key]);
    }
    return `/admin/work/${teamSuffix}${view}?${query}`;
  };
  const dashboardKpis = [
    { section: "leads", key: "total", href: leadHref() },
    { section: "leads", key: "new_period", href: leadHref({}, true) },
    ...(!personal ? [{ section: "leads", key: "unassigned", href: leadHref({ followUp: "unassigned" }) }] : []),
    { section: "leads", key: "qualified", href: leadHref(filters.stage && filters.stage !== "qualified" ? {} : { status: "qualified" }) },
    { section: "leads", key: "no_followup", href: leadHref({ followUp: "missing" }) },
    { section: "tasks", key: "overdue", href: filters.kind === "viewing" ? undefined : workHref("tasks", "overdue") },
    { section: "viewings", key: "until_viewing", href: filters.kind === "task" ? undefined : workHref("calendar", "upcoming") },
  ].map((item) => ({ ...item, row: metric(item.section, item.key) })).filter((item) => item.row);
  const reportKpis = [
    { section: "leads", key: "total", label: ["إجمالي العملاء المحتملين", "Total leads"] as Labels },
    { section: "leads", key: "new_period", label: ["عملاء جدد خلال الفترة", "New in period"] as Labels },
    { section: "leads", key: "qualified", label: ["العملاء المؤهلون", "Qualified"] as Labels },
    { section: "leads", key: "unassigned", label: ["بدون مسؤول", "Unassigned"] as Labels },
    { section: "tasks", key: "overdue", label: ["المهام المتأخرة", "Overdue tasks"] as Labels },
    { section: "viewings", key: "until_viewing", label: ["معاينات خلال ٧ أيام", "Viewings next 7 days"] as Labels },
    { section: "leads", key: "lost_current", label: ["الفرص المفقودة حاليًا", "Lost"] as Labels },
    { section: "notifications", key: "failed", label: ["صحة قائمة الإشعارات", "Notification queue health"] as Labels },
  ].map((item) => ({ ...item, row: metric(item.section, item.key) })).filter((item) => item.row);
  function comparisonAvailable(row: MetricRow) {
    return row.period && filters.comparable;
  }
  const zeroMetric = (row: MetricRow) => row.value === 0 && (!comparisonAvailable(row) || row.previous === null || row.previous === 0);
  const kpiValue = (row: MetricRow) => row.value === null ? tr("غير متاح", "Unavailable") : kpiNumber.format(row.value);
  const filterFields = <>
    <label>{tr("الفترة", "Period")}<select name="period" defaultValue={filters.preset}
      onChange={(event) => setCustom(event.target.value === "custom")}>{options(reportPresets)}</select></label>
    {custom && <>
      <label>{tr("من", "From")}<input type="date" name="from" defaultValue={filters.from} max={filters.today} required /></label>
      <label>{tr("إلى", "To")}<input type="date" name="to" defaultValue={filters.to} max={filters.today} required /></label>
    </>}
    {!personal && <label>{tr("الموظف", "Staff member")}<select name="staff" defaultValue={filters.staff}>
      {all}{data.people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>}
    <label>{tr("المصدر", "Source")}<select name="source" defaultValue={filters.source}>
      {all}{options({ ...sources, unknown: metricLabels.unknown })}</select></label>
    <label>{tr("نوع الوحدة", "Unit interest")}<select name="unit" defaultValue={filters.unit}>
      {all}{options({ ...unitTypes, unknown: metricLabels.unknown })}</select></label>
    <label>{tr("المرحلة", "Stage")}<select name="stage" defaultValue={filters.stage}>
      {all}{options({ ...stages, review: reviewLabel })}</select></label>
    <label>{tr("نوع العمل", "Work type")}<select name="kind" defaultValue={filters.kind}>
      {all}{options(assessmentKinds)}</select></label>
    <label>{tr("حالة العمل", "Work state")}<select name="state" defaultValue={filters.state}>
      {all}{options(workStates)}</select></label>
    <div className="crm-filter-actions">
      <button className="button button-primary" type="submit">{tr("تطبيق الفلاتر", "Apply filters")}</button>
      <a className="text-cta" href={dashboard ? "/admin/dashboard" : "/admin/reports"}>{tr("إعادة ضبط", "Reset")}</a>
    </div>
  </>;
  return <>
    <header className="crm-report-heading" id="report-top">
      <h1>{title}</h1>
      {filters.valid && <p className="crm-report-period">{tr("الفترة بتوقيت القاهرة", "Reporting period in Cairo")} · {day(filters.from)} – {day(filters.to)}</p>}
      {filters.comparable && <p>{tr("بداية الفترة السابقة", "Previous period starts")} · {day(filters.previousFrom)}</p>}
      {filters.comparable && filters.partialDay && <p>{tr("الفترتان حتى الوقت المحلي نفسه في اليوم الأخير.", "Both periods use the same local cutoff on their final day.")}</p>}
      {printable && <p>{tr("أُعد في", "Generated")} · {formatCairoDateTime(new Date(filters.now), locale)}</p>}
      {printable && <dl>
        <dt>{tr("الموظف", "Staff member")}</dt><dd>{filters.staff
          ? data.people.find((person) => person.id === filters.staff)?.name ?? tr(...metricLabels.unknown)
          : tr("الكل", "All")}</dd>
        <dt>{tr("المصدر", "Source")}</dt><dd>{isKey(sources, filters.source) ? tr(...sources[filters.source])
          : filters.source ? tr(...metricLabels.unknown) : tr("الكل", "All")}</dd>
        <dt>{tr("نوع الوحدة", "Unit interest")}</dt><dd>{isKey(unitTypes, filters.unit) ? tr(...unitTypes[filters.unit])
          : filters.unit ? tr(...metricLabels.unknown) : tr("الكل", "All")}</dd>
        <dt>{tr("المرحلة", "Stage")}</dt><dd>{isKey(stages, filters.stage) ? tr(...stages[filters.stage])
          : filters.stage ? tr(...reviewLabel) : tr("الكل", "All")}</dd>
        <dt>{tr("نوع العمل", "Work type")}</dt><dd>{isKey(assessmentKinds, filters.kind)
          ? tr(...assessmentKinds[filters.kind]) : tr("الكل", "All")}</dd>
        <dt>{tr("حالة العمل", "Work state")}</dt><dd>{isKey(workStates, filters.state)
          ? tr(...workStates[filters.state]) : tr("الكل", "All")}</dd>
      </dl>}
      {printable && <button className="button button-primary crm-report-controls" type="button" onClick={() => window.print()}>{tr("طباعة", "Print")}</button>}
    </header>
    {!dashboard && !printable && <nav className="crm-report-jumps" aria-label={tr("أقسام التقرير", "Report sections")}>
      <a href="#report-section-targets">{tr("الأهداف", "Goals")}</a>
      {sections.map(([section, labels]) => <a key={section} href={`#report-section-${section}`}>{tr(...labels)}</a>)}
    </nav>}
    {!dashboard && filters.valid && <section className="crm-report-kpis" aria-label={tr("ملخص مؤشرات التقرير", "Report KPI summary")}>
      {reportKpis.map(({ section, key, label, row }) => {
        if (!row) return null;
        const failed = key === "failed" ? row : null;
        const pending = failed ? metric("notifications", "pending") : null;
        const previous = row.period && filters.comparable && row.previous !== null;
        return <article className="crm-report-kpi" data-metric={`${section}.${key}`} key={`${section}-${key}`}>
          <span className="crm-report-kpi-label">{tr(...label)}</span>
          <strong><bdi dir="ltr">{kpiValue(row)}</bdi></strong>
          {previous && <small>
            <span>{tr("السابق", "Previous")} <bdi dir="ltr">{kpiNumber.format(row.previous!)}</bdi></span>
            <span>{tr("الفرق", "Change")} <bdi dir="ltr">{(row.value ?? 0) - row.previous! > 0 ? "+" : ""}{kpiNumber.format((row.value ?? 0) - row.previous!)}</bdi></span>
          </small>}
          {pending && <small>{tr("قيد الانتظار", "Pending")} · <bdi dir="ltr">{kpiValue(pending)}</bdi></small>}
        </article>;
      })}
    </section>}
    {dashboard && filters.valid && <section className="crm-dashboard-kpis" aria-label={tr("ملخص مؤشرات العملاء", "Lead KPI summary")}>
      {dashboardKpis.map(({ section, key, href, row }) => {
        if (!row) return null;
        const content = <>
          <span>{reportLabel(row, tr)}</span>
          <small className="crm-kpi-definition">{row.period
            ? tr("خلال فترة التقرير", "Within reporting period")
            : section === "viewings" ? tr("مواعيد مفتوحة خلال ٧ أيام", "Open viewings within 7 days")
              : section === "tasks" ? tr("حالة العمل المفتوح الآن", "Current open-work status")
                : tr("الحالة الحالية", "Current state")}</small>
          <strong><bdi dir="ltr">{kpiNumber.format(row.value ?? 0)}</bdi></strong>
          {row.period && filters.comparable && row.previous !== null && <small>
            {tr("السابق", "Previous")} · <bdi dir="ltr">{kpiNumber.format(row.previous)}</bdi> · {tr("الفرق", "Change")} <bdi dir="ltr">{row.value !== null && row.value - row.previous > 0 ? "+" : ""}{kpiNumber.format(row.value !== null ? row.value - row.previous : 0)}</bdi>
          </small>}
          {href && <span className="crm-kpi-link-hint">{tr("عرض التفاصيل", "Open details")}</span>}
          {!href && <span className="crm-kpi-link-hint">{tr("لا ينطبق على نوع العمل الحالي", "Not applicable to the selected work type")}</span>}
        </>;
        return href ? <a className="crm-kpi-card" data-metric={`${section}.${key}`} key={`${section}-${key}`} href={href}>{content}</a>
          : <div className="crm-kpi-card" data-metric={`${section}.${key}`} key={`${section}-${key}`}>{content}</div>;
      })}
    </section>}
    {!printable && dashboard && <details className="crm-filter-panel" open={activeFilters > 0}>
      <summary>{tr("الفلاتر", "Filters")} <span>{activeFilters} {tr("نشطة", "active")}</span></summary>
      <form className="lead-filters crm-report-controls" action="/admin/dashboard">
        {filterFields}
      </form>
    </details>}
    {!printable && !dashboard && <details className="crm-filter-panel crm-report-filter" open={activeFilters > 0}>
      <summary>{tr("فلاتر التقرير", "Report filters")} <span>{activeFilters} {tr("نشطة", "active")}</span></summary>
      <form className="lead-filters crm-report-controls" action="/admin/reports">{filterFields}</form>
    </details>}
    {!filters.valid && <p role="alert">{tr("اختر فترة تصل إلى ٣٦٦ يومًا وتنتهي اليوم أو قبله.",
      "Choose a period of up to 366 days ending today or earlier.")}</p>}
    {filters.valid && !filters.comparable && <p role="status">{tr("المقارنة غير صالحة لهذه الفترة.", "Comparison is invalid for this period.")}</p>}
    {!printable && <nav className={`lead-toolbar-actions crm-report-controls${dashboard ? " crm-dashboard-actions" : ""}`} aria-label={tr("روابط العمل", "Work links")}>
      <a className="text-cta" href={"/admin/leads" + (personal ? "" : "?followUp=unassigned")}>
        {personal ? tr("عملائي", "My leads") : tr("العملاء بدون مسؤول", "Unassigned leads")}</a>
      <a className="text-cta" href={`/admin/work/${teamSuffix}tasks?due=today`}>{tr("مهام اليوم", "Today’s tasks")}</a>
      <a className="text-cta" href={`/admin/work/${teamSuffix}tasks?due=overdue`}>{tr("المهام المتأخرة", "Overdue tasks")}</a>
      <a className="text-cta" href={`/admin/work/${teamSuffix}calendar`}>{tr("التقويم", "Calendar")}</a>
      <a className="text-cta" href="/admin/work/reminders">{tr("تذكيراتي", "My reminders")}</a>
      {!personal && <a className="text-cta" href="/admin/reports">{tr("التقارير", "Reports")}</a>}
      {!personal && <><a className="text-cta" href="/admin/work/team-tasks?queue=inactive">{tr("عمل الموظفين غير النشطين", "Inactive-assignee work")}</a>
        <a className="text-cta" href="/admin/work/team-tasks?queue=review">{tr("مراجعة العمل", "Work requiring review")}</a></>}
      {role === "owner" && filters.valid && <>
        <a className="text-cta" href={`/api/admin/reports/export?${query}`}>{tr("تنزيل CSV", "Download CSV")}</a>
        <a className="text-cta" href={`/admin/reports?${query}&print=1`}>{tr("تقرير للطباعة", "Printable report")}</a>
      </>}
    </nav>}
    {dashboard && <section className="crm-report-section" aria-labelledby="report-schedule">
      <h2 id="report-schedule">{tr("المواعيد القادمة خلال ٧ أيام", "Upcoming schedule within 7 days")}</h2>
      {data.schedule.length === 0 ? <p>{tr("لا توجد مواعيد في النطاق.", "No scheduled items in scope.")}</p> :
        <ul>{data.schedule.map((item) => <li key={item.id}>
          <a href={`/admin/leads/${item.lead}`}><bdi>{item.title}</bdi></a> · {tr(...assessmentKinds[item.kind])} ·{" "}
          <time dateTime={item.starts}>{formatCairoDateTime(new Date(item.starts), locale)}</time>
        </li>)}</ul>}
    </section>}
    {reminders && <section className="crm-report-section" aria-labelledby="report-reminders">
      <h2 id="report-reminders">{tr("تذكيراتي غير المقروءة", "My unread reminders")} · {number.format(reminders.unread)}</h2>
      <ul>{reminders.records.map((item) => <li key={item.id}>
        <a href={`/admin/leads/${item.leadId}`}><bdi>{item.title}</bdi></a> ·{" "}
        <time dateTime={item.starts}>{formatCairoDateTime(new Date(item.starts), locale)}</time>
      </li>)}</ul>
    </section>}
    <section className="crm-report-section crm-report-card" aria-labelledby="report-heading-targets" id="report-section-targets">
      <h2 id="report-heading-targets">{tr("التقدم نحو الأهداف", "Target progress")}</h2>
      {targets.length === 0 ? <p>{tr("لا توجد أهداف نشطة في الفترة الحالية.", "No currently effective active targets.")}</p> :
        <>
          <p>{tr("التقدم في دورة القياس الحالية. يُعرض حتى ١٠٠ هدف.", "Progress in the current measurement cycle. Shows up to 100 targets.")}</p>
          <ul className="crm-operation-list">{targets.map((target) => {
            const meets = target.actual !== null && (target.direction === "maximum"
              ? target.actual <= target.goal : target.actual >= target.goal);
            return <li key={target.id} data-target-id={target.id}>
              {tr(...targetMetrics[target.metric])} · <bdi>{target.staff ?? tr("الفريق", "Team")}</bdi> ·{" "}
              {tr(...targetPeriods[target.cadence])} · <bdi>{day(target.cycleFrom)} – {day(target.cycleTo)}</bdi> ·{" "}
              {target.actual === null ? value(null) : targetNumber.format(target.actual)} / {number.format(target.goal)} · {tr(...targetDirections[target.direction])} ·{" "}
              {target.actual === null ? tr("بيانات غير كافية", "Insufficient data")
                : meets ? tr("ضمن الحد حاليًا", "Currently meets threshold") : tr("خارج الحد حاليًا", "Currently outside threshold")}
            </li>;
          })}</ul>
        </>}
      {role === "owner" && !printable && <a className="text-cta" href="/admin/targets">{tr("إدارة الأهداف", "Manage targets")}</a>}
    </section>
    {sections.map(([section, labels]) => {
      const rows = data.rows.filter((row) => row.section === section);
      const comparison = rows.some((row) => row.period) && filters.comparable;
      const chart = section === "pipeline" || section === "sources";
      const zeroOnly = rows.length === 0 || rows.every((row) => row.value === null || row.value === 0);
      const staffNames = [...new Set(rows.map((row) => row.label).filter((name): name is string => Boolean(name)))];
      const body = <>
        {section === "staff" && <p>{tr("يعرض حتى ١٠٠ حساب.", "Shows up to 100 accounts.")}</p>}
        {section === "notifications" && <p>{tr("حالة قائمة المعالجة الآن على مستوى النظام.", "Current system-wide processing queue.")}</p>}
        {section === "activity" && <p>{tr("تُقاس أوقات التواصل للعملاء المستلمين خلال الفترة حتى نهايتها من الأنشطة المسجلة.",
          "Contact times use recorded activities through the end of each receipt period.")}</p>}
        {!rows.length ? <p>{tr("لا توجد سجلات مطابقة.", "No matching records.")}</p>
          : dashboard && chart ? <ReportChart rows={rows} comparable={comparison} compact />
          : dashboard && section === "staff" ? <div className="crm-report-table crm-staff-table" role="region" tabIndex={0} aria-label={tr(...labels)}>
            <table><thead><tr><th scope="col">{tr("الموظف", "Employee")}</th>
              {[["total", "الاستفسارات", "Leads"], ["calls", "المكالمات", "Calls"], ["contacts", "تواصل ناجح", "Successful contacts"],
                ["viewings_completed", "المعاينات المكتملة", "Completed viewings"], ["tasks_completed", "المهام المكتملة", "Completed tasks"]].map(([key, ar, en]) =>
                <th scope="col" key={key}>{tr(ar, en)}</th>)}</tr></thead>
              <tbody>{staffNames.map((name) => <tr key={name}><th scope="row"><bdi>{name}</bdi></th>
                {["total", "calls", "contacts", "viewings_completed", "tasks_completed"].map((key) => {
                  const row = rows.find((item) => item.label === name && item.key === key);
                  return <td key={key}>{value(row?.value ?? 0)}</td>;
                })}</tr>)}</tbody></table>
          </div>
          : dashboard && zeroOnly ? <p>{tr("لا توجد أنشطة مسجلة في هذه الفئة خلال الفترة المحددة.",
            "No recorded activity in this category for the selected period.")}</p>
          : <div className="crm-report-table" role="region" tabIndex={0} aria-label={tr(...labels)}>
            <table>
              <thead><tr><th scope="col">{tr("المقياس", "Metric")}</th><th scope="col">{tr("القيمة", "Value")}</th>
                {comparison && <th scope="col">{tr("الفترة السابقة", "Previous period")}</th>}</tr></thead>
              <tbody>{rows.map((row, index) => <tr key={`${row.key}-${index}`} data-metric={`${section}.${row.key}`}>
                <th scope="row">{row.label && <><bdi>{row.label}</bdi> · </>}{reportLabel(row, tr)}</th>
                <td>{value(row.value)}</td>
                {comparison && <td>{row.period ? value(row.previous) : "—"}</td>}
              </tr>)}</tbody>
            </table>
          </div>}
      </>;
      if (dashboard) return <details key={section} className={`crm-report-section crm-dashboard-detail${zeroOnly ? " is-empty" : ""}`}
        open={!zeroOnly && (section === "pipeline" || section === "sources")}>
        <summary><span>{tr(...labels)}</span>{zeroOnly && <small>{tr("لا توجد سجلات مطابقة", "No matching records")}</small>}</summary>
        {body}
      </details>;
      const visibleRows = rows.filter((row) => !zeroMetric(row));
      const zeroRows = rows.filter(zeroMetric);
      const chartRows = rows.filter((row) => (row.value ?? 0) > 0 || (comparison && (row.previous ?? 0) > 0));
      if (section === "staff") {
        const staffKeys = ["total", "open_work", "activities", "calls", "contacts", "tasks_completed", "viewings_completed"];
        const staffLabels = staffKeys.map((key) => {
          const row = rows.find((item) => item.key === key);
          return row ? reportLabel(row, tr) : "";
        });
        return <section key={section} className="crm-report-section crm-report-card" aria-labelledby={`report-heading-${section}`} id={`report-section-${section}`}>
          <div className="crm-report-section-heading"><div><p>{tr("الفريق", "Team")}</p><h2 id={`report-heading-${section}`}>{tr(...labels)}</h2></div>
            <span><bdi dir="ltr">{kpiNumber.format(staffNames.length)}</bdi>{" "}{tr("موظف", "employees")}</span></div>
          <p>{tr("يعرض حتى ١٠٠ حساب. الأرقام مطابقة للفلاتر الحالية.", "Shows up to 100 accounts. Values use the current filters.")}</p>
          {staffNames.length === 0 ? <p className="crm-report-empty">{tr("لا توجد حسابات مطابقة.", "No matching staff accounts.")}</p> :
            <div className="crm-report-staff-list">
              <div className="crm-report-staff-head" aria-hidden="true">
                <span>{tr("الموظف", "Employee")}</span>
                {staffKeys.map((key, index) => <span key={key}>{staffLabels[index]}</span>)}
              </div>
              {staffNames.map((name) => {
              const staffMetrics = rows.filter((row) => row.label === name);
              return <article className="crm-report-staff-row" key={name}>
                <h3><bdi>{name}</bdi></h3>
                <dl>{staffKeys.map((key) => {
                  const row = staffMetrics.find((item) => item.key === key);
                  if (!row) return null;
                  return <div className={zeroMetric(row) ? "is-zero" : undefined} data-metric={`staff.${key}`} key={key}>
                    <dt>{reportLabel(row, tr)}</dt><dd><bdi dir="ltr">{kpiValue(row)}</bdi>
                      {row.period && filters.comparable && row.previous !== null && <small><span>{tr("السابق", "Previous")} <bdi dir="ltr">{kpiNumber.format(row.previous)}</bdi></span></small>}</dd>
                  </div>;
                })}</dl>
              </article>;
              })}</div>}
        </section>;
      }
      return <section key={section} className="crm-report-section crm-report-card" aria-labelledby={`report-heading-${section}`} id={`report-section-${section}`}>
        <div className="crm-report-section-heading"><div><p>{tr("التقرير", "Report")}</p><h2 id={`report-heading-${section}`}>{tr(...labels)}</h2></div>
          <span><bdi dir="ltr">{kpiNumber.format(visibleRows.length)}</bdi>{" "}{tr("مقياس ظاهر", "visible metrics")}</span></div>
        {section === "notifications" && <p>{tr("حالة قائمة المعالجة الآن على مستوى النظام.", "Current system-wide processing queue.")}</p>}
        {section === "activity" && <p>{tr("تُقاس أوقات التواصل للعملاء المستلمين خلال الفترة حتى نهايتها من الأنشطة المسجلة.",
          "Contact times use recorded activities through the end of each receipt period.")}</p>}
        {chart && !printable && chartRows.length > 0 && <ReportChart rows={chartRows} comparable={comparison} />}
        {section === "pipeline" || section === "sources" ? null : visibleRows.length === 0 && <p className="crm-report-empty">{tr("لا توجد قيم غير صفرية ضمن هذه الفلاتر.", "No nonzero values match these filters.")}</p>}
        {visibleRows.length > 0 && <div className="crm-report-table" role="region" tabIndex={0} aria-label={tr(...labels)}>
          <table className={comparison ? "has-comparison" : undefined}>
            <thead><tr><th scope="col">{tr("المقياس", "Metric")}</th><th scope="col">{tr("القيمة", "Value")}</th>
              {comparison && <th scope="col">{tr("الفترة السابقة", "Previous period")}</th>}</tr></thead>
            <tbody>{visibleRows.map((row, index) => <tr key={`${row.key}-${index}`} data-metric={`${section}.${row.key}`}>
              <th scope="row">{row.label && <><bdi>{row.label}</bdi> · </>}{reportLabel(row, tr)}</th>
              <td><bdi dir="ltr">{value(row.value)}</bdi></td>
              {comparison && <td>{row.period ? <bdi dir="ltr">{value(row.previous)}</bdi> : "—"}</td>}
            </tr>)}</tbody>
          </table>
        </div>}
        {zeroRows.length > 0 && <details className="crm-report-zero" open={printable}>
          <summary>{tr("إظهار المقاييس الصفرية", "Show all zero metrics")} · {zeroRows.length}</summary>
          <div className="crm-report-table" role="region" tabIndex={0} aria-label={tr("المقاييس الصفرية", "Zero metrics")}>
            <table className={comparison ? "has-comparison" : undefined}><thead><tr><th scope="col">{tr("المقياس", "Metric")}</th><th scope="col">{tr("القيمة", "Value")}</th>
              {comparison && <th scope="col">{tr("الفترة السابقة", "Previous period")}</th>}</tr></thead>
              <tbody>{zeroRows.map((row, index) => <tr key={`${row.key}-${index}`} data-metric={`${section}.${row.key}`}>
                <th scope="row">{row.label && <><bdi>{row.label}</bdi> · </>}{reportLabel(row, tr)}</th>
                <td><bdi dir="ltr">{value(row.value)}</bdi></td>
                {comparison && <td>{row.period ? <bdi dir="ltr">{value(row.previous)}</bdi> : "—"}</td>}
              </tr>)}</tbody></table>
          </div>
        </details>}
      </section>;
    })}
  </>;
}
