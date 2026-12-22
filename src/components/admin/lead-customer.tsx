"use client";

/* eslint-disable @next/next/no-html-link-for-pages -- Protected CRM navigation requests fresh document authorization. */

import { useActionState, useState, useTransition } from "react";
import { checkDuplicate, createManual, editCustomer, type FormResult } from "@/app/actions/pipeline";
import { useLanguage } from "@/components/language-provider";
import type { LeadDetail } from "@/db/pipeline-reads";
import { sources, timeframes, unitTypes } from "@/lib/leads/pipeline";

const duplicateText = ["قد يوجد استفسار آخر بهذا الهاتف ضمن السجلات المتاحة لك.", "Another enquiry with this phone may exist in your accessible records."] as const;

export function DuplicateNotice() {
  const { tr } = useLanguage();
  return <p role="status">{tr(...duplicateText)}</p>;
}

export function LeadCustomerForm({ lead, operation, staff }: {
  lead?: LeadDetail;
  operation?: string;
  staff?: { id: string; name: string }[];
}) {
  const { tr, locale } = useLanguage();
  const [version] = useState(lead?.version);
  const [state, action, pending] = useActionState(lead ? editCustomer : createManual, { result: "idle" } as FormResult);
  const [draft, setDraft] = useState({
    name: lead?.name ?? "",
    phone: lead?.phone ?? "",
    email: lead?.email ?? "",
    unitType: lead?.unitType ?? "",
    area: lead?.area == null ? "" : String(lead.area),
    budget: lead?.budget ?? "",
    timeframe: lead?.timeframe ?? "",
    message: lead?.message ?? "",
    source: "",
    assignee: "",
  });
  const [checked, setChecked] = useState<{ phone: string; duplicate: boolean; valid: boolean }>();
  const [checking, startCheck] = useTransition();
  const saved = state.result === "saved" || state.result === "replay";
  function update(key: keyof typeof draft, value: string) {
    setDraft((previous) => ({ ...previous, [key]: value }));
  }
  const messages = {
    idle: "",
    saved: tr("تم الحفظ.", "Saved."),
    replay: tr("تم تسجيل هذه العملية بالفعل.", "This operation was already recorded."),
    invalid: tr("راجع الحقول المطلوبة وصيغة بيانات التواصل.", "Check the required fields and contact formats."),
    conflict: tr("تغير السجل. أعد فتحه قبل التعديل.", "The record changed. Reopen it before editing."),
    unavailable: tr("السجل أو المسؤول المحدد غير متاح.", "The record or selected assignee is unavailable."),
    session: tr("انتهت صلاحية الجلسة. سجّل الدخول.", "Your session expired. Sign in again."),
    server: tr("تعذّر الحفظ. حاول مرة أخرى.", "Unable to save. Try again."),
  };

  return (
    <form className="crm-customer-form" action={action}>
      {operation && <input type="hidden" name="operation" value={operation} />}
      <input type="hidden" name="locale" value={locale} />
      {lead && <>
        <input type="hidden" name="id" value={lead.id} />
        <input type="hidden" name="version" value={version} />
      </>}
      <fieldset disabled={pending || saved || state.result === "conflict"}>
        <legend>{lead ? tr("تعديل بيانات العميل والتأهيل", "Edit customer and qualification") : tr("بيانات العميل والتأهيل", "Customer and qualification")}</legend>
        <label>{tr("اسم العميل", "Customer name")}
          <input name="name" value={draft.name} onChange={(event) => update("name", event.target.value)} required minLength={2} maxLength={120} />
        </label>
        <label>{tr("الهاتف المحمول المصري", "Egyptian mobile phone")}
          <input name="phone" type="tel" dir="ltr" value={draft.phone} onChange={(event) => update("phone", event.target.value)} required maxLength={40} />
        </label>
        {!lead && <>
          <button type="button" className="text-cta" disabled={checking} onClick={() => {
            const phone = draft.phone;
            startCheck(async () => setChecked({ phone, ...await checkDuplicate(phone) }));
          }}>{checking ? tr("جارٍ التحقق…", "Checking…") : tr("التحقق من رقم مكرر", "Check for possible duplicate")}</button>
          {checked?.phone === draft.phone && <p role="status">{checked.valid
            ? (checked.duplicate ? tr(...duplicateText) : tr("لا يوجد تطابق متاح لك.", "No match in your accessible records."))
            : tr("تحقق من الرقم أو حاول مجددًا.", "Check the number or try again.")}</p>}
        </>}
        <label>{tr("البريد الإلكتروني (اختياري)", "Email (optional)")}
          <input name="email" type="email" dir="ltr" value={draft.email} onChange={(event) => update("email", event.target.value)} maxLength={254} />
        </label>
        <label>{tr("نوع الوحدة المطلوبة", "Requested unit type")}
          <select name="unitType" value={draft.unitType} onChange={(event) => update("unitType", event.target.value)} required={!lead || lead.intake === "manual"}>
            <option value="">{tr("غير محدد", "Unspecified")}</option>
            {Object.entries(unitTypes).map(([key, label]) => <option key={key} value={key}>{tr(...label)}</option>)}
          </select>
        </label>
        <label>{tr("المساحة المطلوبة (م²)", "Requested area (m²)")}
          <input name="area" type="number" min={1} max={99999} step={1} value={draft.area} onChange={(event) => update("area", event.target.value)} />
        </label>
        <label>{tr("ميزانية العميل التقديرية (جنيه مصري)", "Customer-estimated budget (EGP)")}
          <input name="budget" inputMode="decimal" value={draft.budget} onChange={(event) => update("budget", event.target.value)} maxLength={15} />
        </label>
        <label>{tr("الإطار الزمني للشراء", "Purchase timeframe")}
          <select name="timeframe" value={draft.timeframe} onChange={(event) => update("timeframe", event.target.value)}>
            <option value="">{tr("غير محدد", "Unspecified")}</option>
            {Object.entries(timeframes).map(([key, label]) => <option key={key} value={key}>{tr(...label)}</option>)}
          </select>
        </label>
        <label>{tr("متطلبات العميل", "Customer requirements")}
          <textarea name="message" value={draft.message} onChange={(event) => update("message", event.target.value)} maxLength={2000} />
        </label>
        {!lead && <>
          <label>{tr("مصدر الاستفسار", "Lead source")}
            <select name="source" value={draft.source} onChange={(event) => update("source", event.target.value)} required>
              <option value="">{tr("اختر المصدر", "Select source")}</option>
              {Object.entries(sources).map(([key, label]) => <option key={key} value={key}>{tr(...label)}</option>)}
            </select>
          </label>
          {staff ? <label>{tr("مسؤول الاستفسار", "Assigned staff")}
            <select name="assignee" value={draft.assignee} onChange={(event) => update("assignee", event.target.value)}>
              <option value="">{tr("بدون مسؤول", "Unassigned")}</option>
              {staff.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label> : <p>{tr("سيُعيّن الاستفسار لك تلقائيًا.", "The lead will be assigned to you.")}</p>}
        </>}
        <button className="button button-outline" type="submit">{pending ? tr("جارٍ الحفظ…", "Saving…")
          : lead ? tr("حفظ بيانات العميل", "Save customer details") : tr("إنشاء استفسار", "Create lead")}</button>
      </fieldset>
      {state.result !== "idle" && <p role={saved ? "status" : "alert"}>{messages[state.result]}</p>}
      {state.duplicate && <DuplicateNotice />}
      {saved && !lead && <a href="/admin/leads/new">{tr("إضافة استفسار آخر", "Create another lead")}</a>}
      {lead && (saved || state.result === "conflict") && <a href={`/admin/leads/${lead.id}`}>{tr("إعادة فتح السجل", "Reopen record")}</a>}
    </form>
  );
}
