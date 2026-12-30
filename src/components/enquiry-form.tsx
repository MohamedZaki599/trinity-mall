"use client";

import { startTransition, useActionState, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { FaArrowLeft, FaBuilding, FaCheckCircle, FaEnvelope, FaPhone, FaRulerCombined, FaUser } from "react-icons/fa";
import { submitEnquiry } from "@/app/actions/enquiry";
import { POLICY_VERSION } from "@/content/policy";
import { useLanguage } from "@/components/language-provider";
import { trackMetaEvent } from "@/components/meta-pixel";
import { initialEnquiryState, isEnquiryOperationId, type EnquiryState } from "@/lib/leads/state";
import { getOrCaptureLandingAttribution, normalizeLandingAttribution, type InquiryIntent } from "@/lib/leads/attribution";
import type { EnquiryField } from "@/lib/validation/enquiry";

const messages: Record<string, [string, string]> = {
  INVALID_NAME: ["يرجى إدخال اسم صحيح (حرفان على الأقل).", "Enter a valid name (at least two characters)."],
  INVALID_PHONE: ["أدخل رقم هاتف مصريًا صحيحًا.", "Enter a valid Egyptian mobile number."],
  INVALID_EMAIL: ["أدخل بريدًا إلكترونيًا صحيحًا.", "Enter a valid email address."],
  INVALID_CATEGORY: ["اختر نوع الاستفسار.", "Choose an enquiry type."],
  INVALID_BUSINESS: ["اسم النشاط طويل جدًا.", "The activity name is too long."],
  INVALID_AREA: ["أدخل مساحة صحيحة بالمتر.", "Enter a valid area in meters."],
  INVALID_MESSAGE: ["الرسالة طويلة جدًا.", "The message is too long."],
  CONSENT_REQUIRED: ["يرجى تأكيد الموافقة قبل الإرسال.", "Please confirm consent before submitting."],
  RATE_LIMITED: ["تم استلام طلبات كثيرة. حاول بعد قليل.", "Too many submissions. Please try again shortly."],
  SPAM_REJECTED: ["تعذّر إرسال النموذج. حاول مرة أخرى.", "We could not submit the form. Please try again."],
  SERVER_ERROR: ["حدث خطأ غير متوقع. حاول لاحقًا.", "Something went wrong. Please try again later."],
  INVALID_OPERATION: ["تعذّر بدء الإرسال. أعد تحميل الصفحة وحاول مرة أخرى.", "We could not start the submission. Reload the page and try again."],
  OPERATION_CONFLICT: ["تختلف هذه التفاصيل عن الإرسال السابق. أعد إدخال التفاصيل الأصلية أو ابدأ استفسارًا جديدًا.", "These details differ from the previous submission. Re-enter the original details or start a new enquiry."],
};

export type EnquiryContext = {
  intent?: InquiryIntent;
  activity?: string;
  approximateArea?: string;
  sourcePage?: string;
  sourceSection?: string;
};

export function EnquiryForm({ compact = false, initialContext }: { compact?: boolean; initialContext?: EnquiryContext }) {
  const [version, setVersion] = useState(0);
  return <EnquiryFormSession key={version} compact={compact} initialContext={initialContext} restart={() => setVersion((current) => current + 1)} />;
}

function EnquiryFormSession({ compact, initialContext, restart }: { compact: boolean; initialContext?: EnquiryContext; restart: () => void }) {
  const { tr, locale } = useLanguage();
  const storageKey = compact ? "trinity-enquiry-home" : "trinity-enquiry-contact";
  const [session, setSession] = useState({ operationId: "", renderedAt: "", recovered: false });
  const [landing, setLanding] = useState(() => normalizeLandingAttribution({}));
  const submitting = useRef(false);
  const uid = useId();

  useEffect(() => {
    let saved = "";
    try {
      saved = sessionStorage.getItem(storageKey) ?? "";
    } catch {
      // The current form can still be retried when browser storage is unavailable.
    }
    const recovered = isEnquiryOperationId(saved);
    // Initialise browser-only values after hydration and keep them for this mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSession({
      operationId: recovered ? saved : crypto.randomUUID(),
      renderedAt: String(Date.now()),
      recovered,
    });
    setLanding(getOrCaptureLandingAttribution());
  }, [storageKey]);

  function forgetOperation(operationId: FormDataEntryValue | null) {
    try {
      if (sessionStorage.getItem(storageKey) === operationId) sessionStorage.removeItem(storageKey);
    } catch {
      // The in-memory form session can still be reset.
    }
  }

  const [state, formAction, pending] = useActionState(async (previous: EnquiryState, data: FormData) => {
    try {
      let result: EnquiryState;
      try {
        result = await submitEnquiry(previous, data);
      } catch {
        // The server may have committed the enquiry while its response was lost.
        // Retrying with the same operation ID lets the server return the saved result.
        result = await submitEnquiry(previous, data);
      }
      if (result.status === "success") {
        forgetOperation(data.get("operation_id"));
        if (result.trackLead) trackMetaEvent("Lead");
      }
      return result;
    } catch {
      return { status: "error", fields: {}, form: "SERVER_ERROR" } satisfies EnquiryState;
    } finally {
      submitting.current = false;
    }
  }, initialEnquiryState);

  const newEnquiry = (
    <button
      type="button"
      className="button button-gold"
      disabled={pending}
      onClick={() => {
        forgetOperation(session.operationId);
        restart();
      }}
    >
      {tr("ابدأ استفسارًا جديدًا", "Start a new enquiry")}
    </button>
  );

  if (state.status === "success") {
    return (
      <div className="enquiry-form">
        <p className="form-success form-success-v2" role="status">
          <FaCheckCircle size={20} aria-hidden="true" />
          <span>
            {tr(
              "تم استلام استفسارك. سيتواصل معك فريق Trinity Mall قريبًا.",
              "Your enquiry was received. The Trinity Mall team will contact you shortly.",
            )}
          </span>
        </p>
        {newEnquiry}
      </div>
    );
  }

  const fieldError = (name: EnquiryField) => (state.status === "error" ? state.fields[name] : undefined);

  const errorProps = (name: EnquiryField) => {
    const code = fieldError(name);
    return {
      "aria-invalid": code ? true : undefined,
      "aria-describedby": code ? `${uid}-${name}-error` : undefined,
    };
  };

  const fieldMessage = (name: EnquiryField) => {
    const code = fieldError(name);
    if (!code) return null;
    const copy = messages[code] ?? messages.SERVER_ERROR;
    return (
      <span className="field-error" id={`${uid}-${name}-error`}>
        {tr(copy[0], copy[1])}
      </span>
    );
  };

  const categories: Array<[string, string]> = [
    ["buy", tr("شراء / امتلاك", "Buy / own")],
    ["lease", tr("تأجير", "Lease")],
    ["corporate", tr("شراكة مؤسسية", "Corporate partnership")],
    ["general", tr("استفسار عام", "General enquiry")],
  ];

  return (
    <form
      className={`enquiry-form ${compact ? "compact" : ""}`}
      method="post"
      onSubmit={(event) => {
        // Dispatch explicitly so React's automatic form reset does not clear
        // any fields when the server returns an ordinary error result.
        event.preventDefault();
        if (!session.operationId || pending || submitting.current) return;
        const data = new FormData(event.currentTarget);
        const currentLanding = getOrCaptureLandingAttribution();
        for (const [name, value] of Object.entries({
          utm_source: currentLanding.utmSource,
          utm_medium: currentLanding.utmMedium,
          utm_campaign: currentLanding.utmCampaign,
          utm_content: currentLanding.utmContent,
          utm_term: currentLanding.utmTerm,
          landing_page: currentLanding.landingPage,
          referrer: currentLanding.referrer,
        })) data.set(name, value ?? "");
        submitting.current = true;
        try {
          sessionStorage.setItem(storageKey, session.operationId);
        } catch {
          // Keep the operation in the mounted form if storage is unavailable.
        }
        startTransition(() => formAction(data));
      }}
      noValidate
    >
      {session.recovered && (
        <p>{tr(
          "لإعادة محاولة الإرسال السابق، أدخل التفاصيل نفسها. لإرسال طلب مختلف، ابدأ استفسارًا جديدًا.",
          "To retry the previous submission, enter the same details. To send a different request, start a new enquiry.",
        )}</p>
      )}
      <div className="form-grid">
        <label>
          <span className="field-label-row"><FaUser size={12} aria-hidden="true" /> {tr("الاسم الكامل", "Full name")} <em className="field-required">{tr("مطلوب", "required")}</em></span>
          <input
            required
            name="name"
            autoComplete="name"
            placeholder={tr("اكتب اسمك", "Enter your full name")}
            {...errorProps("name")}
          />
          {fieldMessage("name")}
        </label>

        <label>
          <span className="field-label-row"><FaPhone size={12} aria-hidden="true" /> {tr("رقم الهاتف", "Phone number")} <em className="field-required">{tr("مطلوب", "required")}</em></span>
          <input
            required
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="01XXXXXXXXX"
            {...errorProps("phone")}
          />
          {fieldMessage("phone")}
        </label>

        {!compact && (
          <label>
            <span className="field-label-row"><FaEnvelope size={12} aria-hidden="true" /> {tr("البريد الإلكتروني", "Email")} <em>{tr("اختياري", "optional")}</em></span>
            <input
              name="email"
              type="email"
              autoComplete="email"
              placeholder="name@example.com"
              {...errorProps("email")}
            />
            {fieldMessage("email")}
          </label>
        )}

        <label>
          <span className="field-label-row">{tr("ما الذي تبحث عنه؟", "What are you looking for?")} <em className="field-required">{tr("مطلوب", "required")}</em></span>
          <select required name="category" defaultValue={initialContext?.intent === "rent" ? "lease" : initialContext?.intent ?? ""} {...errorProps("category")}>
            <option value="" disabled>
              {tr("اختر المسار", "Choose a path")}
            </option>
            {categories.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          {fieldMessage("category")}
        </label>

        <label>
          <span className="field-label-row"><FaBuilding size={12} aria-hidden="true" /> {tr("طبيعة النشاط", "Business activity")} <em className="field-optional">{tr("اختياري", "optional")}</em></span>
          <input
            name="business"
            maxLength={200}
            defaultValue={initialContext?.activity ?? ""}
            placeholder={tr("مثال: كافيه، مكتب، صيدلية، معرض", "e.g. café, office, services")}
          />
        </label>

        <label>
          <span className="field-label-row"><FaRulerCombined size={12} aria-hidden="true" /> {tr("المساحة التقريبية", "Desired area")} <em>{tr("اختياري", "optional")}</em></span>
          <input
            name="area"
            defaultValue={initialContext?.approximateArea ?? ""}
            inputMode="numeric"
            placeholder={tr("تبدأ من 20 متر", "from 20 meters")}
            {...errorProps("area")}
          />
          {fieldMessage("area")}
        </label>

        {!compact && (
          <label className="full-width">
            <span className="field-label-row">{tr("رسالة إضافية", "Additional note")} <em className="field-optional">{tr("اختياري", "optional")}</em></span>
            <textarea
              name="message"
              rows={4}
              placeholder={tr(
                "شاركنا ما تحتاجه أو أي تفاصيل مهمة.",
                "Tell us what you need or share any relevant details.",
              )}
              {...errorProps("message")}
            />
            {fieldMessage("message")}
          </label>
        )}
      </div>

      <label className="consent">
        <input type="checkbox" name="consent" {...errorProps("consent")} />
        <span>
          <em className="field-required">{tr("مطلوب", "required")}</em>{" "}
          {tr(
            "أوافق على احتفاظ Trinity Mall ببياناتي والتواصل معي بخصوص استفساري وفق ",
            "I agree to Trinity Mall storing my details and contacting me about my enquiry under the ",
          )}<Link href="/privacy">{tr("سياسة الخصوصية", "Privacy Policy")}</Link> ({POLICY_VERSION}).
        </span>
      </label>
      {fieldMessage("consent")}

      <div className="hp-field" aria-hidden="true">
        <label>
          Company website
          <input name="company_website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="rendered_at" value={session.renderedAt} />
      <input type="hidden" name="operation_id" value={session.operationId} />
      <input type="hidden" name="utm_source" value={landing.utmSource ?? ""} />
      <input type="hidden" name="utm_medium" value={landing.utmMedium ?? ""} />
      <input type="hidden" name="utm_campaign" value={landing.utmCampaign ?? ""} />
      <input type="hidden" name="utm_content" value={landing.utmContent ?? ""} />
      <input type="hidden" name="utm_term" value={landing.utmTerm ?? ""} />
      <input type="hidden" name="landing_page" value={landing.landingPage ?? ""} />
      <input type="hidden" name="referrer" value={landing.referrer ?? ""} />
      <input type="hidden" name="source_page" value={initialContext?.sourcePage ?? "/contact"} />
      <input type="hidden" name="source_section" value={initialContext?.sourceSection ?? "contact-form"} />

      {state.status === "error" && state.form && (
        <p className="form-error" role="alert">
          {tr(messages[state.form]?.[0] ?? messages.SERVER_ERROR[0], messages[state.form]?.[1] ?? messages.SERVER_ERROR[1])}
        </p>
      )}

      <div className="form-submit">
        <button className="button button-gold" type="submit" disabled={pending || !session.operationId}>
          <span>
            {pending
              ? tr("جارٍ الإرسال…", "Sending…")
              : tr("أرسل الاستفسار", "Send enquiry")}
          </span>
          <FaArrowLeft size={13} aria-hidden="true" />
        </button>
        <span role="status" className="sr-only">{pending ? tr("جارٍ الإرسال…", "Sending…") : ""}</span>
        {(session.recovered || (state.status === "error"
          && (state.form === "OPERATION_CONFLICT" || state.form === "SERVER_ERROR"))) && newEnquiry}
        <p>
          {tr(
            "بياناتك تُستخدم للرد على استفسارك فقط.",
            "Your details are used only to respond to your enquiry.",
          )}
        </p>
      </div>
    </form>
  );
}
