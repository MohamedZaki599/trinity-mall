"use client";

/* eslint-disable @next/next/no-html-link-for-pages -- Protected CRM navigation requests fresh document authorization. */

import { useLanguage } from "@/components/language-provider";

export default function MissingLead() {
  const { tr } = useLanguage();
  return <main className="inner-page dashboard-page">
    <h1>{tr("الاستفسار غير متاح", "Enquiry unavailable")}</h1>
    <a href="/admin/leads">{tr("العودة إلى الاستفسارات", "Back to enquiries")}</a>
  </main>;
}
