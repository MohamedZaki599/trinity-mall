import type { Labels, PipelineStage } from "./pipeline";
import { transitions } from "./pipeline";

export const activityKinds = {
  call: ["مكالمة", "Phone call"], whatsapp: ["واتساب", "WhatsApp"], email: ["بريد إلكتروني", "Email"],
  walk_in: ["زيارة مباشرة", "Walk-in visit"], meeting: ["اجتماع", "Meeting"], note: ["ملاحظة داخلية", "Internal note"],
} satisfies Record<string, Labels>;

export const outcomes = {
  connected: ["تم التواصل", "Connected"], no_answer: ["لم يرد", "No answer"],
  unavailable: ["الهاتف غير متاح", "Phone unavailable"], busy: ["مشغول", "Busy"],
  invalid_number: ["رقم غير صحيح", "Invalid number"], callback: ["طلب معاودة الاتصال", "Callback requested"],
  interested: ["مهتم", "Interested"], not_interested: ["غير مهتم", "Not interested"],
  attempted: ["محاولة تواصل", "Contact attempted"],
} satisfies Record<string, Labels>;

export const callOutcomes = ["connected", "no_answer", "unavailable", "busy", "invalid_number", "callback", "interested", "not_interested"] as const;
export const contactOutcomes = ["connected", "attempted", "callback", "interested", "not_interested"] as const;
export const priorities = {
  urgent: ["عاجلة", "Urgent"], high: ["مرتفعة", "High"], normal: ["عادية", "Normal"], low: ["منخفضة", "Low"],
} satisfies Record<string, Labels>;
export const taskTypes = {
  call: activityKinds.call, whatsapp: activityKinds.whatsapp, email: activityKinds.email,
  meeting: activityKinds.meeting, other: ["أخرى", "Other"],
} satisfies Record<string, Labels>;
export const workStates = {
  pending: ["معلقة", "Pending"], in_progress: ["قيد التنفيذ", "In progress"], completed: ["مكتملة", "Completed"],
  cancelled: ["ملغاة", "Cancelled"], scheduled: ["مجدولة", "Scheduled"], confirmed: ["مؤكدة", "Confirmed"],
  no_show: ["لم يحضر", "No-show"], rescheduled: ["أعيدت الجدولة", "Rescheduled"],
} satisfies Record<string, Labels>;
export const openStates = ["pending", "in_progress", "scheduled", "confirmed"] as const;
export const reminderLevels = ["day", "hour", "overdue"] as const;
export type ReminderLevel = (typeof reminderLevels)[number];
export type WorkKind = "task" | "viewing";

export function suggestedStage(stage: PipelineStage, event: "contact" | "schedule" | "complete") {
  const next = { contact: "contacted", schedule: "viewing_scheduled", complete: "viewing_completed" } as const;
  if (event === "contact" && stage !== "new" && stage !== "nurturing") return null;
  if (event === "schedule" && (stage === "negotiation" || stage === "viewing_completed")) return null;
  if (stage === "lost" || !(transitions[stage] as readonly string[]).includes(next[event])) return null;
  return next[event];
}
