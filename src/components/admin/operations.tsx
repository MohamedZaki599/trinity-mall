"use client";

import { startTransition, useActionState, useRef, useState, type ReactNode } from "react";
import { submitOperation, type OperationState } from "@/app/actions/operations";
import { changeStage } from "@/app/actions/pipeline";
import { useLanguage } from "@/components/language-provider";
import type { ReminderRow, TimelineEntry, WorkRow } from "@/db/operations-reads";
import { formatCairoDate, formatCairoDateTime, formatCairoDateTimeInput } from "@/lib/datetime/cairo";
import { activityKinds, callOutcomes, contactOutcomes, outcomes, priorities, suggestedStage, taskTypes, workStates, type WorkKind } from "@/lib/leads/operations";
import { isKey, stages, type Labels, type PipelineStage } from "@/lib/leads/pipeline";

type Staff = { id: string; name: string }[];
type StageContext = { stage: PipelineStage; version: number };
const feedback: Record<OperationState["result"], Labels> = {
  idle: ["", ""], saved: ["تم الحفظ.", "Saved."], replay: ["تم حفظ هذه العملية مسبقًا.", "This operation was already saved."],
  conflict: ["تغيّر السجل. راجعه ثم أعد المحاولة.", "This record changed. Review it and try again."],
  unavailable: ["السجل أو الحساب غير متاح.", "This record or staff account is unavailable."],
  invalid: ["تحقق من البيانات والموعد بتوقيت القاهرة والإجراء المسموح.", "Check the fields, Cairo time and permitted action."],
  overlap: ["يتداخل الموعد مع معاينة أخرى لهذا المسؤول. راجع التوقيت أو أكّد المتابعة.",
    "This time overlaps another viewing for this staff member. Review the time or confirm to continue."],
  session: ["انتهت الجلسة. سجّل الدخول مرة أخرى.", "Your session expired. Sign in again."],
  server: ["تعذر الحفظ. حاول مرة أخرى.", "Could not save. Try again."],
};

function OperationForm({ lead, intent, children, label, row, onCancel }:
  { lead: string; intent: string; children: ReactNode; label: Labels;
    row?: { id: string; revision: number }; onCancel?: () => void }) {
  const { tr } = useLanguage();
  const operation = useRef<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const identityKey = (data: FormData) => `trinity-work-operation:${lead}:${intent}:${intent === "work" ? data.get("kind") : row?.id ?? ""}`;
  const [state, run, pending] = useActionState<OperationState, FormData>(async (previous, data) => {
    data.set("intent", intent);
    data.set("lead", lead);
    if (row) {
      data.set("id", row.id);
      data.set("revision", String(row.revision));
    }
    let result: OperationState;
    try {
      result = await submitOperation(previous, data);
    } catch {
      return { result: "server" };
    }
    if (result.result === "saved" || result.result === "replay") {
      if (operation.current === data.get("operation")) {
        operation.current = null;
        try {
          sessionStorage.removeItem(identityKey(data));
        } catch {
          // The in-memory identity still guards submits within this document.
        }
      }
      if (intent !== "activity") form.current?.reset();
    }
    return result;
  }, { result: "idle" });
  return <>
    <form className="crm-operation-form" ref={form} onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      if (intent === "change" && data.get("event") === "cancelled" &&
        !window.confirm(tr("إلغاء هذا العنصر؟ سيُسجل الإلغاء في سجل الاستفسار.",
          "Cancel this item? The cancellation will be recorded in the enquiry history."))) return;
      if (["activity", "work", "correction"].includes(intent)) {
        const key = identityKey(data);
        try {
          operation.current ??= sessionStorage.getItem(key);
          operation.current ??= crypto.randomUUID();
          sessionStorage.setItem(key, operation.current);
        } catch {
          operation.current ??= crypto.randomUUID();
        }
        data.set("operation", operation.current);
      }
      startTransition(() => run(data));
    }}>
      {children}
      {state.result === "overlap" && <label><input type="checkbox" name="acceptOverlap" value="yes" required />
        {tr("تأكيد المتابعة رغم التداخل", "Continue despite overlap")}</label>}
      <button className="text-cta" disabled={pending} type="submit">{pending ? tr("جارٍ الحفظ…", "Saving…") : tr(...label)}</button>
      {onCancel && <button className="crm-form-cancel" disabled={pending} type="button" onClick={onCancel}>
        {tr("إغلاق دون حفظ", "Close without saving")}
      </button>}
      <p role="status" aria-live="polite">{tr(...feedback[state.result])}</p>
    </form>
    {state.result === "session" && <a href="/admin/login">{tr("تسجيل الدخول", "Sign in")}</a>}
  </>;
}

