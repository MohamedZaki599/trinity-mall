"use client";

import Image from "next/image";
import Link from "next/link";
import { FaInstagram, FaPhone } from "react-icons/fa";
import { useLanguage } from "@/components/language-provider";
import { MobileNav } from "@/components/mobile-nav";
import { unverifiedContact } from "@/content/project";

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
          <a
            className="header-social-link"
            href="https://www.instagram.com/trinitymall.new.asyut"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Instagram @trinitymall.new.asyut"
            title="@trinitymall.new.asyut"
          >
            <FaInstagram size={16} aria-hidden="true" />
          </a>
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
