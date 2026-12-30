"use client";

/* eslint-disable @next/next/no-html-link-for-pages -- Protected CRM navigation requests fresh document authorization. */

import { useLanguage } from "@/components/language-provider";
import { StatusSelect } from "@/components/admin/status-select";
import { ArchiveControl, FollowUpEditor, LeadFollowUp } from "@/components/lead-dashboard";
import { DuplicateNotice, LeadCustomerForm } from "@/components/admin/lead-customer";
import type { LeadDetail as Detail } from "@/db/pipeline-reads";
import type { CrmRole } from "@/db/schema";
import { formatCairoDateTime } from "@/lib/datetime/cairo";
import { destinations, isKey, lossReasons, reviewLabel, sources, stages, timeframes, unitTypes, type Labels } from "@/lib/leads/pipeline";

const auditLabels: Record<string, Labels> = {
  "enquiry.created": ["استلام الاستفسار", "Enquiry received"],
  "enquiry.manual_created": ["إدخال يدوي", "Manually created"],
  "enquiry.status_changed": ["تغيير المرحلة", "Stage changed"],
  "enquiry.follow_up_changed": ["تغيير المسؤول أو المتابعة", "Assignment or follow-up changed"],
  "enquiry.deleted": ["أرشفة", "Archived"],
  "enquiry.restored": ["استعادة", "Restored"],
  "enquiry.customer_edited": ["تعديل بيانات العميل أو التأهيل", "Customer or qualification edited"],
};
const legacyLabels: Record<string, Labels> = {
  closed: ["مغلق", "Closed"],
  visit_scheduled: ["زيارة محددة", "Visit scheduled"],
};
const intentLabels: Record<string, Labels> = {
  buy: ["شراء", "Buy"],
  rent: ["تأجير", "Rent"],
  corporate: ["مؤسسي", "Corporate"],
  general: ["عام", "General"],
};

