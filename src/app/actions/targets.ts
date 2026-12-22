"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { permits } from "@/db/crm-auth";
import { changeTargetState, configureTarget, validTargetPeriod } from "@/db/crm-targets";
import { assertAdmin } from "@/lib/auth/session";
import { isKey } from "@/lib/leads/pipeline";
import { targetDirections, targetMetrics, targetPeriods } from "@/lib/leads/target-metrics";

export async function createTarget(form: FormData) {
  const auth = await assertAdmin();
  if (!auth.ok || !permits(auth.user.role, "targets")) redirect("/admin/dashboard");
  const id = form.get("id");
  const scope = form.get("scope");
  const user = form.get("user");
  const metric = form.get("metric");
  const from = form.get("from");
  const to = form.get("to");
  const goal = form.get("goal");
  const cadence = form.get("cadence");
  const direction = form.get("direction");
  if (typeof id !== "string" || !z.uuid().safeParse(id).success ||
      (scope !== "team" && !(scope === "person" && typeof user === "string" && z.uuid().safeParse(user).success)) ||
      typeof metric !== "string" || !isKey(targetMetrics, metric) ||
      typeof cadence !== "string" || !isKey(targetPeriods, cadence) ||
      typeof direction !== "string" || !isKey(targetDirections, direction) ||
      typeof from !== "string" || typeof to !== "string" || !validTargetPeriod(from, to) ||
      typeof goal !== "string" || !/^(?:0|[1-9]\d{0,5}|1000000)$/.test(goal) ||
      ((metric === "on_time_tasks" || metric === "viewing_attendance") && Number(goal) > 100)) {
    redirect("/admin/targets?result=invalid");
  }
  const saved = await configureTarget(auth.hash, { id, user: scope === "person" ? user as string : null,
    metric, cadence, direction, from, to, goal: Number(goal) }).catch(() => false);
  redirect(saved ? "/admin/targets?result=saved" : "/admin/targets?result=unavailable");
}

export async function setTargetActive(form: FormData) {
  const auth = await assertAdmin();
  if (!auth.ok || !permits(auth.user.role, "targets")) redirect("/admin/dashboard");
  const id = form.get("id");
  const active = form.get("active");
  if (typeof id !== "string" || !z.uuid().safeParse(id).success || (active !== "yes" && active !== "no")) {
    redirect("/admin/targets?result=invalid");
  }
  const changed = await changeTargetState(auth.hash, id, active === "yes").catch(() => false);
  redirect(changed ? "/admin/targets?result=saved" : "/admin/targets?result=unavailable");
}
