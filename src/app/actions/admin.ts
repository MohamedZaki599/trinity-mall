"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { permits } from "@/db/crm-auth";
import { deleteDemoLeads, saveLeadFollowUp, softDeleteLead } from "@/db/lead-writes";
import { assertAdmin } from "@/lib/auth/session";
import { parseCairoDateTimeLocal } from "@/lib/datetime/cairo";

const sessionExpiredLogin = "/admin/login?reason=session";

export type FollowUpActionState = {
  status: "idle" | "success" | "error";
  error?: "unauthorized" | "forbidden" | "invalid" | "not_found" | "server";
};

export async function updateLeadFollowUp(
  _previousState: FollowUpActionState,
  formData: FormData,
): Promise<FollowUpActionState> {
  const auth = await assertAdmin();
  if (!auth.ok) return { status: "error", error: "unauthorized" };

  const parsedId = z.uuid().safeParse(String(formData.get("id") ?? ""));
  const assignment = formData.get("assignedUserId");
  if (assignment !== null && !permits(auth.user.role, "assign")) {
    return { status: "error", error: "forbidden" };
  }
  const parsedAssignment = z.uuid().or(z.literal("")).nullable().safeParse(assignment);
  const parsedDate = z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
    .or(z.literal(""))
    .safeParse(formData.get("nextFollowUpAt"));

  if (!parsedId.success || !parsedAssignment.success || !parsedDate.success) {
    return { status: "error", error: "invalid" };
  }

  const nextFollowUpAt = parsedDate.data ? parseCairoDateTimeLocal(parsedDate.data) : null;
  if (parsedDate.data && !nextFollowUpAt) return { status: "error", error: "invalid" };

  // A field that matches the displayed starting value is not an edit.
  try {
    const found = await saveLeadFollowUp(parsedId.data, auth.hash, {
      assignedUserId: parsedAssignment.data === null ||
        parsedAssignment.data === formData.get("originalAssignedUserId")
        ? undefined : parsedAssignment.data || null,
      nextFollowUpAt: parsedDate.data === formData.get("originalNextFollowUpAt")
        ? undefined : nextFollowUpAt,
    });
    if (!found) return { status: "error", error: "not_found" };
  } catch {
    console.error("lead_follow_up_failed");
    return { status: "error", error: "server" };
  }

  revalidatePath("/admin/leads");
  revalidatePath(`/admin/leads/${parsedId.data}`);
  return { status: "success" };
}

export async function deleteLead(formData: FormData): Promise<void> {
  const auth = await assertAdmin();
  if (!auth.ok) redirect(sessionExpiredLogin);

  const parsed = z.uuid().safeParse(String(formData.get("id") ?? ""));
  if (!parsed.success) return;

  try {
    await softDeleteLead(parsed.data, auth.hash);
  } catch {
    throw new Error("Lead deletion failed");
  }

  revalidatePath("/admin/leads");
  revalidatePath(`/admin/leads/${parsed.data}`);
}

export async function removeDemoLeads(): Promise<void> {
  const auth = await assertAdmin();
  if (!auth.ok) redirect(sessionExpiredLogin);
  if (!permits(auth.user.role, "demoCleanup")) return;
  try {
    await deleteDemoLeads(auth.hash);
  } catch {
    throw new Error("Demo lead removal failed");
  }

  revalidatePath("/admin/leads");
}
