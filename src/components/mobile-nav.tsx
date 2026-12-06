"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { FaBars, FaPhone, FaTimes, FaWhatsapp } from "react-icons/fa";
import { useLanguage } from "@/components/language-provider";
import { unverifiedContact } from "@/content/project";

const WHATSAPP_URL =
  `https://wa.me/${unverifiedContact.whatsappPhone}?text=` +
  encodeURIComponent("مرحباً، أريد الاستفسار عن وحدات ترينتي مول التجارية");

export function MobileNav() {
  const { tr } = useLanguage();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!panelRef.current?.contains(target) && !buttonRef.current?.contains(target)) {
        setOpen(false);
      }
    };

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  const links = [
    { href: "/#opportunities", label: tr("الفرص", "Opportunities") },
    { href: "/units", label: tr("استكشف المساحات", "Explore spaces") },
    { href: "/corporate-partners", label: tr("شراكات الشركات", "Corporate") },
    { href: "/contact", label: tr("تواصل معنا", "Contact") },
  ];

  return (
    <div className="mobile-nav">
      <button
        ref={buttonRef}
        type="button"
        className="menu-toggle"
        aria-expanded={open}
        aria-controls="mobile-menu"
        aria-label={open ? tr("إغلاق القائمة", "Close menu") : tr("فتح القائمة", "Open menu")}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? <FaTimes size={18} aria-hidden="true" /> : <FaBars size={18} aria-hidden="true" />}
      </button>

      <div id="mobile-menu" ref={panelRef} className="mobile-menu" hidden={!open}>
        <nav aria-label={tr("التنقل الرئيسي", "Main navigation")}>
          {links.map((link) => (
            <Link key={link.href} href={link.href} onClick={() => setOpen(false)}>
              {link.label}
            </Link>
          ))}
          <div className="mobile-menu-contacts">
            <a
              href={`tel:${unverifiedContact.primaryPhoneTel}`}
              onClick={() => setOpen(false)}
            >
              <FaPhone size={14} aria-hidden="true" />
              <span dir="ltr">{unverifiedContact.primaryPhone}</span>
            </a>
            <a
              href={WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpen(false)}
            >
              <FaWhatsapp size={16} aria-hidden="true" />
              <span>{tr("واتساب مباشر", "WhatsApp")}</span>
            </a>
          </div>
        </nav>
      </div>
    </div>
  );
}
