"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { permits } from "@/db/crm-auth";
import { changeStaff, createStaff } from "@/db/crm-staff";
import { crmRoles } from "@/db/schema";
import { hashPassword, normalizeLogin, validLogin, validPassword } from "@/lib/auth/credentials.mjs";
import { assertAdmin } from "@/lib/auth/session";

export type StaffResult = "ok" | "last_owner" | "unavailable" | "invalid" | "unauthorized" | "server";

export async function saveStaff(_previous: StaffResult | null, form: FormData): Promise<StaffResult> {
  const auth = await assertAdmin();
  if (!auth.ok || !permits(auth.user.role, "staff")) return "unauthorized";

  const operation = form.get("operation");
  const role = z.enum(crmRoles).safeParse(form.get("role"));
  const password = String(form.get("password") ?? "");
  try {
    let result: StaffResult;
    if (operation === "create") {
      const login = normalizeLogin(String(form.get("email") ?? ""));
      const name = z.string().trim().min(1).max(120).safeParse(form.get("name"));
      if (!name.success || !role.success || !validLogin(login) || !validPassword(password)) return "invalid";
      result = await createStaff(auth.hash, login, name.data, role.data, await hashPassword(password))
        ? "ok" : "unavailable";
    } else {
      const id = z.uuid().safeParse(form.get("id"));
      if (!id.success) return "invalid";
      switch (operation) {
        case "role":
          if (!role.success) return "invalid";
          result = await changeStaff(auth.hash, id.data, operation, role.data);
          break;
        case "password":
          if (!validPassword(password)) return "invalid";
          result = await changeStaff(auth.hash, id.data, operation, await hashPassword(password));
          break;
        case "deactivate":
        case "reactivate":
        case "revoke":
          result = await changeStaff(auth.hash, id.data, operation, null);
          break;
        default:
          return "invalid";
      }
    }
    if (result === "ok") {
      revalidatePath("/admin/staff");
      revalidatePath("/admin/leads");
    }
    return result;
  } catch {
    console.error("crm_staff_write_failed");
    return "server";
  }
}
