"use client";

import {
  FaCalendarAlt,
  FaClock,
  FaEnvelope,
  FaFacebookF,
  FaMapMarkerAlt,
  FaPhone,
  FaWhatsapp,
} from "react-icons/fa";
import { EnquiryForm } from "@/components/enquiry-form";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { useLanguage } from "@/components/language-provider";
import { publishedLocation, unverifiedContact } from "@/content/project";

const WHATSAPP_URL =
  `https://wa.me/${unverifiedContact.whatsappPhone}?text=` +
  encodeURIComponent("مرحباً، أريد الاستفسار عن وحدات ترينتي مول التجارية");

export default function ContactPage() {
  const { tr } = useLanguage();

  return (
    <>
      <SiteHeader />
      <main className="inner-page contact-page-v2" id="main">
        <section className="contact-hero-v2">
          <p className="kicker">تواصل معنا واحجز معاينة</p>
          <h1>
            ابدأ استفسارك مع <span dir="ltr">Trinity Mall</span>
          </h1>
          <p className="contact-hero-lead">
            وحدات تجارية وإدارية تبدأ من 20 متر بتسليم فوري في أسيوط الجديدة — مقدم 50٪ والباقي على
            سنة أو سنتين، والسعر عند المعاينة والتفاوض.
          </p>
        </section>

        <section className="contact-cards-grid" aria-label="معلومات التواصل الرسمية">
          <article className="contact-info-card">
            <span className="contact-card-icon" aria-hidden="true">
              <FaPhone size={18} />
            </span>
            <h2>أرقام الهاتف</h2>
            <p className="contact-card-primary">
              <a href={`tel:${unverifiedContact.primaryPhoneTel}`} dir="ltr">
                {unverifiedContact.primaryPhone}
              </a>
            </p>
            <p className="contact-card-secondary">
              <span>رقم بديل: </span>
              <a href={`tel:${unverifiedContact.secondaryPhoneTel}`} dir="ltr">
                {unverifiedContact.secondaryPhone}
              </a>
            </p>
          </article>

          <article className="contact-info-card">
            <span className="contact-card-icon" aria-hidden="true">
              <FaWhatsapp size={20} />
            </span>
            <h2>واتساب وفيسبوك</h2>
            <p className="contact-card-primary">
              <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer">
                تواصل عبر واتساب
              </a>
            </p>
            <p className="contact-card-secondary">
              <a
                href={unverifiedContact.facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="contact-social-inline"
              >
                <FaFacebookF size={13} aria-hidden="true" />
                <span dir="ltr">{unverifiedContact.facebookHandle}</span>
              </a>
            </p>
          </article>

          <article className="contact-info-card">
            <span className="contact-card-icon" aria-hidden="true">
              <FaEnvelope size={18} />
            </span>
            <h2>البريد الإلكتروني</h2>
            <p className="contact-card-primary">
              <a href={`mailto:${unverifiedContact.email}`} dir="ltr">
                {unverifiedContact.email}
              </a>
            </p>
            <p className="contact-card-secondary">
              <FaClock size={13} aria-hidden="true" />{" "}
              <span>{tr(unverifiedContact.workingHoursAr, unverifiedContact.workingHoursEn)}</span>
            </p>
          </article>

          <article className="contact-info-card">
            <span className="contact-card-icon" aria-hidden="true">
              <FaMapMarkerAlt size={18} />
            </span>
            <h2>العنوان والافتتاح</h2>
            <p className="contact-card-primary">{publishedLocation}</p>
            <p className="contact-card-secondary">
              <FaCalendarAlt size={13} aria-hidden="true" />{" "}
              <span>الافتتاح الرسمي: {unverifiedContact.openingDateAr}</span>
            </p>
          </article>
        </section>

        <section className="contact-layout-split">
          <div className="contact-form-panel">
            <h2>أرسل استفسارك الآن</h2>
            <p className="contact-form-sub">
              سجّل بياناتك ليتم التواصل معك وتنسيق موعد المعاينة الميدانية.
            </p>
            <EnquiryForm />
          </div>

          <aside className="contact-map-panel" aria-label="موقع المول على خرائط جوجل">
            <h2>موقعنا في أسيوط الجديدة</h2>
            <p>{publishedLocation}</p>
            <div className="contact-map-frame">
              <iframe
                src={unverifiedContact.googleMapsEmbedUrl}
                title="موقع Trinity Mall على خرائط جوجل"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                allowFullScreen
              />
            </div>
            <a
              className="button button-outline contact-map-btn"
              href={unverifiedContact.googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <FaMapMarkerAlt size={14} aria-hidden="true" />
              <span>افتح في خرائط جوجل</span>
            </a>
          </aside>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
