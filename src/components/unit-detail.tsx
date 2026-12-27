"use client";

import Image from "next/image";
import Link from "next/link";
import { FaArrowLeft } from "react-icons/fa";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { useLanguage } from "@/components/language-provider";
import type { MallUnit } from "@/content/project";

export function UnitDetail({ unit }: { unit: MallUnit }) {
  const { tr } = useLanguage();

  return (
    <>
      <SiteHeader />
      <main className="inner-page unit-detail-v2" id="main">
        <span className="kicker">
          {tr("مسار توضيحي", "ILLUSTRATIVE ROUTE")}
        </span>
        <div className="detail-hero">
          <figure>
            <Image
              src={unit.image}
              alt={unit.imageAlt}
              fill
              sizes="(max-width: 800px) 100vw, 50vw"
              style={{ objectFit: "cover", objectPosition: unit.imagePosition }}
            />
            <figcaption>
              {tr("صورة خارجية حقيقية لمبنى Trinity Mall", "Real exterior photo of Trinity Mall")}
            </figcaption>
          </figure>
          <div>
            <span className="detail-number">0{unit.id.at(-1)}</span>
            <h1>{tr(unit.titleAr, unit.title)}</h1>
            <p>{tr(unit.descriptionAr, unit.description)}</p>
            <dl>
              <div>
                <dt>{tr("نوع الفرصة", "Opportunity")}</dt>
                <dd>{unit.offerType === "Sale" ? tr("تملّك", "Sale") : tr("تأجير", "Lease")}</dd>
              </div>
              <div>
                <dt>{tr("نوع المساحة", "Space type")}</dt>
                <dd>{unit.unitType === "Commercial" ? tr("تجاري", "Commercial") : tr("إداري", "Administrative")}</dd>
              </div>
              <div>
                <dt>{tr("مساحة توضيحية", "Illustrative area")}</dt>
                <dd>{unit.areaSqm} {tr("متر", "m")}</dd>
              </div>
              <div>
                <dt>{tr("ملائم لـ", "Suitable for")}</dt>
                <dd>{tr(unit.intendedUsesAr.join(" · "), unit.intendedUses.join(" · "))}</dd>
              </div>
            </dl>
            <div className="detail-note">
              {tr(
                "بيانات تجريبية توضيحية فقط لحين اعتماد قائمة الوحدات الرسمية — المساحات تبدأ من 20 متر، ومقدم 50٪ والباقي على سنتين — استلام فوري: توقّع وابدأ تجهيز محلك فوراً.",
                "Illustrative demo data only — spaces start from 20 meters, 50% down payment, balance over two years — immediate handover: sign and start fitting out right away.",
              )}
            </div>
            <Link className="button button-gold" href="/contact">
              <span>{tr("احجز معاينة الآن", "Book a viewing")}</span>
              <FaArrowLeft size={13} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
