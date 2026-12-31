"use client";

import Link from "next/link";
import {
  FaArrowLeft,
  FaBroadcastTower,
  FaBuilding,
  FaCar,
  FaCheckCircle,
  FaCoffee,
  FaPhone,
  FaStore,
  FaUniversity,
  FaWhatsapp,
} from "react-icons/fa";
import { Reveal } from "@/components/reveal";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { useLanguage } from "@/components/language-provider";
import { publishedLocation, unverifiedContact, whatsappEnquiryMessage } from "@/content/project";

const WHATSAPP_URL =
  `https://wa.me/${unverifiedContact.whatsappPhone}?text=` +
  encodeURIComponent(whatsappEnquiryMessage);

const sectors = [
  {
    icon: FaUniversity,
    title: "البنوك والمؤسسات المالية",
    desc: "مقرات وفروع رئيسية بواجهات واضحة على المحور الرئيسي في أسيوط الجديدة.",
  },
  {
    icon: FaBroadcastTower,
    title: "شركات الاتصالات والخدمات",
    desc: "أرسل احتياج شركتك ونوع الخدمات والمساحة التقريبية.",
  },
  {
    icon: FaCar,
    title: "معارض السيارات والتوكيلات الكبرى",
    desc: "شاركنا نوع المعرض ومتطلبات النشاط والمساحة التقريبية.",
  },
  {
    icon: FaStore,
    title: "العلامات التجارية والتجزئة",
    desc: "محلات وعلامات تجارية بمساحات تبدأ من 20 م²، وفق المخطط المعتمد ومتطلبات النشاط.",
  },
  {
    icon: FaCoffee,
    title: "المطاعم والكافيهات",
    desc: "التسليم هيكل مفتوح لتجهيز كل علامة هويتها. الواجهات الزجاجية مركبة في بعض الأدوار، والزجاج المتبقي موجود بالموقع لاستكمال الأعمال.",
  },
];

const approvedHighlights = [
  "مساحات تجارية وإدارية تبدأ من 20 م²، وفق متطلبات النشاط والمخطط المعتمد",
  "التسليم هيكل مفتوح، وكل علامة تجهّز وحدتها بهويتها",
  "الواجهات الزجاجية مركبة في بعض الأدوار، والزجاج المتبقي موجود بالموقع لاستكمال الأعمال",
  "استلام فوري يعني التوقيع وبدء تجهيز الوحدة",
  "مقدم 50٪ والباقي على سنتين",
];

const steps = [
  {
    num: "01",
    title: "استفسار وتحديد الاحتياج",
    desc: "أرسل طبيعة نشاط شركتك والمساحة التقريبية المطلوبة عبر نموذج التواصل أو الهاتف.",
  },
  {
    num: "02",
    title: "زيارة ومعاينة ميدانية",
    desc: "معاينة الموقع مباشرة في أسيوط الجديدة أمام إدارة المرور لاختيار المساحة الأنسب.",
  },
  {
    num: "03",
    title: "اتفاق وتعاقد",
    desc: "إتمام التعاقد وفق خطة السداد: مقدم 50٪ والباقي على سنتين. استلام فوري يعني التوقيع وبدء تجهيز الوحدة.",
  },
];

