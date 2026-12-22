import type { Labels } from "./pipeline";

export const reportPresets = {
  today: ["اليوم", "Today"],
  yesterday: ["أمس", "Yesterday"],
  week: ["آخر ٧ أيام", "Last 7 days"],
  days30: ["آخر ٣٠ يومًا", "Last 30 days"],
  days90: ["آخر ٩٠ يومًا", "Last 90 days"],
  month: ["هذا الشهر", "This month"],
  lastMonth: ["الشهر الماضي", "Last month"],
  custom: ["فترة مخصصة", "Custom range"],
} satisfies Record<string, Labels>;

export const assessmentKinds = {
  task: ["مهمة", "Task"],
  viewing: ["معاينة", "Viewing"],
} satisfies Record<string, Labels>;

export const reportSections = {
  leads: ["العملاء المحتملون", "Leads"],
  pipeline: ["مراحل البيع الحالية", "Current pipeline"],
  funnel: ["انتقالات المراحل المسجلة", "Historical stage transitions"],
  sources: ["المصادر خلال الفترة", "Sources in period"],
  staff: ["توزيع العملاء والمهام والنشاط حسب الموظف", "Staff leads, workload and activity"],
  activity: ["النشاط والتواصل", "Activity and contact"],
  tasks: ["المهام والمتابعات", "Tasks and follow-ups"],
  viewings: ["المعاينات", "Viewings"],
  losses: ["الفرص المفقودة خلال الفترة", "Lost opportunities in period"],
  notifications: ["صحة قائمة الإشعارات", "Notification queue health"],
} satisfies Record<string, Labels>;

export const metricLabels = {
  total: ["إجمالي العملاء المحتملين", "Total leads"],
  new_today: ["عملاء جدد اليوم", "New leads today"],
  new_period: ["عملاء جدد خلال الفترة", "New leads in period"],
  unassigned: ["بدون مسؤول", "Unassigned leads"],
  no_contact: ["بانتظار تواصل ناجح مسجل", "Without recorded successful contact"],
  qualified: ["مؤهلة", "Qualified leads"],
  negotiating: ["قيد التفاوض", "Leads in negotiation"],
  lost_current: ["فرص مفقودة حاليًا", "Current lost opportunities"],
  no_followup: ["عملاء دون متابعة قادمة", "Leads without future follow-up"],
  inactive_leads: ["عملاء لدى موظفين غير نشطين", "Leads assigned to inactive staff"],
  activities: ["الأنشطة المسجلة", "Recorded activities"],
  calls: ["المكالمات", "Calls"],
  contacts: ["عمليات التواصل الناجحة", "Successful contacts"],
  first_attempt: ["وسيط الدقائق حتى أول محاولة", "Median minutes to first attempt"],
  first_contact: ["وسيط الدقائق حتى أول تواصل ناجح", "Median minutes to first successful contact"],
  average_attempt: ["متوسط الدقائق حتى أول محاولة", "Average minutes to first attempt"],
  average_contact: ["متوسط الدقائق حتى أول تواصل ناجح", "Average minutes to first successful contact"],
  attempt_samples: ["عملاء لهم وقت محاولة مقاس", "Leads with measured attempt time"],
  contact_samples: ["عملاء لهم وقت تواصل مقاس", "Leads with measured successful contact time"],
  today_tasks: ["مهام مفتوحة اليوم", "Open tasks today"],
  overdue: ["مهام متأخرة", "Overdue tasks"],
  followups: ["مهام متابعة قادمة", "Upcoming follow-up tasks"],
  until_viewing: ["معاينات خلال ٧ أيام", "Upcoming viewings within 7 days"],
  waiting_viewing: ["معاينات سابقة دون نتيجة", "Past viewings awaiting outcome"],
  attendance_rate: ["نسبة حضور المعاينات (٪)", "Viewing attendance (%)"],
  inactive_work: ["عمل مفتوح لموظفين غير نشطين", "Open work assigned to inactive staff"],
  review_work: ["عمل مفتوح يحتاج إلى مراجعة", "Open work requiring review"],
  open_work: ["العمل المفتوح", "Open work"],
  tasks_completed: ["المهام المكتملة", "Completed tasks"],
  viewings_completed: ["المعاينات المكتملة", "Completed viewings"],
  lost_leads: ["عملاء دخلوا مرحلة الفقد", "Distinct leads entering lost"],
  pending: ["في الانتظار", "Pending"],
  processing: ["قيد المعالجة", "Processing"],
  retrying: ["بانتظار إعادة المحاولة", "Retrying"],
  sent: ["قبله مزود البريد", "Provider accepted"],
  failed: ["فشل", "Failed"],
  uncertain: ["نتيجة غير مؤكدة", "Uncertain"],
  oldest_due: ["عمر أقدم عنصر مستحق بالدقائق", "Oldest due item in minutes"],
  expired_lease: ["حجوزات معالجة منتهية", "Expired processing leases"],
  unknown: ["غير محدد", "Unknown"],
} satisfies Record<string, Labels>;

export type ReportSection = keyof typeof reportSections;
export type MetricRow = {
  section: ReportSection;
  key: string;
  label: string | null;
  value: number | null;
  previous: number | null;
  period: boolean;
};
export type ReportData = {
  rows: MetricRow[];
  people: { id: string; name: string }[];
  schedule: { id: string; lead: string; title: string; kind: keyof typeof assessmentKinds; starts: string }[];
};
