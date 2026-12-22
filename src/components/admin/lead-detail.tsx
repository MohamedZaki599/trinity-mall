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

export function LeadDetail({ lead, role, staff, page }: {
  lead: Detail; role: CrmRole; staff: { id: string; name: string }[] | null; page: number;
}) {
  const { tr, locale } = useLanguage();
  const stageText = (value: string | null) => {
    if (value && isKey(stages, value)) return tr(...stages[value]);
    return value && isKey(legacyLabels, value) ? tr(...legacyLabels[value]) : value;
  };
  const date = (value: string | null) => value ? formatCairoDateTime(new Date(value), locale) : "—";
  return (
    <>
      <a className="text-cta" href="/admin/leads">{tr("العودة إلى الاستفسارات", "Back to enquiries")}</a>
      <h1><bdi>{lead.name}</bdi></h1>
      {lead.archived && <p>{tr("استفسار مؤرشف", "Archived enquiry")}</p>}
      {lead.duplicate && <DuplicateNotice />}
      <div className="crm-details">
        <section>
          <h2>{tr("بيانات العميل", "Customer information")}</h2>
          <dl>
            <dt>{tr("الهاتف", "Phone")}</dt><dd><bdi dir="ltr">{lead.phone}</bdi></dd>
            <dt>{tr("البريد الإلكتروني", "Email")}</dt><dd><bdi>{lead.email ?? "—"}</bdi></dd>
            <dt>{tr("نوع الوحدة المطلوبة", "Requested unit type")}</dt><dd>{lead.unitType ? tr(...unitTypes[lead.unitType]) : "—"}</dd>
            <dt>{tr("المساحة المطلوبة", "Requested area")}</dt><dd>{lead.area ? `${lead.area} m²` : "—"}</dd>
            <dt>{tr("ميزانية العميل التقديرية", "Customer-estimated budget")}</dt>
            <dd>{lead.budget ? new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-EG", {
              style: "currency", currency: "EGP",
            }).format(Number(lead.budget)) : "—"}</dd>
            <dt>{tr("الإطار الزمني للشراء", "Purchase timeframe")}</dt>
            <dd>{lead.timeframe && isKey(timeframes, lead.timeframe) ? tr(...timeframes[lead.timeframe]) : "—"}</dd>
            {lead.business && <><dt>{tr("النشاط", "Business activity")}</dt><dd><bdi>{lead.business}</bdi></dd></>}
            <dt>{tr("المتطلبات", "Requirements")}</dt><dd><bdi>{lead.message || "—"}</bdi></dd>
          </dl>
        </section>
        <section>
          <h2>{tr("المصدر والمتابعة", "Source and follow-up")}</h2>
          <dl>
            <dt>{tr("المصدر", "Source")}</dt><dd>{isKey(sources, lead.source) ? tr(...sources[lead.source]) : <bdi>{lead.source}</bdi>}</dd>
            <dt>{tr("طريقة التسجيل", "Intake provenance")}</dt><dd>{
              lead.intake === "manual" ? tr("إدخال يدوي بواسطة الفريق", "Staff-recorded intake")
                : lead.intake === "website" ? tr("إرسال من الموقع", "Website submission")
                  : tr("سجل سابق", "Legacy record")}{lead.createdBy && <> · <bdi>{lead.createdBy}</bdi></>}</dd>
            <dt>{tr("الإنشاء", "Created")}</dt><dd>{date(lead.createdAt)}</dd>
            <dt>{tr("آخر تحديث في إدارة العملاء", "Last CRM update")}</dt><dd>{date(lead.updatedAt)}</dd>
            <dt>{tr("المرحلة الحالية", "Current stage")}</dt><dd>{lead.status === "review" ? tr(...reviewLabel) : stageText(lead.status)}</dd>
            {lead.status === "review" && <><dt>{tr("الحالة السابقة", "Legacy status")}</dt><dd>{stageText(lead.legacyStatus)}</dd></>}
          </dl>
          <LeadFollowUp lead={lead} />
          {!lead.archived && <>
            {destinations(lead.status, role).length > 0 &&
              <StatusSelect id={lead.id} stage={lead.status} role={role} version={lead.version} />}
            <FollowUpEditor lead={lead} assignees={staff} />
          </>}
          {role !== "representative" && <ArchiveControl lead={lead} />}
        </section>
      </div>
      <LeadCustomerForm lead={lead} />
      <section className="crm-history">
        <h2>{tr("سجل الاستفسار", "Lead history")}</h2>
        {lead.history.length ? <ol>{lead.history.map((entry) => <li key={entry.id}>
          <strong>{entry.action === "enquiry.status_changed" && !entry.pipeline
            ? tr("تغيير سابق للحالة", "Legacy status changed") : tr(...auditLabels[entry.action])}</strong> · <bdi>{date(entry.at)}</bdi>
          {entry.actor && <> · <bdi>{entry.actor}</bdi></>}
          {entry.action === "enquiry.status_changed" && <p>{stageText(entry.from)} → {stageText(entry.to)}</p>}
          {entry.lossReason && isKey(lossReasons, entry.lossReason) && <p>{tr(...lossReasons[entry.lossReason])}</p>}
          {entry.reason && <p><bdi>{entry.reason}</bdi></p>}
        </li>)}</ol> : <p>{tr("لا توجد أحداث في هذه الصفحة.", "No events on this page.")}</p>}
        <nav className="pagination" aria-label={tr("صفحات السجل", "History pagination")}>
          {page > 1 && <a href={`?history=${page - 1}`}>{tr("السابق", "Previous")}</a>}
          {lead.moreHistory && page < 10000 && <a href={`?history=${page + 1}`}>{tr("التالي", "Next")}</a>}
        </nav>
      </section>
    </>
  );
}
