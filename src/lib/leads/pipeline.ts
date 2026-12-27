import type { CrmRole } from "@/db/schema";

export const stages = {
  new: ["عميل جديد", "New"],
  contacted: ["تم التواصل", "Contacted"],
  qualified: ["عميل مؤهل", "Qualified"],
  viewing_scheduled: ["معاينة مجدولة", "Viewing scheduled"],
  viewing_completed: ["تمت المعاينة", "Viewing completed"],
  negotiation: ["تفاوض", "Negotiation"],
  reserved: ["تم الحجز", "Reserved"],
  won: ["تم التعاقد", "Won"],
  nurturing: ["متابعة مستقبلية", "Nurturing"],
  lost: ["فرصة مفقودة", "Lost"],
} satisfies Record<string, Labels>;

export type Labels = [string, string];
export type Stage = keyof typeof stages;
export type PipelineStage = Stage | "review";
export const reviewLabel: Labels = ["يتطلب المراجعة", "Review required"];
export const stageKeys = Object.keys(stages) as Stage[];

export const transitions = {
  new: ["contacted", "qualified", "negotiation", "nurturing", "lost"],
  contacted: ["qualified", "viewing_scheduled", "negotiation", "nurturing", "lost"],
  qualified: ["contacted", "viewing_scheduled", "negotiation", "nurturing", "lost"],
  viewing_scheduled: ["qualified", "viewing_completed", "nurturing", "lost"],
  viewing_completed: ["qualified", "viewing_scheduled", "negotiation", "nurturing", "lost"],
  negotiation: ["contacted", "qualified", "viewing_scheduled", "nurturing", "lost"],
  reserved: [],
  won: [],
  nurturing: ["contacted", "qualified", "viewing_scheduled", "negotiation", "lost"],
  lost: ["new", "contacted", "qualified", "nurturing"],
  review: [],
} satisfies Record<PipelineStage, Stage[]>;

export function destinations(stage: PipelineStage, role: CrmRole): readonly Stage[] {
  return stage === "lost" && role === "representative" ? [] : transitions[stage];
}

export const sources = {
  website: ["الموقع الإلكتروني", "Website"],
  telephone: ["الهاتف", "Telephone"],
  whatsapp: ["واتساب", "WhatsApp"],
  direct_visit: ["زيارة مباشرة", "Direct visit"],
  advertising: ["إعلان", "Advertising"],
  referral: ["إحالة", "Referral"],
  other: ["أخرى", "Other"],
} satisfies Record<string, Labels>;
export type LeadSource = keyof typeof sources;

export const unitTypes = {
  commercial: ["تجاري", "Commercial"],
  administrative: ["إداري", "Administrative"],
} satisfies Record<string, Labels>;
export type UnitType = keyof typeof unitTypes;

export const timeframes = {
  within_3_months: ["خلال ٣ أشهر", "Within 3 months"],
  within_6_months: ["٣ إلى ٦ أشهر", "3–6 months"],
  later: ["بعد ٦ أشهر", "After 6 months"],
  undecided: ["غير محدد", "Undecided"],
} satisfies Record<string, Labels>;
export type Timeframe = keyof typeof timeframes;

export const lossReasons = {
  price_mismatch: ["السعر غير مناسب", "Price mismatch"],
  insufficient_budget: ["الميزانية غير كافية", "Insufficient budget"],
  area_mismatch: ["المساحة غير مناسبة", "Area mismatch"],
  unit_type_mismatch: ["نوع الوحدة غير مناسب", "Unit type mismatch"],
  location_mismatch: ["الموقع غير مناسب", "Location mismatch"],
  unable_to_contact: ["تعذّر التواصل", "Unable to contact"],
  purchase_postponed: ["تأجيل الشراء", "Purchase postponed"],
  chose_another_property: ["اختيار عقار آخر", "Chose another property"],
  no_longer_interested: ["لم يعد مهتمًا", "No longer interested"],
  other: ["أخرى", "Other"],
} satisfies Record<string, Labels>;

export function isKey<T extends object>(map: T, value: string): value is Extract<keyof T, string> {
  return Object.hasOwn(map, value);
}
