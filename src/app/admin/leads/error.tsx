"use client";

import { useLanguage } from "@/components/language-provider";

export default function ErrorPage({ reset }: { reset: () => void }) {
  const { tr } = useLanguage();
  return (
    <main className="inner-page dashboard-page">
      <p role="alert">{tr("تعذّر تحميل بيانات العملاء.", "Unable to load the lead desk.")}</p>
      <button className="button button-outline" onClick={reset}>{tr("حاول مرة أخرى", "Try again")}</button>
    </main>
  );
}
