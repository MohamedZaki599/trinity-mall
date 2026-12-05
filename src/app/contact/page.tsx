"use client";
import { EnquiryForm } from "@/components/enquiry-form";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { useLanguage } from "@/components/language-provider";
import { unverifiedContact, publishedLocation } from "@/content/project";

export default function ContactPage() {
  const { tr } = useLanguage();
  return (
    <>
      <SiteHeader />
      <main className="inner-page contact-page v2-page" id="main">
        <section className="contact-intro">
          <span>01</span>
          <div>
            <p className="kicker">{tr("طلب معلومات وزيارة موقع", "REQUEST INFORMATION & SITE VISIT")}</p>
            <h1>{tr("ابدأ من احتياجك.\nثم حدّد الخطوة التالية.", "Start with your need.\nThen define the next step.")}</h1>
            <p>
              {tr(
                "أجب عن الأسئلة الأساسية لنفهم ما تبحث عنه، وسيتواصل معك الفريق وفق سياسة الخصوصية.",
                "Answer the essential questions so we can understand what you need. The team will follow up under our Privacy Policy.",
              )}
            </p>
          </div>
        </section>

        <section
          aria-label={tr("بيانات التواصل الرسمية", "Official contact details")}
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))",
            gap: "16px",
            marginBottom: "42px",
            maxWidth: "930px",
          }}
        >
          <div style={{ border: "1px solid var(--line)", background: "var(--surface)", padding: "20px 22px", borderRadius: "4px" }}>
            <p className="kicker" style={{ marginBottom: "10px" }}>{tr("الهاتف المباشر وواتساب", "DIRECT PHONE & WHATSAPP")}</p>
            <p style={{ margin: "0 0 8px", fontWeight: 700, fontSize: "16px" }}>
              <a href={`tel:${unverifiedContact.primaryPhoneTel}`} dir="ltr" style={{ color: "var(--ivory)" }}>
                {unverifiedContact.primaryPhone}
              </a>{" "}
              <small style={{ color: "var(--gold-light)", fontWeight: 400, fontSize: "12px" }}>{tr("(أساسي)", "(Primary)")}</small>
            </p>
            <p style={{ margin: "0 0 10px", color: "var(--muted)", fontSize: "15px" }}>
              <a href={`tel:${unverifiedContact.secondaryPhoneTel}`} dir="ltr">
                {unverifiedContact.secondaryPhone}
              </a>
            </p>
            <p style={{ margin: 0, fontSize: "13px" }}>
              <a
                href={`https://wa.me/${unverifiedContact.whatsappPhone}?text=${encodeURIComponent("مرحباً، أريد الاستفسار عن وحدات ترينتي مول التجارية")}`}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: "var(--gold-light)", fontWeight: 700 }}
              >
                {tr("تواصل عبر واتساب", "Chat on WhatsApp")} ↗
              </a>
            </p>
          </div>

          <div style={{ border: "1px solid var(--line)", background: "var(--surface)", padding: "20px 22px", borderRadius: "4px" }}>
            <p className="kicker" style={{ marginBottom: "10px" }}>{tr("التواصل الإلكتروني", "ONLINE & HOURS")}</p>
            <p style={{ margin: "0 0 8px", fontWeight: 700, fontSize: "15px" }}>
              <a href={`mailto:${unverifiedContact.email}`} dir="ltr" style={{ color: "var(--ivory)" }}>
                {unverifiedContact.email}
              </a>
            </p>
            <p style={{ margin: "0 0 8px", fontSize: "14px" }}>
              <a
                href={unverifiedContact.facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                dir="ltr"
                style={{ color: "var(--gold-light)", fontWeight: 700 }}
              >
                Facebook: {unverifiedContact.facebookHandle}
              </a>
            </p>
            <p style={{ margin: 0, color: "var(--muted)", fontSize: "13px", lineHeight: 1.6 }}>
              {tr(unverifiedContact.workingHoursAr, unverifiedContact.workingHoursEn)}
            </p>
          </div>

          <div style={{ border: "1px solid var(--line)", background: "var(--surface)", padding: "20px 22px", borderRadius: "4px" }}>
            <p className="kicker" style={{ marginBottom: "10px" }}>{tr("الموقع", "LOCATION")}</p>
            <p style={{ margin: "0 0 10px", fontWeight: 700, fontSize: "15px", lineHeight: 1.6 }}>
              {tr(publishedLocation, "New Assiut City — opposite Traffic Dept.")}
            </p>
            <p style={{ margin: 0, fontSize: "13px" }}>
              <a
                href={unverifiedContact.googleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: "var(--gold-light)", fontWeight: 700 }}
              >
                {tr("افتح الموقع على الخريطة", "Open on Google Maps")} ↗
              </a>
            </p>
          </div>

          <div style={{ border: "1px solid var(--line)", background: "var(--surface)", padding: "20px 22px", borderRadius: "4px" }}>
            <p className="kicker" style={{ marginBottom: "10px" }}>{tr("الأسعار والسداد", "PRICING & PAYMENT")}</p>
            <p style={{ margin: "0 0 8px", fontWeight: 700, fontSize: "15px" }}>
              {tr(unverifiedContact.priceNoteAr, unverifiedContact.priceNoteEn)}
            </p>
            <p style={{ margin: 0, color: "var(--muted)", fontSize: "13px", lineHeight: 1.6 }}>
              {tr(unverifiedContact.paymentTermsAr, unverifiedContact.paymentTermsEn)}
            </p>
          </div>
        </section>

        <section className="contact-form-shell">
          <EnquiryForm />
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
