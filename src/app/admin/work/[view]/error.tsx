"use client";

import { useLanguage } from "@/components/language-provider";

export default function WorkError({ retry }: { retry: () => void }) {
  const { tr } = useLanguage();
  return <main className="inner-page dashboard-page">
    <p role="alert">{tr("تعذّر تحميل مساحة العمل.", "Unable to load the work workspace.")}</p>
    <button type="button" className="button button-outline" onClick={retry}>{tr("حاول مرة أخرى", "Try again")}</button>
  </main>;
}