function StageSuggestion({ lead, stage, suggestion }: { lead: string; stage: StageContext; suggestion: keyof typeof stages }) {
  const { tr } = useLanguage();
  const [result, run, pending] = useActionState(() => changeStage(lead, stage.version, suggestion), null);
  return <form action={run}>
    <button type="submit" className="text-cta" disabled={pending}>
      {tr("تأكيد تغيير المرحلة إلى", "Confirm stage change to")} {tr(...stages[suggestion])}
    </button>
    {result && <p role="status">{result.result === "saved" ? tr("تم تغيير المرحلة.", "Stage changed.")
      : tr("لم تتغير المرحلة. راجع المرحلة الحالية.", "The stage could not be changed. Review the current stage.")}</p>}
  </form>;
}

export function TextField({ name, label, required, max, multiline = false, value }: {
  name: string; label: Labels; required?: boolean; max: number; multiline?: boolean; value?: string;
}) {
  const { tr } = useLanguage();
  return <label>{tr(...label)}{multiline
    ? <textarea name={name} maxLength={max} required={required} rows={2} defaultValue={value} />
    : <input type="text" name={name} maxLength={max} required={required} defaultValue={value} />}</label>;
}

export function SelectField({ name, label, options, value, all }: {
  name: string; label: Labels; options: Record<string, Labels>; value?: string; all?: Labels;
}) {
  const { tr } = useLanguage();
  return <label>{tr(...label)}<select name={name} defaultValue={value}>
    {all && <option value="">{tr(...all)}</option>}
    {Object.entries(options).map(([key, option]) => <option key={key} value={key}>{tr(...option)}</option>)}
  </select></label>;
}

function DateTime({ name, label, value, required = true }: {
  name: string; label: Labels; value?: string; required?: boolean;
}) {
  const { tr } = useLanguage();
  return <label>{tr(...label)}<input type="datetime-local" name={name} defaultValue={value} required={required} /></label>;
}

export function StaffField({ staff, value, allowSelf = false, filter = false }: {
  staff: Staff; value?: string; allowSelf?: boolean; filter?: boolean;
}) {
  const { tr } = useLanguage();
  return <label>{tr("المسؤول", "Responsible staff")}<select name={filter ? "staff" : "assignee"} defaultValue={value}>
    {allowSelf && <option value="">{tr("حسابي", "Me")}</option>}
    {filter && <option value="">{tr("الكل", "All staff")}</option>}
    {staff.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}
  </select></label>;
}

const summaryLabel: Labels = ["ملخص داخلي", "Internal summary"];
const reasonLabel: Labels = ["السبب", "Reason"];
const startsLabel: Labels = ["بداية المعاينة (القاهرة)", "Viewing start (Cairo)"];
const endsLabel: Labels = ["نهاية المعاينة (القاهرة)", "Viewing end (Cairo)"];
const dueLabel: Labels = ["موعد المتابعة (القاهرة)", "Due time (Cairo)"];
const kindLabel: Record<WorkKind, Labels> = { task: ["مهمة متابعة", "Follow-up task"], viewing: ["معاينة", "Viewing"] };

