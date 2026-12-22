"use client";

/* eslint-disable @next/next/no-html-link-for-pages -- Protected CRM navigation requests fresh document authorization. */

import { logout } from "@/app/admin/login/actions";
import type { CrmIdentity } from "@/db/crm-auth";
import type { CrmRole } from "@/db/schema";
import { useLanguage } from "@/components/language-provider";

export const roleNames: Record<CrmRole, [string, string]> = {
  owner: ["مالك النظام", "System owner"],
  manager: ["مدير المبيعات", "Sales manager"],
  representative: ["مندوب المبيعات", "Sales representative"],
};

export function CrmNav({ user, showStaff }: { user: CrmIdentity; showStaff: boolean }) {
  const { tr, locale, setLocale } = useLanguage();
  return (
    <nav className="lead-toolbar" aria-label={tr("التنقل في إدارة العملاء", "CRM navigation")}>
      <p><bdi>{user.name}</bdi> · {tr(...roleNames[user.role])}</p>
      <div className="lead-toolbar-actions">
        <a className="text-cta" href="/admin/dashboard">{tr("لوحة التحكم", "Dashboard")}</a>
        <a className="text-cta" href="/admin/leads">{tr("الاستفسارات", "Enquiries")}</a>
        <a className="text-cta" href="/admin/work/tasks">{tr("مهامي", "My Tasks")}</a>
        <a className="text-cta" href="/admin/work/calendar">{tr("تقويمي", "My Calendar")}</a>
        <a className="text-cta" href="/admin/work/reminders">{tr("التذكيرات", "Reminders")}</a>
        {user.role !== "representative" && <>
          <a className="text-cta" href="/admin/reports">{tr("التقارير", "Reports")}</a>
          <a className="text-cta" href="/admin/work/team-tasks">{tr("مهام الفريق", "Team Tasks")}</a>
          <a className="text-cta" href="/admin/work/team-calendar">{tr("تقويم الفريق", "Team Calendar")}</a>
        </>}
        {showStaff && <a className="text-cta" href="/admin/staff">{tr("حسابات الفريق", "Staff accounts")}</a>}
        {user.role === "owner" && <a className="text-cta" href="/admin/targets">{tr("الأهداف", "Targets")}</a>}
        <button type="button" className="text-cta" onClick={() => setLocale(locale === "ar" ? "en" : "ar")}>
          {tr("English", "العربية")}
        </button>
        <form action={logout}>
          <button className="text-cta" type="submit">{tr("خروج", "Sign out")}</button>
        </form>
      </div>
    </nav>
  );
}
