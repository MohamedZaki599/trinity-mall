"use client";

import { useLanguage } from "@/components/language-provider";

export default function AdminError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { tr } = useLanguage();
  return <main id="main" className="inner-page dashboard-page" role="alert">
    <section className="crm-error-state">
      <h1>{tr("تعذّر تحميل مساحة إدارة العملاء", "CRM workspace could not be loaded")}</h1>
      <p>{tr("قد تكون الجلسة انتهت أو تعذّر تحميل البيانات. أعد المحاولة أو سجّل الدخول مجددًا.",
        "Your session may have expired or the data could not be loaded. Try again or sign in again.")}</p>
      <button className="button button-primary" type="button" onClick={reset}>{tr("إعادة المحاولة", "Try again")}</button>
      <a className="text-cta" href="/admin/login">{tr("تسجيل الدخول", "Sign in")}</a>
    </section>
  </main>;
}
