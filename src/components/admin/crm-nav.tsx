"use client";

import { logout } from "@/app/admin/login/actions";
import type { CrmIdentity } from "@/db/crm-auth";
import type { CrmRole } from "@/db/schema";
import { useLanguage } from "@/components/language-provider";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { FaBars, FaTimes } from "react-icons/fa";

export const roleNames: Record<CrmRole, [string, string]> = {
  owner: ["مالك النظام", "System owner"],
  manager: ["مدير المبيعات", "Sales manager"],
  representative: ["مندوب المبيعات", "Sales representative"],
};

export function CrmNav({ user, showStaff }: { user: CrmIdentity; showStaff: boolean }) {
  const { tr, locale, setLocale } = useLanguage();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const nameParts = user.name.trim().split(/\s+/).filter(Boolean);
  const initials = (nameParts.length > 1
    ? `${Array.from(nameParts[0])[0]}${Array.from(nameParts[nameParts.length - 1])[0]}`
    : Array.from(nameParts[0] ?? "?")[0]).toLocaleUpperCase(locale);
  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileOpen(false);
        toggleRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);
  const current = (href: string) => pathname === href || (href !== "/admin/dashboard" && pathname.startsWith(`${href}/`));
  const link = (href: string, ar: string, en: string) => <a className="text-cta" href={href}
    aria-current={current(href) ? "page" : undefined} onClick={() => setMobileOpen(false)}>{tr(ar, en)}</a>;
  return (
    <nav className="lead-toolbar crm-nav" aria-label={tr("التنقل في إدارة العملاء", "CRM navigation")}>
      <div className="crm-nav-identity">
        <span className="crm-nav-avatar" aria-hidden="true">{initials}</span>
        <span className="crm-nav-identity-details">
          <bdi className="crm-nav-identity-name" title={user.name}>{user.name}</bdi>
          <span className="crm-nav-role">{tr(...roleNames[user.role])}</span>
        </span>
      </div>
      <button ref={toggleRef} type="button" className="crm-nav-toggle" aria-expanded={mobileOpen} aria-controls="crm-primary-links"
        onClick={() => setMobileOpen((open) => !open)}>
        <span>{mobileOpen ? tr("إغلاق القائمة", "Close menu") : tr("القائمة", "Menu")}</span>
        {mobileOpen ? <FaTimes aria-hidden="true" /> : <FaBars aria-hidden="true" />}
      </button>
      <div id="crm-primary-links" data-collapsed={!mobileOpen ? "true" : undefined} className={`lead-toolbar-actions crm-nav-links${mobileOpen ? " is-open" : ""}`}>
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
        <button type="button" className="text-cta" onClick={() => { setLocale(locale === "ar" ? "en" : "ar"); setMobileOpen(false); }}>
          {tr("English", "العربية")}
        </button>
        <form action={logout}>
          <button className="text-cta" type="submit">{tr("خروج", "Sign out")}</button>
        </form>
      </div>
    </nav>
  );
}
