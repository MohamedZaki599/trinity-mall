"use client";
import { useActionState } from "react";
import Link from "next/link";
import { useLanguage } from "@/components/language-provider";
import { verifyMfa, type MfaState } from "@/app/admin/login/mfa/actions";

export function MfaForm({ secret, next }: { secret?: string; next: string }) {
  const { tr, locale, setLocale } = useLanguage();
  const [state, action, pending] = useActionState<MfaState, FormData>(verifyMfa, {});
  return <section className="section container narrow crm-mfa-shell">
    <h1>{tr("التحقق بخطوتين", "Multi-factor authentication")}</h1>
    <button className="text-cta" type="button" onClick={() => setLocale(locale === "ar" ? "en" : "ar")}>{tr("English", "العربية")}</button>
    {state.done ? <>
      <h2>{tr("رموز الاسترداد", "Recovery codes")}</h2>
      <p>{tr("احفظ هذه الرموز في مكان آمن. يظهر كل رمز مرة واحدة ويستخدم مرة واحدة فقط.", "Save these codes securely. They are shown once and each can be used only once.")}</p>
      <pre dir="ltr" data-testid="recovery-codes">{state.codes?.join("\n")}</pre>
      <Link href={next}>{tr("تم الحفظ — متابعة", "Saved — continue")}</Link>
    </> : <form action={action} className="enquiry-form">
      {secret && <>
        <p>{tr("أضف مفتاح الإعداد يدويًا في تطبيق المصادقة: رمز من ٦ أرقام يتغير كل ٣٠ ثانية. ثم أدخل الرمز للتأكيد.", "Add this setup key manually in your authenticator: six digits, changing every 30 seconds. Then enter the code to confirm.")}</p>
        <code dir="ltr" data-testid="mfa-setup-key">{secret}</code>
      </>}
      <label>{tr("رمز التحقق أو الاسترداد", "Verification or recovery code")}
        <input name="code" autoComplete="one-time-code" required maxLength={32} dir="ltr" /></label>
      {!secret && <label><input type="checkbox" name="recovery" value="yes" />
        {tr("استخدام رمز استرداد لإعداد جهاز جديد", "Use a recovery code to enroll a new device")}</label>}
      <input type="hidden" name="next" value={next} />
      {state.error && <p role="alert">{state.error === "limited"
        ? tr("محاولات كثيرة. انتظر ١٥ دقيقة.", "Too many attempts. Wait 15 minutes.")
        : tr("الرمز غير صالح أو انتهت الجلسة. حاول مجددًا أو سجل الدخول.", "Invalid code or expired session. Try again or sign in.")}</p>}
      <button className="button button-gold" disabled={pending}>{tr("تأكيد", "Verify")}</button>
      <Link href="/admin/login">{tr("العودة لتسجيل الدخول", "Back to sign in")}</Link>
    </form>}
  </section>;
}