function ActivityForm({ lead, now }: { lead: string; now: string }) {
  const { tr } = useLanguage();
  const [kind, setKind] = useState("call");
  return <details><summary>{tr("تسجيل نشاط", "Record activity")}</summary>
    <OperationForm lead={lead} intent="activity" label={["حفظ النشاط", "Save activity"]}>
      <label>{tr("نوع النشاط", "Activity type")}<select name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
        {Object.entries(activityKinds).map(([key, label]) => <option key={key} value={key}>{tr(...label)}</option>)}
      </select></label>
      <DateTime name="occurred" label={["وقت النشاط (القاهرة)", "Occurrence time (Cairo)"]} value={now} />
      {kind !== "note" && <>
        <SelectField key={kind} name="outcome" label={["النتيجة", "Outcome"]}
          options={Object.fromEntries((kind === "call" ? callOutcomes : contactOutcomes).map((key) => [key, outcomes[key]]))} />
        <SelectField name="direction" label={["اتجاه التواصل", "Direction"]} options={{ incoming: ["وارد", "Incoming"], outgoing: ["صادر", "Outgoing"] }} />
      </>}
      {kind === "call" && <>
        <label>{tr("المدة بالثواني (اختياري)", "Duration in seconds (optional)")}<input name="duration" type="number" min={1} max={86400} /></label>
      </>}
      <TextField name="summary" label={summaryLabel} multiline max={1000} required={kind === "note"} />
      {kind === "call" && <DateTime name="followUp" label={["إنشاء متابعة في (اختياري)", "Create follow-up due (optional)"]} required={false} />}
    </OperationForm>
  </details>;
}

function NewWork({ lead, kind, staff }: { lead: string; kind: WorkKind; staff: Staff | null }) {
  const { tr } = useLanguage();
  const panel = useRef<HTMLDetailsElement>(null);
  const appointment = kind === "viewing";
  const label: Labels = appointment ? ["جدولة معاينة", "Schedule viewing"] : ["إنشاء مهمة", "Create task"];
  return <details id={appointment ? "new-viewing" : "new-task"} ref={panel}><summary>{tr(...label)}</summary>
    <OperationForm lead={lead} intent="work" label={label} onCancel={() => panel.current?.removeAttribute("open")}>
      <input type="hidden" name="kind" value={kind} />
      <TextField name="title" label={["العنوان", "Title"]} required max={120} />
      {staff && <StaffField staff={staff} allowSelf />}
      {!appointment && <>
        <SelectField name="taskType" label={["نوع المهمة", "Task type"]} options={taskTypes} />
        <SelectField name="priority" label={["الأولوية", "Priority"]} options={priorities} value="normal" />
      </>}
      <DateTime name="start" label={appointment ? startsLabel : dueLabel} />
      {appointment && <DateTime name="end" label={endsLabel} />}
      <TextField name="description" label={appointment ? ["ملاحظات التحضير", "Preparation notes"] : ["الوصف", "Description"]} max={1000} multiline />
    </OperationForm>
  </details>;
}

const eventLabels: Record<string, Labels> = {
  created: ["إنشاء", "Created"], started: ["بدء", "Start"], confirmed: ["تأكيد", "Confirm"],
  completed: ["إكمال", "Complete"], no_show: ["تسجيل عدم الحضور", "Record no-show"],
  cancelled: ["إلغاء", "Cancel"], rescheduled: ["إعادة الجدولة", "Reschedule"],
  reassigned: ["إعادة التعيين", "Reassign"],
};

function WorkActions({ work, staff }: { work: WorkRow; staff: Staff | null }) {
  const { tr } = useLanguage();
  const appointment = work.kind === "viewing";
  const available = [
    ...(work.suspended ? [] : [
      ...(work.state === "pending" ? ["started"] : []),
      ...(work.state === "scheduled" ? ["confirmed"] : []),
      "completed", ...(appointment ? ["no_show"] : []),
    ]),
    "rescheduled", "cancelled", ...(staff?.length ? ["reassigned"] : []),
  ];
  return <details className="crm-work-actions"><summary>{tr("إجراءات المهمة أو المعاينة", "Task or viewing actions")}</summary>
    <div className="crm-work-action-menu">{available.map((event) => <details key={event} className={`crm-work-action-option${event === "cancelled" ? " is-destructive" : ""}`}>
      <summary>{tr(...eventLabels[event])}</summary>
      <OperationForm lead={work.leadId} intent="change" label={eventLabels[event]} row={work}>
        <input name="event" type="hidden" value={event} />
        {event === "reassigned" && staff && <StaffField staff={staff} value={work.assignee ?? undefined} />}
        {["rescheduled", "cancelled", "reassigned"].includes(event) && <TextField name="reason" label={reasonLabel} required max={300} />}
        {event === "rescheduled" && <>
          <DateTime name="start" label={appointment ? startsLabel : dueLabel} value={formatCairoDateTimeInput(new Date(work.starts))} />
          {appointment && <DateTime name="end" label={endsLabel} value={formatCairoDateTimeInput(work.ends ? new Date(work.ends) : null)} />}
        </>}
        {event === "completed" && appointment && <>
          <TextField name="outcome" label={["نتيجة المعاينة", "Viewing outcome"]} required max={300} />
          <TextField name="feedback" label={["تعليق العميل", "Customer feedback"]} max={1000} multiline />
          <TextField name="nextAction" label={["الخطوة التالية", "Next action"]} max={300} />
        </>}
      </OperationForm>
    </details>)}</div>
  </details>;
}

