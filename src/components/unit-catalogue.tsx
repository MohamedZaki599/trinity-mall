"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import { FaArrowLeft } from "react-icons/fa";
import { units } from "@/content/project";
import { useLanguage } from "@/components/language-provider";

const labels = {
  Commercial: ["تجاري", "Commercial"],
  Administrative: ["إداري", "Administrative"],
  Sale: ["امتلاك", "Sale"],
  Lease: ["تأجير", "Lease"],
} as const;

export function UnitCatalogue() {
  const { tr, isArabic } = useLanguage();
  const [query, setQuery] = useState("");
  const [type, setType] = useState("All");
  const [offer, setOffer] = useState("All");

  const visible = useMemo(
    () =>
      units.filter(
        (unit) =>
          (type === "All" || unit.unitType === type) &&
          (offer === "All" || unit.offerType === offer) &&
          `${unit.title} ${unit.titleAr} ${unit.intendedUses.join(" ")} ${unit.intendedUsesAr.join(" ")}`
            .toLowerCase()
            .includes(query.toLowerCase()),
      ),
    [query, type, offer],
  );

  const label = (key: keyof typeof labels) => labels[key][isArabic ? 0 : 1];

  return (
    <>
      <section className="catalogue-intro">
        <span className="mini-mark">01</span>
        <div>
          <p className="kicker">{tr("مساحات توضيحية", "ILLUSTRATIVE SPACES")}</p>
          <h1>{tr("اكتشف مسارك\nقبل حجز المعاينة.", "Explore a route\nbefore booking a visit.")}</h1>
          <p>
            {tr(
              "هذه أمثلة توضيحية فقط لحين اعتماد قائمة الوحدات الرسمية — وحدات تجارية وإدارية بمساحات مختلفة، والمساحات الفعلية تبدأ من 20 متر. الوحدات تُسلَّم هيكلاً مفتوحاً جاهزاً لتجهيز كل براند بهويته، بنقاط كهرباء ومياه وصرف شغالة وواجهات زجاجية — استلام فوري: توقّع وابدأ تجهيز محلك فوراً. مقدم 50٪ والباقي على سنتين.",
              "These are illustrative examples until official unit inventory is published. Spaces start from 20 meters.",
            )}
          </p>
        </div>
      </section>

      <section className="catalogue-controls" aria-label={tr("فلاتر المساحات", "Space filters")}>
        <label>
          {tr("ابحث", "Search")}
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tr("نشاط أو نوع المساحة", "Activity or space type")}
          />
        </label>
        <label>
          {tr("نوع المساحة", "Space type")}
          <select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="All">{tr("الكل", "All")}</option>
            <option value="Commercial">{label("Commercial")}</option>
            <option value="Administrative">{label("Administrative")}</option>
          </select>
        </label>
        <label>
          {tr("نوع الفرصة", "Opportunity")}
          <select value={offer} onChange={(e) => setOffer(e.target.value)}>
            <option value="All">{tr("الكل", "All")}</option>
            <option value="Sale">{label("Sale")}</option>
            <option value="Lease">{label("Lease")}</option>
          </select>
        </label>
        <button
          type="button"
          className="filter-reset"
          onClick={() => {
            setQuery("");
            setType("All");
            setOffer("All");
          }}
        >
          {tr("إعادة ضبط", "Reset")}
        </button>
      </section>

      <div className="catalogue-count">
        <span>{visible.length.toString().padStart(2, "0")}</span>
        {tr("مسارات توضيحية للاستكشاف (بيانات تجريبية)", "illustrative paths to explore")}
      </div>

      <div className="unit-grid v2">
        {visible.map((unit) => (
          <article className="unit-card v2" key={unit.id}>
            <div className="unit-card-image">
              <Image
                src={unit.image}
                alt={unit.imageAlt}
                fill
                sizes="(max-width: 700px) 100vw, 50vw"
                style={{ objectFit: "cover", objectPosition: unit.imagePosition }}
              />
              <span className="image-tag">{tr("نموذج توضيحي", "Illustrative")}</span>
            </div>
            <div className="unit-card-copy">
              <div className="unit-meta">
                <span>{label(unit.unitType)}</span>
                <i />
                <span>{label(unit.offerType)}</span>
                <b>{tr("بيانات تجريبية", "Demo data")}</b>
              </div>
              <h2>{tr(unit.titleAr, unit.title)}</h2>
              <p className="unit-size">
                {tr("مساحة توضيحية", "Illustrative area")} <strong>{unit.areaSqm} {tr("متر", "m")}</strong>
              </p>
              <p>{tr(unit.descriptionAr, unit.description)}</p>
              <Link className="card-link" href={`/units/${unit.slug}`}>
                <span>{tr("عرض تفاصيل المسار", "View route details")}</span>
                <FaArrowLeft size={12} aria-hidden="true" />
              </Link>
            </div>
          </article>
        ))}
      </div>

      {!visible.length && (
        <div className="empty-state">
          <h2>{tr("لا توجد نتائج مطابقة.", "No paths match your filters.")}</h2>
          <button
            type="button"
            className="button button-outline"
            onClick={() => {
              setQuery("");
              setType("All");
              setOffer("All");
            }}
          >
            {tr("إعادة ضبط الفلاتر", "Reset filters")}
          </button>
        </div>
      )}
    </>
  );
}
