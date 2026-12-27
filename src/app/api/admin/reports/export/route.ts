import { connection } from "next/server";
import { permits } from "@/db/crm-auth";
import { readTargetProgress } from "@/db/crm-targets";
import { readReport } from "@/db/report-reads";
import { assertAdmin } from "@/lib/auth/session";
import { csvCell } from "@/lib/leads/csv";
import { parseReportFilters } from "@/lib/leads/report-filters";

const headers = { "Cache-Control": "private, no-store", Vary: "Cookie", "Referrer-Policy": "no-referrer" };

export async function HEAD() {
  return new Response(null, { status: 405, headers: { ...headers, Allow: "GET" } });
}

export async function GET(request: Request) {
  await connection();
  try {
    const auth = await assertAdmin();
    if (!auth.ok) return new Response("Unauthorized", { status: 401, headers });
    if (!permits(auth.user.role, "export")) return new Response("Forbidden", { status: 403, headers });
    const params: Record<string, string | string[]> = Object.create(null);
    for (const [key, entry] of new URL(request.url).searchParams) {
      params[key] = key in params ? [entry] : entry;
    }
    const filters = parseReportFilters(params, false);
    if (!filters.valid) return new Response("Invalid date range", { status: 400, headers });
    const targets = await readTargetProgress(auth.hash, new Date(filters.now));
    const data = await readReport(auth.hash, filters, targets.length);
    if (!data) return new Response("Forbidden", { status: 403, headers });
    const rows = data.rows.map((row) => [
      row.section, row.key, row.label, row.period ? "period" : "snapshot", row.value, row.previous,
      filters.from, filters.to, "Africa/Cairo", "", "", "", "", "",
    ].map(csvCell).join(","));
    for (const target of targets) rows.push([
      "targets", target.metric, target.staff, "target_progress", target.actual, "",
      target.cycleFrom, target.cycleTo, "Africa/Cairo", target.goal, target.cadence, target.direction, target.from, target.to,
    ].map(csvCell).join(","));
    const body = ["report,metric,staff,basis,value,previous_value,from,to,timezone,goal,cadence,threshold,effective_from,effective_to",
      ...rows].join("\r\n");
    return new Response("\uFEFF" + body, { headers: {
      ...headers, "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="trinity-crm-report-${filters.today}.csv"`,
    } });
  } catch {
    console.error("crm_report_export_failed");
    return new Response("Report export unavailable", { status: 503, headers });
  }
}
