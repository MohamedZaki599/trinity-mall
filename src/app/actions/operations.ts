"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { assertAdmin } from "@/lib/auth/session";
import { parseCairoDateTimeLocal } from "@/lib/datetime/cairo";
import { activityKinds, callOutcomes, contactOutcomes, priorities, reminderLevels, taskTypes } from "@/lib/leads/operations";
import { isKey } from "@/lib/leads/pipeline";
import { acknowledgeReminder, changeWork, correctActivity, createWork, recordActivity, workEvents, type OperationResult } from "@/db/operations-writes";

export type OperationState = { result: OperationResult | "idle" | "session" | "server" };

const uuid = z.uuid();
const revisionSchema = z.string().regex(/^\d{1,10}$/).transform(Number).pipe(z.number().int().max(2147483646));
const dateSchema = z.string().transform((value, ctx) => {
  const date = parseCairoDateTimeLocal(value, true);
  if (!date || date.getUTCFullYear() < 2000 || date.getUTCFullYear() > 2100) {
    ctx.addIssue({ code: "custom", message: "Invalid Cairo time" });
    return z.NEVER;
  }
  return date.toISOString();
});
const optionalDate = z.union([z.literal("").transform(() => null), dateSchema, z.null()]);
const optionalUuid = z.union([uuid, z.literal("").transform(() => null), z.null()]);
const text = (max: number, min = 0) => z.string().trim().min(min).max(max).refine((value) => !value.includes("\0"));
const optionalText = (max: number) => z.union([text(max).transform((value) => value || null), z.null()]);
const ids = { lead: uuid };
const operation = { ...ids, operation: uuid };
const existing = { ...ids, id: uuid, revision: revisionSchema };

function fields<T extends z.ZodRawShape>(form: FormData, shape: T) {
  return z.object(shape).safeParse(Object.fromEntries(Object.keys(shape).map((key) => [key, form.get(key)])));
}

export async function submitOperation(_state: OperationState, form: FormData): Promise<OperationState> {
  const auth = await assertAdmin();
  if (!auth.ok) return { result: "session" };
  const fail = { result: "invalid" } as const;
  let result: OperationResult;
  try {
    switch (form.get("intent")) {
      case "activity": {
        const parsed = fields(form, { ...operation, kind: z.string(), occurred: dateSchema, direction: z.string().nullable(),
          outcome: z.string().nullable(), duration: z.union([z.literal("").transform(() => null), z.null(),
            z.string().regex(/^\d{1,5}$/).transform(Number).pipe(z.number().int().min(1).max(86400))]),
          summary: text(1000), followUp: optionalDate });
        if (!parsed.success) return fail;
        const data = parsed.data;
        if (!isKey(activityKinds, data.kind) || Date.parse(data.occurred) > Date.now() ||
          (data.kind !== "call" && (data.duration !== null || data.followUp !== null)) ||
          (data.kind === "note" ? !data.summary : !["incoming", "outgoing"].includes(data.direction ?? "")) ||
          (data.kind !== "note" && !(data.kind === "call" ? callOutcomes : contactOutcomes)
            .some((value) => value === data.outcome))) return fail;
        if (data.followUp && Date.parse(data.followUp) <= Date.now()) return fail;
        result = await recordActivity(auth.hash, {
          ...data, direction: data.kind === "note" ? null : data.direction, outcome: data.kind === "note" ? null : data.outcome,
        });
        break;
      }
      case "correction": {
        const parsed = fields(form, { ...existing, operation: uuid, reason: text(300, 1), summary: text(1000, 1) });
        if (!parsed.success) return fail;
        result = await correctActivity(auth.hash, parsed.data);
        break;
      }
      case "work": {
        const parsed = fields(form, { ...operation, kind: z.enum(["task", "viewing"]), assignee: optionalUuid,
          taskType: optionalText(20), title: text(120, 1), description: text(1000), priority: optionalText(20),
          start: dateSchema, end: optionalDate });
        if (!parsed.success) return fail;
        const data = parsed.data;
        if (data.kind === "task" ? data.end !== null || !isKey(taskTypes, data.taskType ?? "") || !isKey(priorities, data.priority ?? "")
          : !data.end || data.end <= data.start || data.taskType !== null || data.priority !== null) return fail;
        result = await createWork(auth.hash, { ...data, acceptOverlap: form.get("acceptOverlap") === "yes" });
        break;
      }
      case "change": {
        const parsed = fields(form, { ...existing, event: z.enum(workEvents), assignee: optionalUuid, start: optionalDate,
          end: optionalDate, reason: optionalText(300), outcome: optionalText(300), feedback: optionalText(1000), nextAction: optionalText(300) });
        if (!parsed.success) return fail;
        const data = parsed.data;
        if ((["cancelled", "rescheduled", "reassigned"].includes(data.event) && !data.reason) ||
          (data.event === "rescheduled" && (!data.start || (data.end && data.end <= data.start))) ||
          (data.event === "reassigned" && !data.assignee) ||
          (data.event !== "completed" && (data.outcome || data.feedback || data.nextAction))) return fail;
        result = await changeWork(auth.hash, { ...data, acceptOverlap: form.get("acceptOverlap") === "yes" });
        break;
      }
      case "ack": {
        const parsed = fields(form, { ...existing, threshold: z.enum(reminderLevels) });
        if (!parsed.success) return fail;
        result = await acknowledgeReminder(auth.hash, parsed.data);
        break;
      }
      default: return fail;
    }
  } catch {
    console.error("crm_operation_failed");
    return { result: "server" };
  }
  if (result === "saved" || result === "conflict") refresh();
  return { result };
}
