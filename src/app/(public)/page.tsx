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
    href: "/contact",
    ar: ["امتلك وحدتك", "التجارية أو الإدارية"],
    en: ["Own your commercial", "or administrative unit"],
    bodyAr: "فرصة استثمارية في موقع حيوي على المحور الرئيسي — مقدم 50٪ والباقي على سنتين.",
    bodyEn: "An investment opportunity on the main axis — 50% down payment, balance over two years.",
    ctaAr: "احجز معاينة للتملّك",
    ctaEn: "Book an ownership visit",
  },
  {
    id: "02",
    tagAr: "02 — تأجير",
    tagEn: "02 — LEASE",
    href: "/units",
    ar: ["استأجر مساحة", "تناسب نشاطك"],
    en: ["Lease a space", "that fits your activity"],
    bodyAr: "وحدات تجارية وإدارية تبدأ من 20 متر تناسب البراندات، المطاعم، الكافيهات، الصيدليات، السوبر ماركت، والمكاتب.",
    bodyEn: "Commercial and administrative units starting from 20 meters for brands, restaurants, cafés, pharmacies and offices.",
    ctaAr: "استفسر عن التأجير",
    ctaEn: "Enquire about leasing",
  },
  {
    id: "03",
    tagAr: "03 — شركات",
    tagEn: "03 — CORPORATE",
    href: "/corporate-partners",
    ar: ["فروع ومقرات", "للبنوك والشركات"],
    en: ["Branches & HQs for", "banks and companies"],
    bodyAr: "موقع بارز يناسب البنوك، شركات الاتصالات، معارض السيارات والتوكيلات الكبرى — الوحدات تُسلَّم هيكلاً مفتوحاً جاهزاً لتجهيز كل براند بهويته، بنقاط كهرباء ومياه وصرف شغالة وواجهات زجاجية — استلام فوري: توقّع وابدأ تجهيز محلك فوراً.",
    bodyEn: "A prominent location suited for bank branches, telecom operators and major commercial brands.",
    ctaAr: "اطلب زيارة موقع",
    ctaEn: "Request a site visit",
  },
];