export function LeadDetail({ lead, role, staff, page }: {
  lead: Detail; role: CrmRole; staff: { id: string; name: string }[] | null; page: number;
}) {
  const { tr, locale } = useLanguage();
  const stageText = (value: string | null) => {
    if (value && isKey(stages, value)) return tr(...stages[value]);
    return value && isKey(legacyLabels, value) ? tr(...legacyLabels[value]) : value;
  };
  const date = (value: string | null) => value ? formatCairoDateTime(new Date(value), locale) : "—";
  const phoneDigits = lead.phone.replace(/\D/g, "");
  return (
    <>
      <header className="crm-lead-summary">
        <a className="text-cta crm-lead-back" href="/admin/leads">{tr("العودة إلى الاستفسارات", "Back to enquiries")}</a>
        <div className="crm-lead-summary-main">
          <div><h1><bdi>{lead.name}</bdi></h1><p><bdi dir="ltr">{lead.phone}</bdi></p></div>
          <div className="crm-lead-contact-actions">
            <a className="button button-outline" href={`tel:${lead.phone}`}>{tr("اتصال", "Call")}</a>
            {phoneDigits && <a className="button button-outline" href={`https://wa.me/${phoneDigits}`}>{tr("واتساب", "WhatsApp")}</a>}
          </div>
        </div>
        <div className="crm-lead-summary-facts">
          <span className="crm-stage-badge">{tr("المرحلة", "Stage")} · <bdi>{lead.status === "review" ? tr(...reviewLabel) : stageText(lead.status)}</bdi></span>
          <span>{tr("المسؤول", "Assignee")} · <bdi>{lead.assignedName || tr("بدون مسؤول", "Unassigned")}</bdi></span>
          <span>{tr("المصدر", "Source")} · {isKey(sources, lead.source) ? tr(...sources[lead.source]) : <bdi>{lead.source}</bdi>}</span>
          <span className={lead.isOverdue ? "crm-next-follow-up is-overdue" : "crm-next-follow-up"}>
            {tr("المتابعة القادمة", "Next follow-up")} · {lead.nextFollowUpAt ? date(lead.nextFollowUpAt) : tr("لا يوجد موعد", "No date set")}
            {lead.isOverdue && <b>{tr("متأخرة", "Overdue")}</b>}
          </span>
        </div>
        {lead.archived && <p className="crm-archived-banner" role="status">{tr("استفسار مؤرشف", "Archived enquiry")}</p>}
        {lead.duplicate && <div className="crm-duplicate-alert"><strong>{tr("تنبيه: رقم مكرر محتمل", "Warning: possible duplicate phone")}</strong><DuplicateNotice /></div>}
      </header>
      <aside className="crm-lead-facts">
        <section className="crm-customer-facts">
          <h2>{tr("بيانات العميل", "Customer details")}</h2>
          <dl>
            <dt>{tr("نوع الوحدة المطلوبة", "Requested unit type")}</dt><dd>{lead.unitType ? tr(...unitTypes[lead.unitType]) : "—"}</dd>
            <dt>{tr("الإطار الزمني للشراء", "Purchase timeframe")}</dt>
            <dd>{lead.timeframe && isKey(timeframes, lead.timeframe) ? tr(...timeframes[lead.timeframe]) : "—"}</dd>
          </dl>
          <details className="crm-more-facts">
            <summary>{tr("المزيد من التفاصيل", "More details")}</summary>
            <dl>
              <dt>{tr("البريد الإلكتروني", "Email")}</dt><dd><bdi>{lead.email ?? "—"}</bdi></dd>
              <dt>{tr("المساحة المطلوبة", "Requested area")}</dt><dd>{lead.area ? `${lead.area} m²` : "—"}</dd>
              <dt>{tr("ميزانية العميل التقديرية", "Customer-estimated budget")}</dt>
              <dd>{lead.budget ? new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-EG", { style: "currency", currency: "EGP" }).format(Number(lead.budget)) : "—"}</dd>
              <dt>{tr("النشاط", "Business activity")}</dt><dd><bdi>{lead.business || "—"}</bdi></dd>
              <dt>{tr("نية الاستفسار", "Enquiry intent")}</dt><dd>{lead.attribution?.intent && intentLabels[lead.attribution.intent] ? tr(...intentLabels[lead.attribution.intent]) : "—"}</dd>
              <dt>{tr("مصدر الحملة", "Campaign source")}</dt><dd><bdi>{lead.attribution?.utmSource || "—"}</bdi></dd>
              <dt>{tr("اسم الحملة", "Campaign")}</dt><dd><bdi>{lead.attribution?.utmCampaign || "—"}</bdi></dd>
              <dt>{tr("وسيط الحملة", "Campaign medium")}</dt><dd><bdi>{lead.attribution?.utmMedium || "—"}</bdi></dd>
              <dt>{tr("محتوى الحملة", "Campaign content")}</dt><dd><bdi>{lead.attribution?.utmContent || "—"}</bdi></dd>
              <dt>{tr("كلمة الحملة", "Campaign term")}</dt><dd><bdi>{lead.attribution?.utmTerm || "—"}</bdi></dd>
              <dt>{tr("صفحة الهبوط", "Landing page")}</dt><dd><bdi dir="ltr">{lead.attribution?.landingPage || "—"}</bdi></dd>
              <dt>{tr("مرجع الزيارة", "Referrer")}</dt><dd><bdi dir="ltr">{lead.attribution?.referrer || "—"}</bdi></dd>
              <dt>{tr("موضع بدء النموذج", "Form source section")}</dt><dd><bdi>{lead.attribution?.sourcePage || "—"} · {lead.attribution?.sourceSection || "—"}</bdi></dd>
              <dt>{tr("المتطلبات", "Requirements")}</dt><dd><bdi>{lead.message || "—"}</bdi></dd>
              <dt>{tr("طريقة التسجيل", "Intake provenance")}</dt><dd>{lead.intake === "manual" ? tr("إدخال يدوي بواسطة الفريق", "Staff-recorded intake")
                : lead.intake === "website" ? tr("إرسال من الموقع", "Website submission") : tr("سجل سابق", "Legacy record")}{lead.createdBy && <> · <bdi>{lead.createdBy}</bdi></>}</dd>
              <dt>{tr("الإنشاء", "Created")}</dt><dd>{date(lead.createdAt)}</dd>
              <dt>{tr("آخر تحديث في إدارة العملاء", "Last CRM update")}</dt><dd>{date(lead.updatedAt)}</dd>
              {lead.status === "review" && <><dt>{tr("الحالة السابقة", "Legacy status")}</dt><dd>{stageText(lead.legacyStatus)}</dd></>}
            </dl>
          </details>
        </section>
        <section className="crm-next-step">
          <h2>{tr("الخطوة التالية", "Next step")}</h2>
          <LeadFollowUp lead={lead} />
          {!lead.archived && <>
            {destinations(lead.status, role).length > 0 && <StatusSelect id={lead.id} stage={lead.status} role={role} version={lead.version} />}
            <FollowUpEditor lead={lead} assignees={staff} />
          </>}
        </section>
        {!lead.archived && <details className="crm-edit-panel">
          <summary>{tr("تعديل بيانات العميل", "Edit customer details")}</summary>
          <LeadCustomerForm lead={lead} />
        </details>}
        {role !== "representative" && <section className="crm-archive-section">
          <h2>{tr("إجراء إداري", "Administrative action")}</h2><ArchiveControl lead={lead} />
        </section>}
      </aside>
      <details className="crm-history">
        <summary>{tr("سجل تغييرات الاستفسار", "Enquiry change history")}</summary>
        {lead.history.length ? <ol>{lead.history.map((entry) => <li key={entry.id}>
          <strong>{entry.action === "enquiry.status_changed" && !entry.pipeline
            ? tr("تغيير سابق للحالة", "Legacy status changed") : tr(...auditLabels[entry.action])}</strong> · <bdi>{date(entry.at)}</bdi>
          {entry.actor && <> · <bdi>{entry.actor}</bdi></>}
          {entry.action === "enquiry.status_changed" && <p>{stageText(entry.from)} → {stageText(entry.to)}</p>}
          {entry.lossReason && isKey(lossReasons, entry.lossReason) && <p>{tr(...lossReasons[entry.lossReason])}</p>}
          {entry.reason && <p><bdi>{entry.reason}</bdi></p>}
        </li>)}</ol> : <p>{tr("لا توجد أحداث في هذه الصفحة.", "No events in this page.")}</p>}
        <nav className="pagination" aria-label={tr("صفحات السجل", "History pagination")}>
          {page > 1 && <a href={`?history=${page - 1}`}>{tr("السابق", "Previous")}</a>}
          {lead.moreHistory && page < 10000 && <a href={`?history=${page + 1}`}>{tr("التالي", "Next")}</a>}
        </nav>
      </details>
    </>
  );
}
