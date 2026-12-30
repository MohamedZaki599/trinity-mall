"use client";

import Image from "next/image";
import Link from "next/link";
import { FaArrowDown, FaArrowLeft } from "react-icons/fa";
import { BrandSlider } from "@/components/brand-slider";
import { EnquiryForm } from "@/components/enquiry-form";
import { Reveal } from "@/components/reveal";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { useLanguage } from "@/components/language-provider";

const routes = [
  {
    id: "01",
    tagAr: "01 — تملّك",
    tagEn: "01 — OWN",
    href: "/contact?intent=buy&source_page=/&section=homepage-buy",
    ar: ["امتلك مساحة", "تجارية أو إدارية"],
    en: ["Commercial or administrative", "ownership enquiry"],
    bodyAr: "ابدأ استفسارًا عن الشراء. مقدم 50٪ والباقي على سنتين.",
    bodyEn: "Ask about ownership. 50% down, balance over two years.",
    ctaAr: "استفسر عن الشراء",
    ctaEn: "Ask about ownership",
  },
  {
    id: "02",
    tagAr: "02 — تأجير",
    tagEn: "02 — LEASE",
    href: "/contact?intent=rent&source_page=/&section=homepage-rent",
    ar: ["استفسر عن مساحة", "تناسب نشاطك"],
    en: ["Ask about a space", "for your activity"],
    bodyAr: "شاركنا نوع النشاط والمساحة التقريبية التي تبحث عنها.",
    bodyEn: "Tell us your activity and approximate area.",
    ctaAr: "استفسر عن التأجير",
    ctaEn: "Ask about leasing",
  },
  {
    id: "03",
    tagAr: "03 — شركات",
    tagEn: "03 — CORPORATE",
    href: "/contact?intent=corporate&activity=خدمات+شركات&source_page=/&section=homepage-corporate",
    ar: ["فروع ومقرات", "للبنوك والشركات"],
    en: ["Branches and offices", "for banks and companies"],
    bodyAr: "مسار استفسار للبنوك والشركات والعلامات التجارية.",
    bodyEn: "An enquiry path for banks, companies and brands.",
    ctaAr: "ابدأ استفسارًا مؤسسيًا",
    ctaEn: "Start a corporate enquiry",
  },
];