export default function Home() {
  const { tr, isArabic } = useLanguage();
  return <><SiteHeader /><main className="home-main" id="main"><section className="hero-v2"><div className="hero-orbit orbit-one" /><div className="hero-orbit orbit-two" /><div className="hero-media"><Image src="/brand/hero.jpg" alt="Trinity Mall" fill loading="eager" fetchPriority="high" sizes="(max-width: 600px) calc(100vw - 16px), (max-width: 900px) calc(100vw - 24px), (max-width: 1444px) calc(100vw - 40px), 1420px" /><div className="hero-shade" /></div><div className="hero-content"><Reveal><p className="kicker"><span /> {tr("منظومة رقمية للبيع والتأجير والشراكات", "Digital sales, leasing & partnership experience")}</p></Reveal><Reveal delay={100}><h1>{tr("كل فرصة تبدأ\nبالمساحة المناسبة.", "The right space\nstarts the right move.")}</h1></Reveal><Reveal delay={180}><p className="hero-lead">{tr("تجربة واضحة تساعد المستثمرين وأصحاب الأنشطة والشركات على اكتشاف المسار المناسب لهم في Trinity Mall.", "A clear experience helping investors, operators and companies discover the right Trinity Mall path.")}</p></Reveal><Reveal delay={240}><div className="hero-actions"><Link className="button button-gold" href="#opportunities"><span>{tr("اكتشف الفرص", "Discover opportunities")}</span> <FaArrowDown size={12} aria-hidden="true" /></Link><Link className="text-cta" href="/corporate-partners"><span>{tr("شراكات الشركات", "Corporate partnerships")}</span> <FaArrowLeft size={12} aria-hidden="true" /></Link></div></Reveal><p className="hero-caption">{tr("أسيوط الجديدة، أمام إدارة المرور مباشرة — استلام فوري: توقّع وابدأ تجهيز محلك فوراً، والافتتاح الرسمي 1 يونيو 2027.", "New Assiut City, opposite the Traffic Department — immediate handover: sign and start fitting out right away.")}</p></div><div className="hero-stamp"><span>{tr("ثلاثة", "THREE")}</span><strong>{tr("مسارات\nأعمال", "GROWTH\nPATHS")}</strong></div></section>
  <section className="opportunity-v2" id="opportunities"><Reveal><div className="section-intro"><p className="kicker">{tr("موقع استراتيجي في أسيوط الجديدة — أمام إدارة المرور مباشرة", "STRATEGIC LOCATION — OPPOSITE NEW ASSIUT TRAFFIC DEPT.")}</p><h2>{tr("مول واحد.\nثلاث فرص نمو.", "One mall.\nThree growth paths.")}</h2><p>{tr("مساحات تجارية وإدارية تبدأ من 20 متر وجاهزة للمعاينة في قلب أسيوط الجديدة، بخيارات تملّك وإيجار مرنة — مقدم 50٪ والباقي على سنتين.", "Commercial and administrative spaces starting from 20 meters in New Assiut City, with flexible ownership and leasing — 50% down payment, balance over two years.")}</p></div></Reveal><div className="route-grid">{routes.map((route, index) => <Reveal key={route.id} delay={index * 110}><Link href={route.href} className="route-card"><div className="route-top"><span>{tr(route.tagAr, route.tagEn)}</span></div><h3>{(isArabic ? route.ar : route.en).map((line) => <span key={line}>{line}</span>)}</h3><p>{isArabic ? route.bodyAr : route.bodyEn}</p><div className="route-link"><span>{tr(route.ctaAr, route.ctaEn)}</span> <FaArrowLeft size={12} aria-hidden="true" /></div></Link></Reveal>)}</div></section>
  <BrandSlider />
  <section className="story-v2"><Reveal className="story-image"><figure><Image src="/brand/slider-01.jpg" alt="Trinity Mall" fill loading="lazy" sizes="(max-width: 900px) calc(100vw - 40px), (max-width: 1304px) calc((100vw - 64px - 8vw) / 2), 555px" /><figcaption>{tr("مساحات تجارية وإدارية تبدأ من 20 متر — استلام فوري: توقّع وابدأ تجهيز محلك فوراً — ملعب بادل وكيدز إريا قريباً.", "Commercial and administrative spaces starting from 20 meters — immediate handover: sign and start fitting out right away.")}</figcaption></figure></Reveal><Reveal delay={150}><div className="story-copy"><p className="kicker">{tr("جاهز للمعاينة والاستلام الفوري", "READY FOR INSPECTION & IMMEDIATE HANDOVER")}</p><h2><span dir="ltr">Trinity Mall</span>{"\n"}{tr("مكان عملك القادم في أسيوط الجديدة.", "Your next business address in New Assiut.")}</h2><p style={{ color: "var(--muted)", lineHeight: 1.8, marginBottom: "22px" }}>{tr("أمام إدارة المرور مباشرة، وحدات تجارية وإدارية بمساحات مختلفة تبدأ من 20 متر. الوحدات تُسلَّم هيكلاً مفتوحاً جاهزاً لتجهيز كل براند بهويته، بنقاط كهرباء ومياه وصرف شغالة وواجهات زجاجية — استلام فوري: توقّع وابدأ تجهيز محلك فوراً — مقدم 50٪ والباقي على سنتين.", "Opposite the Traffic Department, with commercial and administrative units of varying sizes starting from 20 meters. Units are delivered as an open shell ready for each brand's fit-out, with active electricity, water, and drainage points and glass storefronts — immediate handover: sign and start fitting out right away — 50% down payment, balance over two years.")}</p><ol><li><b>01</b><span>{tr("اختر وحدتك", "Choose your unit")}</span><p>{tr("تملّك، تأجير، أو مقر لشركتك بمساحات تبدأ من 20 متر.", "Ownership, leasing, or corporate headquarters from 20 meters.")}</p></li><li><b>02</b><span>{tr("احجز معاينتك", "Book your inspection")}</span><p>{tr("زيارة ميدانية للموقع أمام إدارة المرور مباشرة — يومياً 10 صباحاً – 12 منتصف الليل.", "On-site visit opposite the Traffic Department.")}</p></li><li><b>03</b><span>{tr("تعاقد واستلم", "Contract & receive")}</span><p>{tr("مقدم 50٪ والباقي على سنتين — استلام فوري: توقّع وابدأ تجهيز محلك فوراً.", "50% down payment, balance over two years — immediate handover: sign and start fitting out right away.")}</p></li></ol><Link href="/contact" className="button button-outline"><span>{tr("احجز زيارة معاينة", "Book a site visit")}</span> <FaArrowLeft size={12} aria-hidden="true" /></Link></div></Reveal></section>
  <section className="mvp-banner"><Reveal><p className="kicker">{tr("الخطوة التالية", "NEXT STEP")}</p><h2>{tr("احجز معاينة\nفي قلب أسيوط الجديدة.", "Book a viewing\nin New Assiut City.")}</h2><p>{tr("أرسل استفسارك عبر النموذج ليتم تنسيق موعد المعاينة — الافتتاح الرسمي 1 يونيو 2027.", "Send your enquiry through the form to schedule a viewing.")}</p><div className="banner-actions"><Link className="button button-gold" href="/contact"><span>{tr("ابدأ استفسارك", "Start your enquiry")}</span> <FaArrowLeft size={12} aria-hidden="true" /></Link><Link href="/units" className="text-cta"><span>{tr("استكشف المساحات", "Explore spaces")}</span> <FaArrowLeft size={12} aria-hidden="true" /></Link></div></Reveal></section>
  <section className="home-enquiry"><Reveal><div><p className="kicker">{tr("لنبدأ من احتياجك", "START WITH YOUR NEED")}</p><h2>{tr("اخبرنا بما تبحث عنه.", "Tell us what you are looking for.")}</h2><p>{tr("تُحفظ بياناتك بأمان وتُستخدم للرد على استفسارك فقط وفق سياسة الخصوصية.", "Your details are stored securely and used only to respond to your enquiry under our Privacy Policy.")}</p></div></Reveal><Reveal delay={120}><EnquiryForm compact /></Reveal></section></main><SiteFooter /></>;
}
