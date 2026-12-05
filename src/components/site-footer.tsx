"use client";

import Image from "next/image";
import Link from "next/link";
import { useLanguage } from "@/components/language-provider";

const WHATSAPP_URL =
  "https://wa.me/201119027005?text=" +
  encodeURIComponent("مرحباً، أريد الاستفسار عن وحدات ترينتي مول التجارية");

export function SiteFooter() {
  const { tr } = useLanguage();

  return (
    <footer className="site-footer">
      <div className="footer-brand">
        <Link href="/" aria-label="Trinity Mall">
          <Image
            src="/brand/logo.png"
            alt="Trinity Mall"
            width={156}
            height={52}
            style={{ width: "auto", height: "48px" }}
          />
        </Link>
        <p>
          {tr(
            "منصة رقمية لاستقبال وتنظيم استفسارات البيع والتأجير والشراكات في أسيوط الجديدة.",
            "A digital platform for capturing and organising sales, leasing and partnership enquiries in New Assiut City.",
          )}
        </p>
        <div className="footer-contacts">
          <a href="tel:+201222373445" dir="ltr">01222373445</a>
          <a href="tel:+201119027005" dir="ltr">01119027005</a>
          <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer">
            {tr("واتساب", "WhatsApp")}
          </a>
          <a
            href="https://www.facebook.com/trinity.mall.new.asyut"
            target="_blank"
            rel="noopener noreferrer"
            dir="ltr"
          >
            @trinity.mall.new.asyut
          </a>
          <a href="https://www.trinity-mall.shop" target="_blank" rel="noopener noreferrer" dir="ltr">
            trinity-mall.shop
          </a>
          <a
            href="https://www.google.com/maps/search/?api=1&query=Trinity%20Mall%20New%20Assiut%20City%20opposite%20Traffic%20Department"
            target="_blank"
            rel="noopener noreferrer"
          >
            {tr("الموقع على الخريطة", "Location on Maps")}
          </a>
        </div>
      </div>
      <div className="footer-links">
        <Link href="/contact">{tr("استفسار", "Enquire")}</Link>
        <Link href="/privacy">{tr("الخصوصية", "Privacy")}</Link>
        <Link href="/terms">{tr("الشروط", "Terms")}</Link>
        <span>© 2026</span>
      </div>
    </footer>
  );
}