export function WorkList({ rows, staff, actions = true, showLead = true, emptyMessage }: {
  rows: WorkRow[]; staff: Staff | null; actions?: boolean; showLead?: boolean; emptyMessage?: Labels;
}) {
  const { tr, locale } = useLanguage();
  if (!rows.length) return <p className="crm-work-empty">{emptyMessage ? tr(...emptyMessage) : tr("لا توجد نتائج.", "No matching work.")}</p>;
  const today = formatCairoDate(new Date());
  return <ul className="crm-operation-list crm-work-list">{rows.map((work) => {
    const isToday = formatCairoDate(new Date(work.starts)) === today;
    return <li key={work.id} id={`work-${work.id}`} className={`crm-work-card${work.overdue ? " is-overdue" : ""}${isToday ? " is-today" : ""}`}>
    <div className="crm-work-card-heading"><strong className="crm-work-title"><bdi>{work.title}</bdi></strong>
      <span className={`crm-work-status status-${work.state}`}>{isKey(workStates, work.state) ? tr(...workStates[work.state]) : work.state}</span>
      {work.overdue && <span className="crm-work-status status-overdue">{work.kind === "viewing"
        ? tr("النتيجة مطلوبة", "Outcome needed") : tr("متأخرة", "Overdue")}</span>}
      {isToday && <span className="crm-work-status status-today">{tr("اليوم", "Today")}</span>}
    </div>
    <p className="crm-work-kind">{tr(...kindLabel[work.kind])}</p>
    {showLead && <> · <a href={`/admin/leads/${work.leadId}?workId=${work.id}#work-${work.id}`}><bdi>{work.leadName}</bdi></a></>}
    <p className="crm-work-time"><time dateTime={work.starts}>{formatCairoDateTime(new Date(work.starts), locale)}</time>
      {work.ends && <> – <time dateTime={work.ends}>{formatCairoDateTime(new Date(work.ends), locale)}</time></>}
      {work.priority && isKey(priorities, work.priority) && <> · {tr(...priorities[work.priority])}</>}
      {work.suspended && <> · {tr("معلقة بعد الأرشفة", "Suspended after archival")}</>}</p>
    <p className="crm-work-assignee"><bdi>{work.assigneeName ?? tr("غير معيّن", "Unassigned")}</bdi>{work.needsReview &&
      <> · {tr("تحتاج إلى مراجعة المسؤولية", "Responsibility needs review")}</>}</p>
    {work.description && <p className="crm-work-notes"><bdi>{work.description}</bdi></p>}
    {actions && work.canEdit && <WorkActions work={work} staff={staff} />}
  </li>;})}</ul>;
}

