"use client";

import Image from "next/image";
import Link from "next/link";
import { FaEnvelope, FaFacebookF, FaInstagram, FaPhone, FaWhatsapp } from "react-icons/fa";
import { useLanguage } from "@/components/language-provider";
import { MobileNav } from "@/components/mobile-nav";
import { unverifiedContact } from "@/content/project";

const WHATSAPP_URL =
  `https://wa.me/${unverifiedContact.whatsappPhone}?text=` +
  encodeURIComponent("مرحباً، أريد الاستفسار عن وحدات ترينتي مول التجارية");

export function SiteHeader() {
  const { tr } = useLanguage();

  return (
    <header className="site-header site-header-sticky">
      <div className="site-header-inner">
        <Link className="brand" href="/" aria-label="Trinity Mall">
          <Image
            src="/brand/logo.png"
            alt="Trinity Mall"
            width={156}
            height={50}
            priority
            style={{ width: "auto", height: "44px" }}
          />
        </Link>

        <nav className="desktop-nav" aria-label={tr("التنقل الرئيسي", "Main navigation")}>
          <Link href="/#opportunities">{tr("الفرص", "Opportunities")}</Link>
          <Link href="/units">{tr("استكشف المساحات", "Explore spaces")}</Link>
          <Link href="/corporate-partners">{tr("شراكات الشركات", "Corporate")}</Link>
          <Link href="/contact">{tr("تواصل معنا", "Contact")}</Link>
        </nav>

        <div className="header-actions">
          <div className="header-social-group" aria-label={tr("حسابات التواصل", "Social & contact links")}>
            <a
              className="header-social-link"
              href={unverifiedContact.facebookUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={tr("فيسبوك", "Facebook")}
              title={tr("فيسبوك", "Facebook")}
            >
              <FaFacebookF size={16} aria-hidden="true" />
            </a>
            <a
              className="header-social-link"
              href="https://www.instagram.com/trinitymall.new.asyut/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label={tr("إنستغرام", "Instagram")}
              title={tr("إنستغرام", "Instagram")}
            >
              <FaInstagram size={16} aria-hidden="true" />
            </a>
            <a
              className="header-social-link"
              href={WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={tr("واتساب", "WhatsApp")}
              title={tr("واتساب", "WhatsApp")}
            >
              <FaWhatsapp size={16} aria-hidden="true" />
            </a>
            <a
              className="header-social-link"
              href={`mailto:${unverifiedContact.email}`}
              aria-label={tr("البريد الإلكتروني", "Email")}
              title={tr("البريد الإلكتروني", "Email")}
            >
              <FaEnvelope size={16} aria-hidden="true" />
            </a>
          </div>
          <a
            className="header-phone-pill"
            href={`tel:${unverifiedContact.primaryPhoneTel}`}
            aria-label={tr(`اتصل على ${unverifiedContact.primaryPhone}`, `Call ${unverifiedContact.primaryPhone}`)}
          >
            <FaPhone size={13} aria-hidden="true" />
            <span dir="ltr">{unverifiedContact.primaryPhone}</span>
          </a>
          <MobileNav />
          <Link className="button button-gold" href="/contact">
            {tr("ابدأ استفسارك", "Start enquiry")}
          </Link>
        </div>
      </div>
    </header>
  );
}