export default function Home() {
  const { tr, isArabic } = useLanguage();
  return (
    <>
      <SiteHeader />
      <main className="home-main" id="main">
        <section className="hero-v2">
          <div className="hero-orbit orbit-one" />
          <div className="hero-orbit orbit-two" />
          <div className="hero-media">
            <Image src="/brand/hero.jpg" alt="صورة حقيقية لواجهة Trinity Mall وقت الغروب" fill loading="eager" fetchPriority="high" sizes="(max-width: 600px) calc(100vw - 16px), (max-width: 900px) calc(100vw - 24px), (max-width: 1444px) calc(100vw - 40px), 1420px" />
            <div className="hero-shade" />
            <span className="image-tag hero-image-tag">صورة حقيقية للموقع</span>
          </div>
          <div className="hero-content">
            <Reveal><p className="kicker"><span /> {tr("مساحات تجارية وإدارية في أسيوط الجديدة", "Commercial and administrative spaces in New Assiut")}</p></Reveal>
            <Reveal delay={100}><h1>{tr("كل فرصة تبدأ\nبالمساحة المناسبة.", "The right space\nstarts the right move.")}</h1></Reveal>
            <Reveal delay={180}><p className="hero-lead">{tr("تجربة واضحة تساعد أصحاب الأنشطة والشركات على إرسال احتياجهم إلى Trinity Mall.", "A clear way for businesses and companies to share their Trinity Mall requirements.")}</p></Reveal>
            <Reveal delay={240}>
              <div className="hero-actions">
                <Link className="button button-gold" href="#opportunities"><span>{tr("اكتشف مسارات الاهتمام", "Explore enquiry paths")}</span> <FaArrowDown size={12} aria-hidden="true" /></Link>
                <Link className="text-cta" href="/corporate-partners"><span>{tr("شراكات الشركات", "Corporate partnerships")}</span> <FaArrowLeft size={12} aria-hidden="true" /></Link>
              </div>
            </Reveal>
            <p className="hero-caption">{tr("أسيوط الجديدة، أمام إدارة المرور مباشرة — الافتتاح 1 يونيو 2027.", "New Assiut City, opposite the Traffic Department. Opening 1 June 2027.")}</p>
          </div>
          <div className="hero-stamp"><span>{tr("ثلاثة", "THREE")}</span><strong>{tr("مسارات\nأعمال", "BUSINESS\nPATHS")}</strong></div>
        </section>

        <section className="opportunity-v2" id="opportunities">
          <Reveal><div className="section-intro">
            <p className="kicker">{tr("موقع المشروع", "PROJECT LOCATION")}</p>
            <h2>{tr("مسارات واضحة.\nواحتياجك أولاً.", "Clear paths.\nYour needs first.")}</h2>
            <p>{tr("المساحات التجارية والإدارية تبدأ من 20 م². تحدد المساحة النهائية وفق المخطط المعتمد ومتطلبات النشاط.", "Commercial and administrative spaces start from 20 m². Final areas depend on the approved plan and activity requirements.")}</p>
          </div></Reveal>
          <div className="route-grid">
            {routes.map((route, index) => <Reveal key={route.id} delay={index * 110}>
              <Link href={route.href} className="route-card">
                <div className="route-top"><span>{tr(route.tagAr, route.tagEn)}</span></div>
                <h3>{(isArabic ? route.ar : route.en).map((line) => <span key={line}>{line}</span>)}</h3>
                <p>{tr(route.bodyAr, route.bodyEn)}</p>
                <div className="route-link"><span>{tr(route.ctaAr, route.ctaEn)}</span> <FaArrowLeft size={12} aria-hidden="true" /></div>
              </Link>
            </Reveal>)}
          </div>
        </section>

        <BrandSlider />

        <section className="story-v2">
          <Reveal className="story-image"><figure>
            <Image src="/brand/slider-01.jpg" alt="صورة حقيقية لواجهة Trinity Mall" fill loading="lazy" sizes="(max-width: 900px) calc(100vw - 40px), (max-width: 1304px) calc((100vw - 64px - 8vw) / 2), 555px" />
            <figcaption>صورة حقيقية لواجهة المشروع</figcaption>
          </figure></Reveal>
          <Reveal delay={150}><div className="story-copy">
            <p className="kicker">الافتتاح 1 يونيو 2027</p>
            <h2><span dir="ltr">Trinity Mall</span>{"\n"}مكان عملك القادم في أسيوط الجديدة.</h2>
            <p className="story-copy-lead">أمام إدارة المرور مباشرة. المساحات التجارية والإدارية تبدأ من 20 م². التسليم هيكل مفتوح، وتجهّز كل علامة وحدتها بهويتها. الواجهات الزجاجية مركبة في بعض الأدوار، والزجاج المتبقي موجود بالموقع لاستكمال الأعمال.</p>
            <ol>
              <li><b>01</b><span>شاركنا احتياجك</span><p>اذكر النشاط والمساحة التقريبية ومسار الشراء أو التأجير.</p></li>
              <li><b>02</b><span>نسّق استفسارك</span><p>يتواصل معك الفريق بخصوص احتياجك ومعلومات المشروع.</p></li>
              <li><b>03</b><span>التسليم والتجهيز</span><p>استلام الهيكل المفتوح لبدء تجهيز العلامة هويتها وفق الاتفاق.</p></li>
            </ol>
            <Link href="/contact?source_page=/&section=homepage-story" className="button button-outline"><span>أرسل استفسارك</span> <FaArrowLeft size={12} aria-hidden="true" /></Link>
          </div></Reveal>
        </section>

        <section className="future-amenities" aria-label="التصور المستقبلي للمرافق">
          <p className="image-tag">تصوّر مستقبلي — قريبًا</p>
          <h2>مرافق سطح مقترحة للمستقبل</h2>
          <p>مرافق البادل والأطفال فكرة مستقبلية، وليست منشأة جاهزة أو متاحة للحجز أو التأجير حاليًا.</p>
        </section>

        <section className="mvp-banner"><Reveal>
          <p className="kicker">الخطوة التالية</p>
          <h2>شاركنا باحتياجك في أسيوط الجديدة.</h2>
          <p>أرسل استفسارك عن نشاطك ومساحتك التقريبية. الافتتاح 1 يونيو 2027.</p>
          <div className="banner-actions">
            <Link className="button button-gold" href="/contact?source_page=/&section=homepage-banner"><span>ابدأ استفسارك</span> <FaArrowLeft size={12} aria-hidden="true" /></Link>
            <Link href="/units" className="text-cta"><span>استكشف مسارات الاهتمام</span> <FaArrowLeft size={12} aria-hidden="true" /></Link>
          </div>
        </Reveal></section>

        <section className="home-enquiry">
          <Reveal><div><p className="kicker">لنبدأ من احتياجك</p><h2>أخبرنا بما تبحث عنه.</h2><p>تُستخدم بياناتك للرد على استفسارك وفق مسودة سياسة الخصوصية قيد المراجعة.</p></div></Reveal>
          <Reveal delay={120}><EnquiryForm compact initialContext={{ sourcePage: "/", sourceSection: "homepage-inline" }} /></Reveal>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
