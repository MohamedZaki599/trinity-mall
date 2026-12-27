"use client";

/* eslint-disable @next/next/no-html-link-for-pages -- Protected CRM navigation requests fresh document authorization. */

import { deleteLead, removeDemoLeads, updateLeadFollowUp } from "@/app/actions/admin";
import { restore } from "@/app/actions/pipeline";
import { StatusSelect } from "@/components/admin/status-select";
import type { EnquiryCategory } from "@/db/schema";
import { useLanguage } from "@/components/language-provider";
import type { LeadRow, PipelineFilters, readPipeline } from "@/db/pipeline-reads";
import type { CrmRole } from "@/db/schema";
import { formatCairoDate, formatCairoDateTime, formatCairoDateTimeInput } from "@/lib/datetime/cairo";
import { stages, stageKeys, sources, unitTypes, reviewLabel, isKey, type PipelineStage } from "@/lib/leads/pipeline";

const requestTypes: Record<EnquiryCategory, [string, string]> = {
  buy: ["شراء / امتلاك", "Buy / own"],
  lease: ["تأجير", "Lease"],
  corporate: ["شراكة مؤسسية", "Corporate partnership"],
  general: ["استفسار عام", "General enquiry"],
} as const;
import { useActionState, useEffect, useState } from "react";

type StaffChoice = { id: string; name: string };
type Dataset = Awaited<ReturnType<typeof readPipeline>>;

