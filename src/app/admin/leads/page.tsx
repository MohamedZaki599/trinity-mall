import { connection } from "next/server";
import { cookies } from "next/headers";
import { LeadDashboard } from "@/components/lead-dashboard";
import { CrmNav } from "@/components/admin/crm-nav";
import { permits } from "@/db/crm-auth";
import { pipelineFilters, readPipeline, type Params } from "@/db/pipeline-reads";
import { requireAdmin } from "@/lib/auth/session";

export const instant = false;

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Params> }) {
  await connection();
  const { user, hash } = await requireAdmin("/admin/leads");
  const params = await searchParams;
  const view = params.view ?? (await cookies()).get("trinity-crm-view")?.value;
  const filters = pipelineFilters({ ...params, view }, user);
  const data = await readPipeline(hash, filters, user);
  return (
    <main className="inner-page dashboard-page">
      <CrmNav user={user} showStaff={permits(user.role, "staff")} />
      <LeadDashboard data={data} filters={filters} role={user.role} />
    </main>
  );
}
