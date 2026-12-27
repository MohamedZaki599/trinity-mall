"use client";

import Image from "next/image";
import Link from "next/link";
import { FaArrowLeft } from "react-icons/fa";
import { useLanguage } from "@/components/language-provider";

export function BrandSlider() {
  const { tr } = useLanguage();

  return (
    <section
      className="brand-slider-section"
      aria-label={tr("معرض الواجهة المعمارية", "Architectural showcase")}
    >
      <div className="brand-slider-header">
        <div>
          <p className="kicker">
            <span /> {tr("جولة بصرية في المشروع", "VISUAL SHOWCASE")}
          </p>
          <h2>{tr("تصميم معماري متكامل.", "A complete architectural vision.")}</h2>
        </div>
      </div>

      <div className="brand-slider-stage">
        <div className="brand-slider-media">
          <Image
            src="/brand/slider-01.jpg"
            alt="Trinity Mall"
            fill
            loading="lazy"
            sizes="(max-width: 600px) calc(100vw - 28px), (max-width: 1444px) calc(100vw - 64px), 1380px"
            style={{ objectFit: "cover" }}
          />
          <div className="brand-slider-shade" />
        </div>

        <div className="brand-slider-overlay">
          <p className="kicker">{tr("الواجهة وقت الغروب", "EXTERIOR AT DUSK")}</p>
          <h3>{tr("عنوان جديد للأعمال في مدينة أسيوط الجديدة", "A new business address in New Assiut City")}</h3>
          <p className="brand-slider-desc">
            {tr(
              "صرح على الطريق الرئيسي — أمام مرور مدينة أسيوط الجديدة، بواجهة بارزة تضمن أعلى رؤية وحركة وصول يومية.",
              "A landmark on the main axis opposite the Traffic Department, ensuring strong visibility and daily access.",
            )}
          </p>
          <p className="brand-slider-offer">
            {tr(
              "مقدم 50٪ والباقي على سنتين — استلام فوري: توقّع وابدأ تجهيز محلك فوراً",
              "50% down payment, balance over two years — immediate handover: sign and start fitting out right away",
            )}
          </p>
          <div className="brand-slider-actions">
            <Link className="button button-gold" href="/contact">
              <span>{tr("احجز زيارة معاينة", "Book a site visit")}</span>
              <FaArrowLeft size={13} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