export default function CorporatePartners() {
  const { tr } = useLanguage();

  return (
    <>
      <SiteHeader />
      <main className="inner-page corporate-page-v2" id="main">
        <section className="corp-hero-v2">
          <Reveal>
            <p className="kicker">شراكات الشركات والبنوك</p>
            <h1>
              مقرات وفروع للشركات الكبرى في <span dir="ltr">Trinity Mall</span>
            </h1>
            <p className="corp-hero-lead">
              موقع مباشر أمام إدارة المرور في أسيوط الجديدة، بوحدات تجارية وإدارية بمساحات مختلفة تبدأ من 20 متر.
              المساحات تبدأ من 20 م²، وفق المخطط المعتمد ومتطلبات النشاط. التسليم هيكل مفتوح لتجهيز كل علامة هويتها.
            </p>
            <div className="corp-hero-actions">
              <Link className="button button-gold" href="/contact?intent=corporate&activity=خدمات+شركات&source_page=/corporate-partners&section=corporate-hero">
                <span>ابدأ استفسارك</span>
                <FaArrowLeft size={13} aria-hidden="true" />
              </Link>
              <a
                className="button button-outline"
                href={WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                <FaWhatsapp size={16} aria-hidden="true" />
                <span>تواصل عبر واتساب</span>
              </a>
            </div>
          </Reveal>

          <Reveal delay={120}>
            <aside className="corp-fact-box" aria-label="ملخص الموقع والجاهزية">
              <div className="corp-fact-head">
                <FaBuilding size={18} aria-hidden="true" />
                <span>حقائق الموقع المعتمدة</span>
              </div>
              <ul>
                <li>الموقع: {publishedLocation}</li>
                <li>الافتتاح الرسمي: {unverifiedContact.openingDateAr}</li>
                <li>التسليم: هيكل مفتوح لتجهيز كل علامة هويتها</li>
                <li>الواجهات الزجاجية مركبة في بعض الأدوار، والزجاج المتبقي موجود بالموقع لاستكمال الأعمال</li>
              </ul>
            </aside>
          </Reveal>
        </section>

        <section className="corp-sectors" aria-label="القطاعات المستهدفة">
          <Reveal>
            <div className="corp-section-head">
              <p className="kicker">القطاعات المستهدفة</p>
              <h2>بيئة أعمال متكاملة للعلامات والمؤسسات</h2>
            </div>
          </Reveal>
          <div className="corp-sector-grid">
            {sectors.map((sector) => {
              const Icon = sector.icon;
              return (
                <article key={sector.title} className="corp-sector-card">
                  <span className="corp-icon-badge" aria-hidden="true">
                    <Icon size={20} />
                  </span>
                  <h3>{sector.title}</h3>
                  <p>{sector.desc}</p>
                </article>
              );
            })}
          </div>
        </section>

        <section className="corp-why" aria-label="لماذا Trinity Mall">
          <Reveal>
            <div className="corp-section-head">
              <p className="kicker">لماذا <span dir="ltr">Trinity Mall</span></p>
              <h2>معلومات المشروع ومسارات الاهتمام</h2>
            </div>
          </Reveal>
          <div className="corp-why-grid">
            {approvedHighlights.map((item) => (
              <div key={item} className="corp-why-item">
                <FaCheckCircle size={17} aria-hidden="true" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="corp-steps" aria-label="خطوات التعاون">
          <Reveal>
            <div className="corp-section-head">
              <p className="kicker">خطوات التعاون</p>
              <h2>من الاستفسار إلى المعاينة والتعاقد</h2>
            </div>
          </Reveal>
          <div className="corp-steps-grid">
            {steps.map((step) => (
              <article key={step.num} className="corp-step-card">
                <span className="corp-step-num">{step.num}</span>
                <h3>{step.title}</h3>
                <p>{step.desc}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="corp-cta-band">
          <div>
            <p className="kicker">تنسيق زيارة ومعاينة</p>
            <h2>احجز معاينة لمقر شركتك في أسيوط الجديدة</h2>
            <p>مقدم 50٪ والباقي على سنتين.</p>
          </div>
          <div className="corp-cta-buttons">
            <a className="button button-outline" href={`tel:${unverifiedContact.primaryPhoneTel}`}>
              <FaPhone size={14} aria-hidden="true" />
              <span dir="ltr">{unverifiedContact.primaryPhone}</span>
            </a>
            <a
              className="button button-outline"
              href={WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              <FaWhatsapp size={16} aria-hidden="true" />
              <span>{tr("واتساب مباشر", "WhatsApp")}</span>
            </a>
            <Link className="button button-gold" href="/contact?intent=corporate&activity=خدمات+شركات&source_page=/corporate-partners&section=corporate-cta">
              <span>ابدأ استفسارك</span>
              <FaArrowLeft size={13} aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
