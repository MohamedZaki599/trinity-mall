import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import { CrmNav } from "@/components/admin/crm-nav";
import { LeadCustomerForm } from "@/components/admin/lead-customer";
import { permits } from "@/db/crm-auth";
import { assigneeChoices } from "@/db/pipeline-reads";
import { requireAdmin } from "@/lib/auth/session";

export const instant = false;

export default async function NewLeadPage() {
  await connection();
  const { user, hash } = await requireAdmin();
  const staff = permits(user.role, "assign")
    ? await assigneeChoices(hash).catch(() => { throw new Error("CRM assignees unavailable"); })
    : undefined;
  return <main className="inner-page dashboard-page">
    <CrmNav user={user} showStaff={permits(user.role, "staff")} />
    <LeadCustomerForm operation={randomUUID()} staff={staff} />
  </main>;
}
