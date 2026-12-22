"use client";

import { createTarget, setTargetActive } from "@/app/actions/targets";
import { useLanguage } from "@/components/language-provider";
import { formatCairoDateTime } from "@/lib/datetime/cairo";
import { targetDirections, targetMetrics, targetPeriods, type TargetChange, type TargetRow } from "@/lib/leads/target-metrics";

export function CrmTargetSettings({ operation, result, page, people, targets, history }: {
  operation: string; result: string; page: number;
  people: { id: string; name: string }[]; targets: TargetRow[]; history: TargetChange[];
}) {
  const { tr, locale } = useLanguage();
  return <>
    <h1>{tr("أهداف المبيعات", "Sales targets")}</h1>
    {result === "saved" && <p role="status">{tr("تم حفظ التغيير.", "Change saved.")}</p>}
    {result === "invalid" && <p role="alert">{tr("راجع المقياس والموظف والفترة والقيمة.", "Check the metric, assignee, dates and goal.")}</p>}
    {result === "unavailable" && <p role="alert">{tr("تعذر حفظ التغيير. حدّث الصفحة قبل إعادة المحاولة.", "Change unavailable. Refresh before retrying.")}</p>}
    <section className="crm-report-section">
      <h2>{tr("إضافة هدف", "Add target")}</h2>
      <form action={createTarget} className="lead-filters">
        <input type="hidden" name="id" value={operation} />
        <label>{tr("النطاق", "Scope")}<select name="scope"><option value="team">{tr("الفريق", "Team")}</option>
          <option value="person">{tr("فردي", "Individual")}</option></select></label>
        <label>{tr("الموظف للهدف الفردي", "Staff member for individual target")}<select name="user">
          <option value="">{tr("اختر موظفًا", "Choose staff member")}</option>
          {people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
        </select></label>
        <label>{tr("المقياس", "Metric")}<select name="metric">
          {Object.entries(targetMetrics).map(([key, label]) => <option key={key} value={key}>{tr(...label)}</option>)}
        </select></label>
        <label>{tr("دورة القياس", "Measurement period")}<select name="cadence" defaultValue="monthly">
          {Object.entries(targetPeriods).map(([key, label]) => <option key={key} value={key}>{tr(...label)}</option>)}
        </select></label>
        <label>{tr("الحد", "Threshold")}<select name="direction">
          {Object.entries(targetDirections).map(([key, label]) => <option key={key} value={key}>{tr(...label)}</option>)}
        </select></label>
        <label>{tr("الهدف", "Goal")}<input type="number" name="goal" min="0" max="1000000" required /></label>
        <label>{tr("من", "From")}<input type="date" name="from" required /></label>
        <label>{tr("إلى", "Through")}<input type="date" name="to" required /></label>
        <button className="button button-primary" type="submit">{tr("حفظ هدف غير نشط", "Save inactive target")}</button>
      </form>
      <p>{tr("الفترات شاملة لتاريخ النهاية وبتوقيت القاهرة، وبحد أقصى ٣٦٦ يومًا.",
        "Dates are inclusive in Cairo and limited to 366 days.")}</p>
    </section>
    <section className="crm-report-section">
      <h2>{tr("الأهداف المحفوظة", "Saved targets")}</h2>
      {!targets.length && <p>{tr("لا توجد أهداف.", "No targets.")}</p>}
      <ul className="crm-operation-list">
        {targets.slice(0, 25).map((target) => <li key={target.id} data-target-id={target.id}>
          {tr(...targetMetrics[target.metric])} · <bdi>{target.staff ?? tr("الفريق", "Team")}</bdi> ·{" "}
          {tr(...targetPeriods[target.cadence])} · {tr(...targetDirections[target.direction])} {target.goal} ·{" "}
          <bdi>{target.from} – {target.to}</bdi> · {target.active ? tr("نشط", "Active") : tr("غير نشط", "Inactive")}
          <form action={setTargetActive}>
            <input type="hidden" name="id" value={target.id} />
            <input type="hidden" name="active" value={target.active ? "no" : "yes"} />
            <button className="text-cta" type="submit">{target.active ? tr("إيقاف", "Deactivate") : tr("تفعيل", "Activate")}</button>
          </form>
        </li>)}
      </ul>
    </section>
    <section className="crm-report-section">
      <h2>{tr("سجل تغييرات الأهداف", "Target change history")}</h2>
      {!history.length && <p>{tr("لا توجد تغييرات.", "No changes.")}</p>}
      <ul className="crm-operation-list">
        {history.slice(0, 25).map((change) => <li key={change.id}>
          {change.action === "crm.target_created" ? tr("إضافة هدف", "Target created")
            : change.active ? tr("تفعيل الهدف", "Target activated") : tr("إيقاف الهدف", "Target deactivated")}
          {" · "}<bdi>{change.actor}</bdi>{" · "}<bdi>{change.target}</bdi>{" · "}
          <time dateTime={change.at}>{formatCairoDateTime(new Date(change.at), locale)}</time>
        </li>)}
      </ul>
    </section>
    <nav className="lead-toolbar-actions" aria-label={tr("صفحات الأهداف", "Target pages")}>
      {page > 1 && <a href={`/admin/targets?page=${page - 1}`}>{tr("السابق", "Previous")}</a>}
      {(targets.length > 25 || history.length > 25) && <a href={`/admin/targets?page=${page + 1}`}>{tr("التالي", "Next")}</a>}
    </nav>
  </>;
}
