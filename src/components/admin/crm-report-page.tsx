import { notFound } from "next/navigation";
import { connection } from "next/server";
import { CrmNav } from "@/components/admin/crm-nav";
import { CrmReport } from "@/components/admin/crm-report";
import { permits } from "@/db/crm-auth";
import { readTargetProgress } from "@/db/crm-targets";
import { readReminders } from "@/db/operations-reads";
import { readReport } from "@/db/report-reads";
import { requireAdmin } from "@/lib/auth/session";
import { parseReportFilters, type ReportParams } from "@/lib/leads/report-filters";

export async function CrmReportPage({ searchParams, dashboard = false }: {
  searchParams: Promise<ReportParams>; dashboard?: boolean;
}) {
  await connection();
  const { user, hash } = await requireAdmin(dashboard ? "/admin/dashboard" : "/admin/reports");
  const params = await searchParams;
  const printable = !dashboard && params.print === "1";
  if ((!dashboard && !permits(user.role, "operations")) || (printable && !permits(user.role, "export"))) notFound();
  const filters = parseReportFilters(params, user.role === "representative");
  const [data, targets, reminders] = await Promise.all([
    readReport(hash, filters),
    readTargetProgress(hash, new Date(filters.now)),
    dashboard && user.role === "representative" ? readReminders(hash, 1, "unread", true) : null,
  ]).catch(() => { throw new Error("CRM reports unavailable"); });
  if (!data) notFound();
  return <main className="inner-page dashboard-page crm-report">
    {!printable && <CrmNav user={user} showStaff={permits(user.role, "staff")} />}
    <CrmReport data={data} targets={targets} reminders={reminders
      ? { unread: reminders.unread, records: reminders.reminders.slice(0, 5) }
      : null}
      filters={filters} role={user.role} dashboard={dashboard} printable={printable} />
  </main>;
}
