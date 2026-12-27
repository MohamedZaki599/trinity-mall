"use client";

import { useLanguage } from "@/components/language-provider";

export default function LoadingWork() {
  const { tr } = useLanguage();
  return <main className="inner-page dashboard-page">
    <p role="status">{tr("جارٍ تحميل مساحة العمل…", "Loading work workspace…")}</p>
  </main>;
}