export function LeadDashboard({ data, filters, role }: { data: Dataset; filters: PipelineFilters; role: CrmRole }) {
  const { tr, locale } = useLanguage();
  const { leads, counts, total, pages, columnSize, assignees, notifications, hasDemo } = data;
  const kanban = filters.view === "kanban";
  const [moved, setMoved] = useState<string | null>(null);
  const management = role !== "representative";
  const columns: PipelineStage[] = [...stageKeys];
  if (counts.review || filters.status === "review") columns.push("review");
  const stageLabel = (stage: PipelineStage) => tr(...(stage === "review" ? reviewLabel : stages[stage]));
  const notificationCount = (...states: string[]) =>
    notifications?.reduce((sum, entry) => states.includes(entry.status) ? sum + entry.value : sum, 0);

  useEffect(() => {
    const secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `trinity-crm-view=${filters.view}; Path=/admin/leads; Max-Age=2592000; SameSite=Lax${secure}`;
  }, [filters.view]);
  useEffect(() => {
    if (moved) (document.getElementById(`crm-card-${moved}`) ?? document.getElementById("crm-desk-title"))?.focus();
  }, [moved, leads]);

  function href(changes: Partial<PipelineFilters>) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...filters, ...changes })) {
      if (value && !(typeof value === "number" && value === 1)) params.set(key, String(value));
    }
    return `/admin/leads?${params}`;
  }

  return (
    <>
      <section className="dashboard-hero">
        <h1 id="crm-desk-title" tabIndex={-1}>{tr("إدارة الاستفسارات", "Lead desk")}</h1>
        <div className="lead-meter"><span>{total}</span><p>{tr("إجمالي الاستفسارات", "total enquiries")}</p></div>
      </section>
      {notifications && <p>
        {tr("الإشعارات قيد المعالجة", "Notifications queued or processing")}{" "}
        {notificationCount("pending", "retrying", "processing")} ·{" "}
        {tr("إشعارات تحتاج إلى مراجعة", "Notifications requiring review")}{" "}
        {notificationCount("failed", "uncertain")}
      </p>}
      <nav className="lead-toolbar-actions crm-views" aria-label={tr("عرض الاستفسارات", "Lead view")}>
        <a className="text-cta" aria-current={!kanban ? "page" : undefined}
          href={href({ view: "table", page: 1, column: "", cardPage: 1 })}>{tr("الجدول", "Table View")}</a>
        <a className="text-cta" aria-current={kanban ? "page" : undefined}
          href={href({ view: "kanban", page: 1, column: "", cardPage: 1 })}>{tr("لوحة المراحل", "Kanban View")}</a>
        <a className="button button-outline" href="/admin/leads/new">{tr("إضافة استفسار", "New lead")}</a>
        {role === "owner" && <a className="text-cta" href="/api/admin/export">{tr("تصدير CSV", "Export CSV")}</a>}
      </nav>
      <form method="get" className="lead-filters">
        <input type="hidden" name="view" value={filters.view} />
        <label>{tr("ابحث", "Search")}
          <input name="q" maxLength={80} defaultValue={filters.q} placeholder={tr("اسم، هاتف، بريد", "Name, phone or email")} />
        </label>
        <label>{tr("المرحلة", "Stage")}
          <select name="status" defaultValue={filters.status}>
            <option value="">{tr("كل المراحل", "All stages")}</option>
            {[...stageKeys, "review" as const].map((stage) => <option key={stage} value={stage}>{stageLabel(stage)}</option>)}
          </select>
        </label>
        <label>{tr("موعد المتابعة", "Follow-up")}
          <select name="followUp" defaultValue={filters.followUp}>
            <option value="">{tr("كل المواعيد", "All follow-ups")}</option>
            <option value="missing">{tr("لا توجد متابعة مستقبلية", "No future follow-up")}</option>
            <option value="overdue">{tr("المتأخرة", "Overdue")}</option>
            {management && <option value="unassigned">{tr("بدون مسؤول", "Unassigned")}</option>}
            {management && <option value="inactive">{tr("مسؤول غير نشط", "Inactive assignee")}</option>}
          </select>
        </label>
        <label>{tr("المصدر", "Source")}
          <select name="source" defaultValue={filters.source}>
            <option value="">{tr("كل المصادر", "All sources")}</option>
            <option value="unknown">{tr("غير محدد", "Unknown")}</option>
            {Object.entries(sources).map(([key, label]) => <option key={key} value={key}>{tr(...label)}</option>)}
          </select>
        </label>
        <label>{tr("نوع الوحدة", "Unit interest")}
          <select name="unit" defaultValue={filters.unit}>
            <option value="">{tr("كل الأنواع", "All types")}</option>
            <option value="unknown">{tr("غير محدد", "Unknown")}</option>
            {Object.entries(unitTypes).map(([key, label]) => <option key={key} value={key}>{tr(...label)}</option>)}
          </select>
        </label>
        {management && <>
          <label>{tr("مسؤول الاستفسار", "Assigned staff")}
            <select name="assignee" defaultValue={filters.assignee}>
              <option value="">{tr("الكل", "All")}</option>
              {assignees.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <label>{tr("الأرشيف", "Archive filter")}
            <select name="archive" defaultValue={filters.archive}>
              <option value="">{tr("النشطة", "Active")}</option>
              <option value="archived">{tr("المؤرشفة", "Archived")}</option>
            </select>
          </label>
        </>}
        <label>{tr("تاريخ الإنشاء من", "Created from")}<input name="from" type="date" defaultValue={filters.from} /></label>
        <label>{tr("تاريخ الإنشاء إلى", "Created through")}<input name="to" type="date" defaultValue={filters.to} /></label>
        <label>{tr("الترتيب", "Sort")}
          <select name="sort" defaultValue={filters.sort}>
            <option value="">{tr("الأحدث أولًا", "Newest first")}</option>
            <option value="oldest">{tr("الأقدم أولًا", "Oldest first")}</option>
          </select>
        </label>
        <button className="button button-outline" type="submit">{tr("تطبيق", "Apply")}</button>
        <a className="text-cta" href={`/admin/leads?view=${filters.view}`}>{tr("إعادة ضبط", "Reset")}</a>
      </form>
      {hasDemo && !filters.archive && (
        <div className="demo-banner">
          <p>{tr("توجد صفوف تجريبية مميزة بشارة Demo.", "Demo rows are present and labelled with a Demo badge.")}</p>
          {role === "owner" && <form action={removeDemoLeads}>
            <button className="text-cta" type="submit">{tr("إزالة البيانات التجريبية", "Remove demo rows")}</button>
          </form>}
        </div>
      )}
      {kanban ? (
        <>
        <p className="crm-stage-feedback" role="status">{moved ? tr("تم حفظ المرحلة.", "Stage saved.") : ""}</p>
        <div className="crm-kanban">
          {columns.map((stage) => {
            const page = filters.column === stage ? filters.cardPage : 1;
            const count = counts[stage] ?? 0;
            const cards = leads.filter((lead) => lead.status === stage);
            return (
              <section key={stage} className="crm-column" aria-label={stageLabel(stage)}>
                <h2>{stageLabel(stage)} · {count}</h2>
                {stage === "reserved" || stage === "won" ? <p>{tr("التأكيد مؤجل", "Confirmation deferred")}</p>
                  : cards.length === 0 ? <p>{tr("لا توجد سجلات في هذه الصفحة", "No leads on this page")}</p> : null}
                {cards.map((lead) => (
                  <article key={lead.id} className="crm-card">
                    <LeadLink lead={lead} card />
                    <p>{lead.unitType ? tr(...unitTypes[lead.unitType]) : tr("نوع الوحدة غير محدد", "Unit type unspecified")}</p>
                    <p><bdi>{lead.assignedName || tr("بدون مسؤول", "Unassigned")}</bdi></p>
                    {lead.nextFollowUpAt && <p><bdi>{formatCairoDateTime(new Date(lead.nextFollowUpAt), locale)}</bdi></p>}
                    {!lead.archived && <StatusSelect id={lead.id} role={role} stage={lead.status} version={lead.version}
                      onSaved={() => setMoved(lead.id)} />}
                  </article>
                ))}
                <nav className="pagination" aria-label={stageLabel(stage)}>
                  {page > 1 && <a href={href({ column: stage, cardPage: page - 1 })}>{tr("السابق", "Previous")}</a>}
                  {page * columnSize < count && page < 10000 && <a href={href({ column: stage, cardPage: page + 1 })}>{tr("التالي", "Next")}</a>}
                </nav>
              </section>
            );
          })}
        </div>
        </>
      ) : (
        <>
          {!leads.length ? <p className="empty-state">{tr("لا توجد استفسارات مطابقة.", "No matching enquiries.")}</p> : (
            <div className="lead-table-wrap" tabIndex={0} role="region" aria-label={tr("جدول الاستفسارات", "Lead table")}>
              <table>
                <thead><tr>
                  <th scope="col">{tr("العميل والهاتف", "Customer and phone")}</th>
                  <th scope="col">{tr("نوع الطلب", "Request type")}</th>
                  <th scope="col">{tr("نوع الوحدة", "Unit type")}</th>
                  <th scope="col">{tr("المصدر", "Source")}</th>
                  <th scope="col">{tr("المرحلة", "Stage")}</th>
                  <th scope="col">{tr("المسؤول وموعد المتابعة", "Owner & next follow-up")}</th>
                  <th scope="col">{tr("تاريخ الإنشاء", "Created")}</th>
                  <th scope="col">{tr("الإجراءات", "Actions")}</th>
                </tr></thead>
                <tbody>
                  {leads.map((lead) => (
                    <tr key={lead.id} className={lead.isOverdue ? "lead-overdue" : undefined}>
                      <td data-label={tr("العميل والهاتف", "Customer and phone")}><LeadLink lead={lead} /><span><bdi dir="ltr">{lead.phone}</bdi></span></td>
                      <td data-label={tr("نوع الطلب", "Request type")}>{lead.category in requestTypes
                        ? tr(...requestTypes[lead.category as EnquiryCategory]) : tr("استفسار", "Enquiry")}</td>
                      <td data-label={tr("نوع الوحدة", "Unit type")}>{lead.unitType ? tr(...unitTypes[lead.unitType]) : "—"}</td>
                      <td data-label={tr("المصدر", "Source")}>{isKey(sources, lead.source) ? tr(...sources[lead.source]) : <bdi>{lead.source}</bdi>}</td>
                      <td data-label={tr("المرحلة", "Stage")}>{lead.archived ? stageLabel(lead.status)
                        : <StatusSelect id={lead.id} stage={lead.status} version={lead.version} role={role} />}</td>
                      <td data-label={tr("المسؤول وموعد المتابعة", "Owner & next follow-up")}>
                        <LeadFollowUp lead={lead} />
                        {!lead.archived && <FollowUpEditor lead={lead} assignees={management ? assignees : null} />}
                      </td>
                      <td data-label={tr("تاريخ الإنشاء", "Created")}><bdi>{formatCairoDate(new Date(lead.createdAt))}</bdi></td>
                      <td data-label={tr("الإجراءات", "Actions")}>
                        <div className="lead-contact-actions" aria-label={tr("التواصل مع العميل", "Contact this customer")}>
                          <a href={`tel:${lead.phone}`} aria-label={tr(`اتصال بـ ${lead.name}`, `Call ${lead.name}`)}>{tr("اتصال", "Call")}</a>
                          <a href={`https://wa.me/${lead.phone.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer"
                            aria-label={tr(`واتساب ${lead.name}`, `WhatsApp ${lead.name}`)}>{tr("واتساب", "WhatsApp")}</a>
                          <a href={`/admin/leads/${lead.id}`}>{tr("التفاصيل", "Details")}</a>
                        </div>
                        {management && <ArchiveControl lead={lead} />}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {(pages > 1 || filters.page > 1) && <nav className="pagination" aria-label={tr("ترقيم الصفحات", "Pagination")}>
            {filters.page > 1 && <a href={href({ page: Math.min(pages, filters.page - 1) })}>{tr("السابق", "Previous")}</a>}
            <span>{filters.page} / {pages}</span>
            {filters.page < pages && <a href={href({ page: filters.page + 1 })}>{tr("التالي", "Next")}</a>}
          </nav>}
        </>
      )}
    </>
  );
}

function LeadLink({ lead, card }: { lead: LeadRow; card?: boolean }) {
  return <strong><a id={card ? `crm-card-${lead.id}` : undefined} href={`/admin/leads/${lead.id}`}>
    <bdi>{lead.name}</bdi></a>{lead.isDemo && <em className="demo-badge">Demo</em>}</strong>;
}

export function LeadFollowUp({ lead }: { lead: LeadRow }) {
  const { tr, locale } = useLanguage();
  const followUpKind = lead.taskFollowUpAt
    ? tr("مهمة متابعة مجدولة", "Scheduled follow-up task")
    : lead.legacyFollowUpAt ? tr("موعد متابعة قديم", "Legacy follow-up date") : tr("لا توجد متابعة قادمة", "No future follow-up");
  return <div className="lead-follow-up-summary">
    <strong><bdi>{lead.assignedName || tr("بدون مسؤول", "Unassigned")}</bdi></strong>
    {lead.assignedActive === false && <span>{tr("حساب غير نشط", "Inactive account")}</span>}
    {lead.legacyAssignment && <span>{tr("التعيين السابق", "Legacy assignment")} · <bdi>{lead.legacyAssignment}</bdi></span>}
    <span>{followUpKind} · {lead.nextFollowUpAt ? formatCairoDateTime(new Date(lead.nextFollowUpAt), locale) : tr("لا يوجد موعد", "No date set")}
      {" · "}{tr("بتوقيت القاهرة", "Cairo time")}</span>
    {lead.isOverdue && <em className="overdue-badge">{lead.taskFollowUpAt
      ? tr("مهمة متأخرة", "Overdue task") : tr("موعد قديم متأخر", "Past legacy date")}</em>}
  </div>;
}

export function ArchiveControl({ lead }: { lead: LeadRow }) {
  const { tr } = useLanguage();
  const [state, action, pending] = useActionState(restore, { result: "idle" });
  if (lead.archived) return <form action={action}>
    <input type="hidden" name="id" value={lead.id} />
    <button className="button button-outline" disabled={pending}>{tr("استعادة", "Restore")}</button>
    {state.result !== "idle" && state.result !== "saved" && <span role="alert">{tr("تعذّرت الاستعادة.", "Unable to restore.")}</span>}
  </form>;
  return <form action={deleteLead} onSubmit={(event) => {
    if (!window.confirm(tr("أرشفة هذا الاستفسار وتعليق مهامه ومعايناته المفتوحة؟",
      "Archive this enquiry and suspend its open tasks and viewings?"))) event.preventDefault();
  }}>
    <input type="hidden" name="id" value={lead.id} />
    <button className="row-delete" type="submit">{tr("أرشفة", "Archive")}</button>
  </form>;
}

export function FollowUpEditor({ lead, assignees }: { lead: LeadRow; assignees: StaffChoice[] | null }) {
  const { tr } = useLanguage();
  const originalDate = formatCairoDateTimeInput(lead.legacyFollowUpAt ? new Date(lead.legacyFollowUpAt) : null);
  const [state, formAction, pending] = useActionState(updateLeadFollowUp, {
    status: "idle",
  });

  const errorMessage =
    state.status === "error"
      ? {
          unauthorized: tr("انتهت صلاحية الجلسة. سجّل الدخول مجددًا.", "Your session expired. Sign in again."),
          forbidden: tr("لا تملك صلاحية تعيين الاستفسار.", "You don’t have permission to assign this enquiry."),
          invalid: tr("تحقق من المسؤول والموعد.", "Check the assignee and date."),
          not_found: tr("لم يعد هذا الاستفسار متاحًا.", "This enquiry is no longer available."),
          server: tr("تعذّر حفظ المتابعة. حاول مرة أخرى.", "Could not save follow-up. Please try again."),
        }[state.error ?? "invalid"]
      : null;

  return (
    <form action={formAction} className="lead-follow-up-editor">
      <input type="hidden" name="id" value={lead.id} />
      <input type="hidden" name="originalNextFollowUpAt" value={originalDate} />
      {assignees && <>
        <input type="hidden" name="originalAssignedUserId" value={lead.assignedUserId ?? ""} />
        <label>
          {tr("المسؤول", "Owner")}
          <select name="assignedUserId" defaultValue={lead.assignedUserId ?? ""}>
            <option value="">{tr("بدون مسؤول", "Unassigned")}</option>
            {lead.assignedUserId && lead.assignedActive === false && (
              <option value={lead.assignedUserId}>{lead.assignedName} · {tr("غير نشط", "Inactive")}</option>
            )}
            {assignees.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <small>{tr("عند تغيير المسؤول، راجع المهام والمعاينات المفتوحة وأعد تعيين ما يلزم.",
          "After changing the lead owner, review open tasks and viewings and reassign work as needed.")}</small>
      </>}
      <label>
        {tr("الموعد القادم", "Next follow-up")}
        <input
          name="nextFollowUpAt"
          type="datetime-local"
          defaultValue={originalDate}
        />
      </label>
      <small>{tr("موعد المتابعة السابق يُعرض عند عدم وجود مهمة متابعة مفتوحة.",
        "This legacy date is displayed when there is no eligible open follow-up task.")}</small>
      <button className="button button-outline" type="submit" disabled={pending}>
        {pending ? tr("جارٍ الحفظ…", "Saving…") : tr("حفظ المتابعة", "Save follow-up")}
      </button>
      {errorMessage ? (
        <span className="follow-up-message" role="alert">
          {errorMessage}
          {state.error === "unauthorized" && (
            <> <a href="/admin/login">{tr("تسجيل الدخول", "Sign in")}</a></>
          )}
        </span>
      ) : state.status === "success" ? (
        <span className="follow-up-message" role="status">
          {tr("تم حفظ المتابعة.", "Follow-up saved.")}
        </span>
      ) : null}
    </form>
  );
}
