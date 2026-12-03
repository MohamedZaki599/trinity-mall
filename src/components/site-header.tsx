"use client";

import Image from "next/image";
import Link from "next/link";
import { useLanguage } from "@/components/language-provider";
import { MobileNav } from "@/components/mobile-nav";

export function SiteHeader() {
  const { tr } = useLanguage();

  return (
    <header className="site-header">
      <Link className="brand" href="/" aria-label="Trinity Mall">
        <Image
          src="/brand/website-logo-transparent.png"
          alt="Trinity Mall"
          width={140}
          height={46}
          priority
          style={{ width: "auto", height: "44px" }}
        />
      </Link>

      <nav aria-label={tr("التنقل الرئيسي", "Main navigation")}>
        <Link href="/#opportunities">{tr("الفرص", "Opportunities")}</Link>
        <Link href="/units">{tr("استكشف المساحات", "Explore spaces")}</Link>
        <Link href="/corporate-partners">{tr("شراكات الشركات", "Corporate")}</Link>
        <Link href="/contact">{tr("تواصل معنا", "Contact")}</Link>
      </nav>

      <div className="header-actions">
        <div className="header-phones" aria-label={tr("أرقام التواصل", "Contact numbers")}>
          <a href="tel:+201222373445" dir="ltr">01222373445</a>
          <a href="tel:+201119027005" dir="ltr">01119027005</a>
        </div>
        <MobileNav />
        <Link className="button button-gold" href="/contact">
          {tr("ابدأ استفسارك", "Start enquiry")} <span>↗</span>
        </Link>
      </div>
    </header>
  );
}