function Timeline({ rows, lead, canCorrect, management }: {
  rows: TimelineEntry[]; lead: string; canCorrect: boolean; management: boolean;
}) {
  const { tr, locale } = useLanguage();
  const when = (date: string) => formatCairoDateTime(new Date(date), locale);
  const value = (value: string | null) => value && isKey(stages, value) ? tr(...stages[value]) : value ?? "—";
  const kind = (entry: TimelineEntry) => {
    if (isKey(activityKinds, entry.kind)) return tr(...activityKinds[entry.kind]);
    if (isKey(kindLabel, entry.kind)) return tr(...kindLabel[entry.kind]);
    return entry.kind === "stage" ? tr("تغيير المرحلة", "Stage transition") : tr("تغيير المسؤول", "Assignment change");
  };
  if (!rows.length) return <p>{tr("لا توجد أنشطة مسجلة.", "No recorded activity.")}</p>;
  return <ol className="crm-operation-list crm-timeline">{rows.map((entry) => <li key={entry.id} id={`activity-${entry.id}`}
    className={entry.kind === "stage" ? "crm-timeline-stage" : undefined}>
    <strong>{kind(entry)}</strong> · {entry.source === "system" ? tr("حدث تشغيلي", "Operational event")
      : entry.source === "correction" ? tr("تصحيح", "Correction") : tr("تسجيل يدوي", "Manually recorded")}
    {entry.event && isKey(eventLabels, entry.event) && <> · {tr(...eventLabels[entry.event])}</>}
    <p><bdi>{when(entry.at)}</bdi>{entry.actor && <> · <bdi>{entry.actor}</bdi></>}
      {entry.source === "manual" && <> · {tr("وقت التسجيل", "Recorded")} <bdi>{when(entry.recorded)}</bdi></>}</p>
    {entry.direction && <p>{entry.direction === "incoming" ? tr("وارد", "Incoming") : tr("صادر", "Outgoing")}
      {entry.duration && <> · {entry.duration} {tr("ثانية", "seconds")}</>}</p>}
    {entry.outcome && <p>{isKey(outcomes, entry.outcome) ? tr(...outcomes[entry.outcome]) : <bdi>{entry.outcome}</bdi>}</p>}
    {entry.text && <p><bdi>{entry.text}</bdi></p>}
    {entry.reason && <p>{tr(...reasonLabel)} · <bdi>{entry.reason}</bdi></p>}
    {(entry.from || entry.to) && <p><bdi>{value(entry.from)} → {value(entry.to)}</bdi></p>}
    {entry.starts && <p><bdi>{when(entry.starts)}{entry.ends && ` – ${when(entry.ends)}`}</bdi></p>}
    {entry.event === "rescheduled" && entry.previousStarts && <p>{tr("الموعد السابق", "Previous schedule")} ·
      <bdi>{when(entry.previousStarts)}{entry.previousEnds && ` – ${when(entry.previousEnds)}`}</bdi></p>}
    {entry.feedback && <p>{tr("تعليق العميل", "Customer feedback")} · <bdi>{entry.feedback}</bdi></p>}
    {entry.nextAction && <p>{tr("الخطوة التالية", "Next action")} · <bdi>{entry.nextAction}</bdi></p>}
    {entry.source === "correction" && <a href={`/admin/leads/${lead}?activityId=${entry.subject}#activity-${entry.subject}`}>
      {tr("الإدخال الأصلي والتصحيحات", "Original entry and corrections")}</a>}
    {entry.source === "manual" && canCorrect && (management || entry.actorIsViewer) && entry.revision !== null &&
      <details><summary>{tr("إضافة تصحيح", "Add correction")}</summary>
        <OperationForm lead={lead} intent="correction" row={{ id: entry.id, revision: entry.revision }} label={["حفظ التصحيح", "Save correction"]}>
          <TextField name="reason" label={reasonLabel} max={300} required />
          <TextField name="summary" label={["التصحيح", "Correction"]} max={1000} multiline required />
        </OperationForm>
      </details>}
  </li>)}</ol>;
}

export function Pagination({ page, previous, next }: { page: number; previous?: string; next?: string }) {
  const { tr } = useLanguage();
  return <nav className="pagination" aria-label={tr("صفحات النتائج", "Result pages")}>
    {previous && <a href={previous}>{tr("السابق", "Previous")}</a>}
    <span>{page}</span>{next && <a href={next}>{tr("التالي", "Next")}</a>}
  </nav>;
}

