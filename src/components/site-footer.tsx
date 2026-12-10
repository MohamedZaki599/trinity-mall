"use client";

import Image from "next/image";
import Link from "next/link";
import { FaEnvelope, FaFacebookF, FaGlobe, FaInstagram, FaMapMarkerAlt, FaPhone, FaWhatsapp } from "react-icons/fa";
import { useLanguage } from "@/components/language-provider";
import { unverifiedContact } from "@/content/project";

const WHATSAPP_URL =
  `https://wa.me/${unverifiedContact.whatsappPhone}?text=` +
  encodeURIComponent("مرحباً، أريد الاستفسار عن وحدات ترينتي مول التجارية");

export function SiteFooter() {
  const { tr } = useLanguage();

  return (
    <footer className="site-footer site-footer-v2">
      <div className="footer-grid">
        <div className="footer-brand">
          <Link href="/" aria-label="Trinity Mall">
            <Image
              src="/brand/logo.png"
              alt="Trinity Mall"
              width={160}
              height={52}
              style={{ width: "auto", height: "48px" }}
            />
          </Link>
          <p className="footer-desc">
            {tr(
              "وحدات تجارية وإدارية في قلب أسيوط الجديدة أمام إدارة المرور مباشرة — تسليم فوري، مقدم 50٪ والباقي على سنة أو سنتين، والسعر عند المعاينة والتفاوض.",
              "Commercial and administrative spaces in New Assiut City, opposite the Traffic Department.",
            )}
          </p>

          <ul className="footer-contact-list">
            <li>
              <a href={`tel:${unverifiedContact.primaryPhoneTel}`}>
                <FaPhone size={14} aria-hidden="true" />
                <span dir="ltr">{unverifiedContact.primaryPhone}</span>
              </a>
            </li>
            <li>
              <a href={`tel:${unverifiedContact.secondaryPhoneTel}`}>
                <FaPhone size={14} aria-hidden="true" />
                <span>رقم بديل:</span>
                <span dir="ltr">{unverifiedContact.secondaryPhone}</span>
              </a>
            </li>
            <li>
              <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer">
                <FaWhatsapp size={16} aria-hidden="true" />
                <span>{tr("واتساب", "WhatsApp")}</span>
              </a>
            </li>
            <li>
              <a href={`mailto:${unverifiedContact.email}`}>
                <FaEnvelope size={14} aria-hidden="true" />
                <span dir="ltr">{unverifiedContact.email}</span>
              </a>
            </li>
            <li>
              <a href={unverifiedContact.facebookUrl} target="_blank" rel="noopener noreferrer">
                <FaFacebookF size={14} aria-hidden="true" />
                <span dir="ltr">{unverifiedContact.facebookHandle}</span>
              </a>
            </li>
            <li>
              <a
                href="https://www.instagram.com/trinitymall.new.asyut/"
                target="_blank"
                rel="noopener noreferrer"
              >
                <FaInstagram size={15} aria-hidden="true" />
                <span dir="ltr">@trinitymall.new.asyut</span>
              </a>
            </li>
            <li>
              <a href={unverifiedContact.websiteUrl} target="_blank" rel="noopener noreferrer">
                <FaGlobe size={14} aria-hidden="true" />
                <span dir="ltr">trinity-mall.shop</span>
              </a>
            </li>
          </ul>
        </div>

        <div className="footer-map-wrap">
          <div className="footer-map-frame">
            <iframe
              src={unverifiedContact.googleMapsEmbedUrl}
              title={tr("موقع Trinity Mall على خرائط جوجل", "Trinity Mall location on Google Maps")}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              allowFullScreen
            />
          </div>
          <a
            className="footer-map-link"
            href={unverifiedContact.googleMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            <FaMapMarkerAlt size={13} aria-hidden="true" />
            <span>{tr("افتح في خرائط جوجل", "Open in Google Maps")}</span>
          </a>
        </div>
      </div>

      <div className="footer-bottom">
        <div className="footer-links">
          <Link href="/#opportunities">{tr("الفرص", "Opportunities")}</Link>
          <Link href="/units">{tr("استكشف المساحات", "Spaces")}</Link>
          <Link href="/corporate-partners">{tr("شراكات الشركات", "Corporate")}</Link>
          <Link href="/contact">{tr("تواصل معنا", "Contact")}</Link>
          <Link href="/privacy">{tr("الخصوصية", "Privacy")}</Link>
          <Link href="/terms">{tr("الشروط", "Terms")}</Link>
        </div>
        <span className="footer-copy">© 2026 Trinity Mall</span>
      </div>
    </footer>
  );
}
