import { Suspense } from "react";
import { CrmReportPage } from "@/components/admin/crm-report-page";

export const instant = false;

export default function DashboardPage({ searchParams }: PageProps<"/admin/dashboard">) {
  return <Suspense fallback={<p role="status">جارٍ التحميل… / Loading…</p>}>
    <CrmReportPage searchParams={searchParams} dashboard />
  </Suspense>;
}
