"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createManualLead, hasDuplicate, restoreLead, transitionLead, updateCustomer, type WriteResult } from "@/db/pipeline-writes";
import { assertAdmin } from "@/lib/auth/session";
import { isKey, lossReasons, stages } from "@/lib/leads/pipeline";
import { crmPhone, manualMetadata, parseCustomer, reasonText, revision } from "@/lib/validation/crm-lead";

export type FormResult = { result: WriteResult | "idle" | "server" | "session"; duplicate?: boolean };

async function run(write: () => Promise<WriteResult>, id?: string): Promise<FormResult> {
  try {
    const result = await write();
    if (result === "saved" || result === "conflict") {
      revalidatePath("/admin/leads");
      if (id) revalidatePath(`/admin/leads/${id}`);
    }
    return { result };
  } catch {
    console.error("crm_pipeline_write_failed");
    return { result: "server" };
  }
}

export async function createManual(_state: FormResult, form: FormData): Promise<FormResult> {
  const auth = await assertAdmin();
  if (!auth.ok) return { result: "session" };
  const customer = parseCustomer(form);
  const metadata = manualMetadata.safeParse({
    operation: form.get("operation"), source: form.get("source"), locale: form.get("locale"),
    assignee: auth.user.role === "representative" ? null : form.get("assignee"),
  });
  if (!customer.success || !customer.data.unitType || !metadata.success) return { result: "invalid" };

  const { operation, source, assignee, locale } = metadata.data;
  let duplicate = false;
  const result = await run(async () => {
    duplicate = await hasDuplicate(auth.hash, customer.data.phone);
    return createManualLead(auth.hash, customer.data, operation, source, assignee || null, locale);
  });
  return result.result === "saved" ? { ...result, duplicate } : result;
}

export async function checkDuplicate(phone: string): Promise<{ duplicate: boolean; valid: boolean }> {
  const auth = await assertAdmin();
  const parsed = crmPhone.safeParse(phone);
  if (!auth.ok || !parsed.success) return { duplicate: false, valid: false };
  try {
    return { duplicate: await hasDuplicate(auth.hash, parsed.data), valid: true };
  } catch {
    return { duplicate: false, valid: false };
  }
}

export async function editCustomer(_state: FormResult, form: FormData): Promise<FormResult> {
  const auth = await assertAdmin();
  if (!auth.ok) return { result: "session" };
  const id = z.uuid().safeParse(form.get("id"));
  const version = revision.safeParse(form.get("version"));
  const customer = parseCustomer(form);
  if (!id.success || !version.success || !customer.success) return { result: "invalid" };
  return run(() => updateCustomer(auth.hash, id.data, version.data, customer.data), id.data);
}

export async function changeStage(id: string, version: number, destination: string, lossCode = "", reason = ""): Promise<FormResult> {
  const auth = await assertAdmin();
  if (!auth.ok) redirect("/admin/login?reason=session");
  const note = reasonText.safeParse(reason);
  if (!z.uuid().safeParse(id).success || !Number.isInteger(version) || version < 0 || version > 2147483647 ||
      typeof destination !== "string" || !isKey(stages, destination) || !note.success ||
      destination === "reserved" || destination === "won" ||
      (destination === "lost" && (!isKey(lossReasons, lossCode) || (lossCode === "other" && !note.data)))) {
    return { result: "invalid" };
  }
  return run(() => transitionLead(auth.hash, id, version, destination, lossCode || null, note.data), id);
}

export async function restore(_state: FormResult, form: FormData): Promise<FormResult> {
  const auth = await assertAdmin();
  if (!auth.ok) return { result: "session" };
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return { result: "invalid" };
  return run(() => restoreLead(auth.hash, id.data), id.data);
}
