"use client";

import { useLanguage } from "@/components/language-provider";

export default function Loading() {
  const { tr } = useLanguage();
  return <main className="inner-page dashboard-page"><p role="status">{tr("جارٍ التحميل…", "Loading enquiries…")}</p></main>;
}
