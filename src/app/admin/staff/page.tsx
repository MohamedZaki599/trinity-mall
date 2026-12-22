import type { Metadata } from "next";
import { CrmNav } from "@/components/admin/crm-nav";
import { StaffPanel } from "@/components/admin/staff-panel";
import { permits } from "@/db/crm-auth";
import { listStaff } from "@/db/crm-staff";
import { requireAdmin } from "@/lib/auth/session";

export const instant = false;
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function StaffPage() {
  const { user, hash } = await requireAdmin("/admin/staff");
  const allowed = permits(user.role, "staff");
  const accounts = allowed ? await listStaff(hash) : [];
  return (
    <main className="inner-page dashboard-page">
      <CrmNav user={user} showStaff={allowed} />
      <StaffPanel accounts={accounts} allowed={allowed && accounts.length > 0} />
    </main>
  );
}
