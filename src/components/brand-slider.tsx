"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef, useState } from "react";
import { useLanguage } from "@/components/language-provider";

type SlideItem = {
  id: string;
  src: string;
  kickerAr: string;
  kickerEn: string;
  titleAr: string;
  titleEn: string;
  descAr: string;
  descEn: string;
};

const slides: SlideItem[] = [
  {
    id: "exterior-dusk",
    src: "/brand/02-website/slider-01-exterior-dusk-1280x720.jpg",
    kickerAr: "الواجهة وقت الغروب",
    kickerEn: "EXTERIOR AT DUSK",
    titleAr: "عنوان جديد للأعمال في مدينة أسيوط الجديدة",
    titleEn: "A new business address in New Assiut City",
    descAr: "تصميم معماري عصري بواجهة زجاجية وذهبية بارزة على المحور الرئيسي.",
    descEn: "Modern glass-and-gold architectural frontage on the main axis.",
  },
  {
    id: "exterior-day",
    src: "/brand/02-website/slider-02-exterior-day-1280x720.jpg",
    kickerAr: "الواجهة في النهار",
    kickerEn: "EXTERIOR IN DAYLIGHT",
    titleAr: "صرح على الطريق الرئيسي — أمام مرور مدينة أسيوط الجديدة",
    titleEn: "A landmark on the main road — opposite New Assiut Traffic Dept.",
    descAr: "موقع استراتيجي يضمن أعلى رؤية وحركة وصول يومية للعملاء والشركات.",
    descEn: "Strategic location ensuring high visibility and daily customer access.",
  },
  {
    id: "interior-atrium",
    src: "/brand/02-website/slider-03-interior-atrium-1280x720.jpg",
    kickerAr: "البهو الداخلي",
    kickerEn: "INTERIOR ATRIUM",
    titleAr: "تصميم داخلي راقٍ للبراندات والبنوك والكافيهات",
    titleEn: "Refined interior design for brands, banks and cafés",
    descAr: "مساحات رحبة وتشطيبات فاخرة تلائم العلامات التجارية والأنشطة الإدارية.",
    descEn: "Spacious circulation and refined finishes suited for retail and offices.",
  },
  {
    id: "bank-facade",
    src: "/brand/02-website/slider-05-bank-facade-1280x720.jpg",
    kickerAr: "واجهة بنك / براند",
    kickerEn: "BANK & FLAGSHIP FACADE",
    titleAr: "وحدات جاهزة للبنوك والمحلات الكبرى",
    titleEn: "Dedicated frontage for banks and flagship retail",
    descAr: "واجهات عرض واسعة تناسب المقرات الرئيسية والفروع التجارية الكبرى.",
    descEn: "Wide display frontages suited for flagship retail and bank branches.",
  },
];

export function BrandSlider() {
  const { tr, isArabic } = useLanguage();
  const [active, setActive] = useState(0);
  const touchStartX = useRef<number | null>(null);

  const current = slides[active] ?? slides[0];
  const prev = () => setActive((i) => (i === 0 ? slides.length - 1 : i - 1));
  const next = () => setActive((i) => (i === slides.length - 1 ? 0 : i + 1));

  return (
    <section
      className="brand-slider-section"
      aria-label={tr("معرض الهوية المعمارية", "Architectural gallery")}
    >
      <div className="brand-slider-header">
        <div>
          <p className="kicker">
            <span /> {tr("جولة بصرية في المشروع", "VISUAL TOUR")}
          </p>
          <h2>{tr("تصوّر معماري متكامل.", "A complete architectural vision.")}</h2>
        </div>
        <div className="slider-controls" aria-label={tr("التحكم في المعرض", "Gallery controls")}>
          <button
            type="button"
            className="slider-btn"
            onClick={prev}
            aria-label={tr("الشريحة السابقة", "Previous slide")}
          >
            {isArabic ? "→" : "←"}
          </button>
          <span className="slider-counter">
            0{active + 1} / 0{slides.length}
          </span>
          <button
            type="button"
            className="slider-btn"
            onClick={next}
            aria-label={tr("الشريحة التالية", "Next slide")}
          >
            {isArabic ? "←" : "→"}
          </button>
        </div>
      </div>

      <div
        className="brand-slider-stage"
        onTouchStart={(e) => {
          touchStartX.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          if (touchStartX.current === null) return;
          const delta = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
          touchStartX.current = null;
          if (Math.abs(delta) < 40) return;
          if (isArabic) {
            if (delta > 0) next();
            else prev();
          } else {
            if (delta < 0) next();
            else prev();
          }
        }}
      >
        <div className="brand-slider-media">
          <Image
            key={current.src}
            src={current.src}
            alt={tr(current.titleAr, current.titleEn)}
            fill
            sizes="(max-width: 900px) 100vw, 1380px"
            style={{ objectFit: "cover" }}
          />
          <div className="brand-slider-shade" />
        </div>

        <div className="brand-slider-overlay">
          <p className="kicker">{tr(current.kickerAr, current.kickerEn)}</p>
          <h3>{tr(current.titleAr, current.titleEn)}</h3>
          <p className="brand-slider-desc">{tr(current.descAr, current.descEn)}</p>
          <p className="brand-slider-offer">
            {tr(
              "مقدم 50%، والباقي على سنة أو سنتين • السعر عند المعاينة والتفاوض",
              "50% down payment, balance over 1 or 2 years • Price upon inspection",
            )}
          </p>
          <div className="brand-slider-actions">
            <Link className="button button-gold" href="/contact">
              {tr("احجز زيارة معاينة", "Book a site visit")} <span>↗</span>
            </Link>
            <div className="slider-dots" role="tablist" aria-label={tr("اختيار الشريحة", "Select slide")}>
              {slides.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={idx === active}
                  aria-label={tr(s.kickerAr, s.kickerEn)}
                  className={`slider-dot ${idx === active ? "is-active" : ""}`}
                  onClick={() => setActive(idx)}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
