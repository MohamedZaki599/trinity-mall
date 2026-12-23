"use client";

import { logout } from "@/app/admin/login/actions";
import type { CrmIdentity } from "@/db/crm-auth";
import type { CrmRole } from "@/db/schema";
import { useLanguage } from "@/components/language-provider";
import { usePathname } from "next/navigation";

export const roleNames: Record<CrmRole, [string, string]> = {
  owner: ["مالك النظام", "System owner"],
  manager: ["مدير المبيعات", "Sales manager"],
  representative: ["مندوب المبيعات", "Sales representative"],
};

export function CrmNav({ user, showStaff }: { user: CrmIdentity; showStaff: boolean }) {
  const { tr, locale, setLocale } = useLanguage();
  const pathname = usePathname();
  const current = (href: string) => pathname === href || (href !== "/admin/dashboard" && pathname.startsWith(`${href}/`));
  const link = (href: string, ar: string, en: string) => <a className="text-cta" href={href}
    aria-current={current(href) ? "page" : undefined}>{tr(ar, en)}</a>;
  return (
    <nav className="lead-toolbar crm-nav" aria-label={tr("التنقل في إدارة العملاء", "CRM navigation")}>
      <p className="crm-nav-identity"><bdi>{user.name}</bdi><span>{tr(...roleNames[user.role])}</span></p>
      <div className="lead-toolbar-actions crm-nav-links">
        {link("/admin/dashboard", "لوحة التحكم", "Dashboard")}
        {link("/admin/leads", "الاستفسارات", "Enquiries")}
        {link("/admin/work/tasks", "مهامي", "My Tasks")}
        {link("/admin/work/calendar", "تقويمي", "My Calendar")}
        {link("/admin/work/reminders", "التذكيرات", "Reminders")}
        {user.role !== "representative" && <>
          {link("/admin/reports", "التقارير", "Reports")}
          {link("/admin/work/team-tasks", "مهام الفريق", "Team Tasks")}
          {link("/admin/work/team-calendar", "تقويم الفريق", "Team Calendar")}
        </>}
        {showStaff && link("/admin/staff", "حسابات الفريق", "Staff accounts")}
        {user.role === "owner" && link("/admin/targets", "الأهداف", "Targets")}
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
