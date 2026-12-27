import { Suspense } from "react";
import { CrmReportPage } from "@/components/admin/crm-report-page";

export const instant = false;

export default function ReportsPage({ searchParams }: PageProps<"/admin/reports">) {
  return <Suspense fallback={<p role="status">جارٍ التحميل… / Loading…</p>}>
    <CrmReportPage searchParams={searchParams} />
  </Suspense>;
}