export function LeadOperations({ lead, archived, management, staff, stage, now, work, timeline, workItem, workPage, activityPage, activityId }: {
  lead: string; archived: boolean; management: boolean; staff: Staff | null; stage: StageContext; now: string;
  work: { rows: WorkRow[]; more: boolean }; timeline: { rows: TimelineEntry[]; more: boolean };
  workItem?: WorkRow; workPage: number; activityPage: number; activityId?: string;
}) {
  const { tr } = useLanguage();
  const latest = timeline.rows[0];
  const suggestionEvent = latest?.source === "manual" && ["connected", "interested", "not_interested", "callback"].includes(latest.outcome ?? "")
    ? "contact" : latest?.kind === "viewing" && latest.event === "created" ? "schedule"
      : latest?.kind === "viewing" && latest.event === "completed" ? "complete" : null;
  const suggestion = !archived && !activityId && activityPage === 1 && suggestionEvent ? suggestedStage(stage.stage, suggestionEvent) : null;
  const activityFilter = activityId ? `&activityId=${activityId}` : "";
  return <div className="crm-operations">
    <section>
      <h2>{tr("المهام والمعاينات", "Tasks and viewings")}</h2>
      {!archived && <>
        <NewWork lead={lead} kind="task" staff={staff} />
        <NewWork lead={lead} kind="viewing" staff={staff} />
      </>}
      <WorkList rows={workItem ? [workItem, ...work.rows.filter((row) => row.id !== workItem.id)] : work.rows}
        staff={staff} showLead={false} emptyMessage={["لا توجد مهام أو معاينات بعد. استخدم زري إنشاء مهمة أو جدولة معاينة أعلاه.",
          "No tasks or viewings yet. Use Create task or Schedule viewing above."]} />
      <Pagination page={workPage}
        previous={workPage > 1 ? `?work=${workPage - 1}&activity=${activityPage}` : undefined}
        next={work.more ? `?work=${workPage + 1}&activity=${activityPage}` : undefined} />
    </section>
    <section>
      <h2>{tr("التسلسل الزمني للأنشطة", "Activity timeline")}</h2>
      {activityId && <a href={`/admin/leads/${lead}`}>{tr("عرض كل الأنشطة", "All activities")}</a>}
      {!archived && <ActivityForm lead={lead} now={now} />}
      {suggestion && <StageSuggestion lead={lead} stage={stage} suggestion={suggestion} />}
      {!archived && latest?.kind === "viewing" && latest.event === "no_show" && <a href="#new-task">
        {tr("إنشاء متابعة للمعاينة الفائتة", "Create a follow-up for the missed viewing")}</a>}
      <Timeline rows={timeline.rows} lead={lead} canCorrect={!archived} management={management} />
      <Pagination page={activityPage}
        previous={activityPage > 1 ? `?activity=${activityPage - 1}&work=${workPage}${activityFilter}` : undefined}
        next={timeline.more ? `?activity=${activityPage + 1}&work=${workPage}${activityFilter}` : undefined} />
    </section>
  </div>;
}

export function ReminderList({ rows, unread }: { rows: ReminderRow[]; unread: number }) {
  const { tr, locale } = useLanguage();
  return <>
    <p>{tr("التذكيرات غير المقروءة", "Unread reminders")} · {unread}</p>
    {rows.length ? <ul className="crm-operation-list">{rows.map((row) => <li key={row.id}>
      <a href={`/admin/leads/${row.leadId}?workId=${row.id}#work-${row.id}`}><bdi>{row.title} · {row.leadName}</bdi></a>
      <p><bdi>{formatCairoDateTime(new Date(row.starts), locale)}</bdi> · {
        row.threshold === "day" ? tr("خلال ٢٤ ساعة", "Within 24 hours") :
          row.threshold === "hour" ? tr("خلال ساعة", "Within one hour") :
            row.kind === "viewing" ? tr("نتيجة المعاينة تحتاج إلى مراجعة", "Viewing outcome needs review") : tr("متأخرة", "Overdue")
      }</p>
      {row.acknowledged ? <p>{tr("تمت المراجعة", "Acknowledged")}</p> :
        <OperationForm lead={row.leadId} intent="ack" row={{ id: row.id, revision: row.scheduleRevision }} label={["تمت المراجعة", "Acknowledge"]}>
          <input type="hidden" name="threshold" value={row.threshold} />
        </OperationForm>}
    </li>)}</ul> : <p>{tr("لا توجد تذكيرات.", "No reminders.")}</p>}
  </>;
}
