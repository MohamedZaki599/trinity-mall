"use client";

import Image from "next/image";
import Link from "next/link";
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
    bodyAr: "فرصة استثمارية في موقع حيوي على المحور الرئيسي — مقدم 50% والباقي على سنة أو سنتين، والسعر عند المعاينة والتفاوض.",
    bodyEn: "An investment opportunity on the main axis — 50% down payment, balance over 1 or 2 years, price upon inspection.",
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
    bodyAr: "وحدات تجارية وإدارية تناسب الكافيهات، المطاعم، العيادات، والمكاتب الاحترافية.",
    bodyEn: "Commercial and administrative units suited for cafés, restaurants, clinics and professional offices.",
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
    bodyAr: "موقع بارز يناسب فروع البنوك، شركات الاتصالات، والعلامات التجارية الكبرى.",
    bodyEn: "A prominent location suited for bank branches, telecom operators and major commercial brands.",
    ctaAr: "اطلب زيارة موقع",
    ctaEn: "Request a site visit",
  },
];

export default function Home() {
  const { tr, isArabic } = useLanguage();
  return <><SiteHeader /><main className="home-main" id="main"><section className="hero-v2"><div className="hero-orbit orbit-one" /><div className="hero-orbit orbit-two" /><div className="hero-media"><Image className="hero-img-desktop" src="/brand/02-website/hero-desktop-1920x1080.jpg" alt={tr("تصوّر معماري خارجي لمول ترينيتي", "Exterior architectural visualization of Trinity Mall")} fill priority sizes="100vw" /><Image className="hero-img-mobile" src="/brand/02-website/hero-mobile-1080x1920.jpg" alt={tr("تصوّر معماري خارجي لمول ترينيتي", "Exterior architectural visualization of Trinity Mall")} fill priority sizes="100vw" /><div className="hero-shade" /></div><div className="hero-content"><Reveal><p className="kicker"><span /> {tr("منظومة رقمية للبيع والتأجير والشراكات", "Digital sales, leasing & partnership experience")}</p></Reveal><Reveal delay={100}><h1>{tr("كل فرصة تبدأ\nبالمساحة المناسبة.", "The right space\nstarts the right move.")}</h1></Reveal><Reveal delay={180}><p className="hero-lead">{tr("تجربة واضحة تساعد المستثمرين وأصحاب الأنشطة والشركات على اكتشاف المسار المناسب لهم في Trinity Mall.", "A clear experience helping investors, operators and companies discover the right Trinity Mall path.")}</p></Reveal><Reveal delay={240}><div className="hero-actions"><Link className="button button-gold" href="#opportunities">{tr("اكتشف الفرص", "Discover opportunities")} <span>↓</span></Link><Link className="text-cta" href="/corporate-partners">{tr("شراكات الشركات", "Corporate partnerships")} <span>↗</span></Link></div></Reveal><p className="hero-caption">{tr("تصوّر معماري توضيحي — لا يمثل حالة التشغيل أو الإشغال الحالية.", "Architectural visualization — not a representation of current operations or occupancy.")}</p></div><div className="hero-stamp"><span>{tr("ثلاثة", "THREE")}</span><strong>{tr("مسارات\nأعمال", "GROWTH\nPATHS")}</strong></div></section>
  <section className="opportunity-v2" id="opportunities"><Reveal><div className="section-intro"><p className="kicker">{tr("موقع استراتيجي في أسيوط الجديدة — أمام إدارة المرور", "STRATEGIC LOCATION — OPPOSITE NEW ASSIUT TRAFFIC DEPT.")}</p><h2>{tr("مول واحد.\nثلاث فرص نمو.", "One mall.\nThree growth paths.")}</h2><p>{tr("مساحات تجارية وإدارية جاهزة للمعاينة في قلب أسيوط الجديدة، بخيارات تملّك وإيجار مرنة — مقدم 50% والباقي على سنة أو سنتين، والسعر عند المعاينة والتفاوض.", "Commercial and administrative spaces ready for inspection in New Assiut City, with flexible ownership and leasing — 50% down payment, balance over 1 or 2 years, price upon inspection.")}</p></div></Reveal><div className="route-grid">{routes.map((route, index) => <Reveal key={route.id} delay={index * 110}><Link href={route.href} className="route-card"><div className="route-top"><span>{tr(route.tagAr, route.tagEn)}</span></div><h3>{(isArabic ? route.ar : route.en).map((line) => <span key={line}>{line}</span>)}</h3><p>{isArabic ? route.bodyAr : route.bodyEn}</p><div className="route-link">{tr(route.ctaAr, route.ctaEn)} <span>←</span></div></Link></Reveal>)}</div></section>
  <BrandSlider />
  <section className="story-v2"><Reveal className="story-image"><figure><Image src="/brand/02-website/section-interior-1200x800.jpg" alt={tr("البهو الداخلي والوحدات التجارية والإدارية في ترينيتي مول", "Interior atrium and spaces at Trinity Mall")} fill sizes="(max-width: 800px) 100vw, 50vw" /><figcaption>{tr("ترينيتي مول — مساحات تجارية وإدارية جاهزة للمعاينة في أسيوط الجديدة.", "Trinity Mall — commercial and administrative spaces ready for inspection in New Assiut City.")}</figcaption></figure></Reveal><Reveal delay={150}><div className="story-copy"><p className="kicker">{tr("جاهز للمعاينة والتسليم الفوري", "READY FOR INSPECTION & IMMEDIATE DELIVERY")}</p><h2>{tr("ترينيتي مول —\nمكان عملك القادم في أسيوط الجديدة.", "Trinity Mall —\nyour next business address in New Assiut.")}</h2><p style={{ color: "var(--muted)", lineHeight: 1.8, marginBottom: "22px" }}>{tr("أمام إدارة المرور، بمساحات تجارية وإدارية جاهزة للمعاينة، وتسليم فوري. اختر وحدتك، واحجز معاينتك، وتفاوض على السعر عند المعاينة — مقدم 50% والباقي على سنة أو سنتين.", "Opposite the Traffic Department, with commercial and administrative spaces ready for immediate inspection and handover. Choose your unit, book a visit, and negotiate price on site — 50% down payment, balance over 1 or 2 years.")}</p><ol><li><b>01</b><span>{tr("اختر وحدتك", "Choose your unit")}</span><p>{tr("تملّك، تأجير، أو مقر لشركتك.", "Ownership, leasing, or corporate headquarters.")}</p></li><li><b>02</b><span>{tr("احجز معاينتك", "Book your inspection")}</span><p>{tr("زيارة ميدانية للموقع أمام إدارة المرور.", "On-site visit opposite the Traffic Department.")}</p></li><li><b>03</b><span>{tr("تفاوض واستلم", "Negotiate & receive")}</span><p>{tr("مقدم 50% والباقي على سنة أو سنتين، وتسليم فوري.", "50% down payment, balance over 1 or 2 years, immediate handover.")}</p></li></ol><Link href="/contact" className="button button-outline">{tr("احجز زيارة معاينة", "Book a site visit")} <span>↗</span></Link></div></Reveal></section>
  <section className="mvp-banner"><Reveal><p className="kicker">{tr("كيف يعمل", "HOW IT WORKS")}</p><h2>{tr("من الاستفسار\nإلى فرصة مؤهلة.", "From enquiry\nto a qualified opportunity.")}</h2><p>{tr("أرسل استفسارك عبر النموذج، ويصل مباشرة إلى فريق Trinity Mall للمتابعة.", "Send your enquiry through the form and it reaches the Trinity Mall team for follow-up.")}</p><div className="banner-actions"><Link className="button button-gold" href="/contact">{tr("ابدأ استفسارك", "Start your enquiry")} <span>↗</span></Link><Link href="/units" className="text-cta">{tr("استكشف المساحات", "Explore spaces")} <span>←</span></Link></div></Reveal></section>
  <section className="home-enquiry"><Reveal><div><p className="kicker">{tr("لنبدأ من احتياجك", "START WITH YOUR NEED")}</p><h2>{tr("اخبرنا بما تبحث عنه.", "Tell us what you are looking for.")}</h2><p>{tr("تُحفظ بياناتك بأمان وتُستخدم للرد على استفسارك فقط وفق سياسة الخصوصية.", "Your details are stored securely and used only to respond to your enquiry under our Privacy Policy.")}</p></div></Reveal><Reveal delay={120}><EnquiryForm compact /></Reveal></section></main><SiteFooter /></>;
}
