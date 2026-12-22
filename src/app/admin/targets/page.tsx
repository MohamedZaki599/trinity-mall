import { randomUUID } from "node:crypto";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { CrmNav } from "@/components/admin/crm-nav";
import { CrmTargetSettings } from "@/components/admin/crm-target-settings";
import { permits } from "@/db/crm-auth";
import { readTargetSettings } from "@/db/crm-targets";
import { requireAdmin } from "@/lib/auth/session";

export const instant = false;

export default function TargetsPage({ searchParams }: PageProps<"/admin/targets">) {
  return <Suspense fallback={<p role="status">جارٍ التحميل… / Loading…</p>}>
    <Targets searchParams={searchParams} />
  </Suspense>;
}

async function Targets({ searchParams }: Pick<PageProps<"/admin/targets">, "searchParams">) {
  await connection();
  const { user, hash } = await requireAdmin("/admin/targets");
  if (!permits(user.role, "targets")) notFound();
  const query = await searchParams;
  const page = typeof query.page === "string" && /^\d{1,4}$/.test(query.page) ? Math.max(1, Number(query.page)) : 1;
  const settings = await readTargetSettings(hash, page);
  if (!settings) notFound();
  return <main className="inner-page dashboard-page crm-report">
    <CrmNav user={user} showStaff />
    <CrmTargetSettings {...settings} operation={randomUUID()} result={typeof query.result === "string" ? query.result : ""} page={page} />
  </main>;
}
