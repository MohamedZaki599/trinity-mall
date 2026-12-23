import { notFound } from "next/navigation";
import { connection } from "next/server";
import { z } from "zod";
import { CrmNav } from "@/components/admin/crm-nav";
import { LeadDetail } from "@/components/admin/lead-detail";
import { LeadOperations } from "@/components/admin/operations";
import { permits } from "@/db/crm-auth";
import { operationalStaff, readTimeline, readWork } from "@/db/operations-reads";
import { assigneeChoices, readLeadDetail } from "@/db/pipeline-reads";
import { requireAdmin } from "@/lib/auth/session";
import { formatCairoDateTimeInput } from "@/lib/datetime/cairo";

export const instant = false;

export default async function LeadPage({ params, searchParams }: PageProps<"/admin/leads/[id]">) {
  await connection();
  const { user, hash } = await requireAdmin();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const query = await searchParams;
  const getPage = (value: unknown) => typeof value === "string" && /^\d{1,4}$/.test(value) ? Math.max(1, Number(value)) : 1;
  const page = getPage(query.history);
  const lead = await readLeadDetail(hash, id, page);
  if (!lead) notFound();
  const management = permits(user.role, "assign");
  const workPage = getPage(query.work);
  const activityPage = getPage(query.activity);
  const workId = z.uuid().safeParse(query.workId);
  const activityId = z.uuid().safeParse(query.activityId);
  const [staff, workers, work, timeline, focused] = await Promise.all([
    !lead.archived && management ? assigneeChoices(hash) : null,
    !lead.archived && management ? operationalStaff(hash, false) : null,
    readWork(hash, { lead: id, page: workPage }),
    readTimeline(hash, id, activityPage, activityId.success ? activityId.data : undefined),
    workId.success ? readWork(hash, { lead: id, workId: workId.data, page: 1 }) : null,
  ]).catch(() => { throw new Error("CRM lead workspace unavailable"); });
  return <main className="inner-page dashboard-page">
    <CrmNav user={user} showStaff={permits(user.role, "staff")} />
    <div className="crm-lead-layout">
      <LeadDetail lead={lead} role={user.role} staff={staff} page={page} />
      <LeadOperations lead={id} archived={lead.archived} management={management}
        staff={workers?.filter((worker) => worker.role !== "representative" || worker.id === lead.assignedUserId)
          .map(({ id, name }) => ({ id, name })) ?? null}
        now={formatCairoDateTimeInput(new Date())} stage={{ stage: lead.status, version: lead.version }}
        work={work} timeline={timeline} workItem={focused?.rows[0]} workPage={workPage} activityPage={activityPage}
        activityId={activityId.success ? activityId.data : undefined} />
    </div>
  </main>;
}
