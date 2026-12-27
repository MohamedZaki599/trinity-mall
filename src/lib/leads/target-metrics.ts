import type { Labels } from "./pipeline";

export const targetMetrics = {
  calls: ["المكالمات المسجلة", "Recorded calls"],
  contacts: ["عمليات التواصل الناجحة", "Successful contacts"],
  tasks_completed: ["المهام المكتملة", "Completed tasks"],
  viewings_completed: ["المعاينات المكتملة", "Completed viewings"],
  first_attempt_minutes: ["وسيط دقائق أول محاولة", "Median minutes to first attempt"],
  first_contact_minutes: ["وسيط دقائق أول تواصل ناجح", "Median minutes to first successful contact"],
  on_time_tasks: ["المهام المكتملة في موعدها (٪)", "On-time among completed tasks (%)"],
  viewing_attendance: ["حضور المعاينات (٪)", "Viewing attendance (%)"],
  no_future_followup: ["عملاء دون متابعة قادمة", "Leads without future follow-up"],
} satisfies Record<string, Labels>;
export type TargetMetric = keyof typeof targetMetrics;

export const targetPeriods = {
  daily: ["يومي", "Daily"], weekly: ["أسبوعي", "Weekly"], monthly: ["شهري", "Monthly"],
} satisfies Record<string, Labels>;
export const targetDirections = {
  minimum: ["حد أدنى", "Minimum"], maximum: ["حد أقصى", "Maximum"],
} satisfies Record<string, Labels>;
export type TargetPeriod = keyof typeof targetPeriods;
export type TargetDirection = keyof typeof targetDirections;

export type TargetRow = {
  id: string;
  userId: string | null;
  staff: string | null;
  metric: TargetMetric;
  cadence: TargetPeriod;
  direction: TargetDirection;
  goal: number;
  from: string;
  to: string;
  active: boolean;
};

export type TargetProgress = TargetRow & { actual: number | null; cycleFrom: string; cycleTo: string };
export type TargetChange = { action: string; id: string; target: string; at: string; actor: string; active: boolean };
