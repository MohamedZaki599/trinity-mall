"use client";

import { useState, useTransition } from "react";
import { changeStage, type FormResult } from "@/app/actions/pipeline";
import { useLanguage } from "@/components/language-provider";
import type { CrmRole } from "@/db/schema";
import { destinations, lossReasons, reviewLabel, stages, type PipelineStage, type Stage } from "@/lib/leads/pipeline";

export function StatusSelect({ id, stage, version, role, onSaved }: {
  id: string; stage: PipelineStage; version: number; role: CrmRole;
  onSaved?: () => void;
}) {
  const { tr } = useLanguage();
  const [selected, setSelected] = useState<Stage | null>(null);
  const [result, setResult] = useState<FormResult["result"]>("idle");
  const [reason, setReason] = useState("");
  const [lossCode, setLossCode] = useState("");
  const [pending, startTransition] = useTransition();
  const available = destinations(stage, role);
  const stageLabel = stage === "review" ? reviewLabel : stages[stage];

  function save(destination: Stage) {
    setResult("idle");
    startTransition(async () => {
      try {
        const { result: outcome } = await changeStage(id, version, destination, lossCode, reason);
        setResult(outcome);
        if (outcome === "saved") onSaved?.();
      } catch {
        setResult("server");
      }
      setSelected(null);
      setLossCode("");
      setReason("");
    });
  }

  if (!available.length) return <span>{tr(...stageLabel)}</span>;

  return (
    <div className="crm-stage-control" aria-busy={pending}>
      <select
        aria-label={tr("حالة الاستفسار", "Lead status")}
        value={selected ?? stage}
        disabled={pending}
        onChange={(event) => {
          const next = event.target.value as Stage;
          setResult("idle");
          if (next === stage) setSelected(null);
          else if (next === "lost" || stage === "lost") setSelected(next);
          else save(next);
        }}
      >
        <option value={stage}>{tr(...stageLabel)}</option>
        {available.map((option) => <option key={option} value={option}>{tr(...stages[option])}</option>)}
      </select>
      {selected && (
        <form onSubmit={(event) => { event.preventDefault(); save(selected); }}>
          {selected === "lost" && <label>
            {tr("سبب فقدان الفرصة", "Loss reason")}
            <select value={lossCode} onChange={(event) => setLossCode(event.target.value)} required>
              <option value="">{tr("اختر السبب", "Select a reason")}</option>
              {Object.entries(lossReasons).map(([key, label]) => <option key={key} value={key}>{tr(...label)}</option>)}
            </select>
          </label>}
          <label>
            {stage === "lost" ? tr("سبب إعادة الفتح", "Reopening reason") : tr("توضيح السبب", "Reason details")}
            <input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={300}
              required={stage === "lost" || lossCode === "other"} />
          </label>
          <button type="submit" className="button button-outline" disabled={pending}>{tr("حفظ المرحلة", "Save stage")}</button>
          <button type="button" className="text-cta" disabled={pending} onClick={() => setSelected(null)}>{tr("إلغاء", "Cancel")}</button>
        </form>
      )}
      {pending && <span role="status">{tr("جارٍ الحفظ…", "Saving…")}</span>}
      {result === "saved" && <span role="status">{tr("تم حفظ المرحلة.", "Stage saved.")}</span>}
      {result !== "idle" && result !== "saved" && (
        <span role="alert">{result === "conflict"
          ? tr("تغيرت المرحلة أو البيانات. راجع السجل المحدّث.", "Unable to update status. The lead changed. Review its current stage.")
          : tr("تعذّر تحديث الحالة.", "Unable to update status.")}</span>
      )}
    </div>
  );
}
