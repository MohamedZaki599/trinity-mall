"use client";

import Link from "next/link";
import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import { FaBars, FaEnvelope, FaFacebookF, FaInstagram, FaPhone, FaTimes, FaWhatsapp } from "react-icons/fa";
import { useLanguage } from "@/components/language-provider";
import { unverifiedContact } from "@/content/project";

const WHATSAPP_URL =
  `https://wa.me/${unverifiedContact.whatsappPhone}?text=` +
  encodeURIComponent("مرحباً، أريد الاستفسار عن وحدات ترينتي مول التجارية");

export function MobileNav() {
  const { tr } = useLanguage();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      document.body.style.overflow = "hidden";
      closeButtonRef.current?.focus();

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

      return () => {
        document.removeEventListener("keydown", onKeyDown);
        document.removeEventListener("mousedown", onPointerDown);
        document.body.style.overflow = "";
      };
    } else {
      document.body.style.overflow = "";
    }
  }, [open]);

  const links = [
    { href: "/#opportunities", label: tr("الفرص", "Opportunities") },
    { href: "/units", label: tr("استكشف المساحات", "Explore spaces") },
    { href: "/corporate-partners", label: tr("شراكات الشركات", "Corporate") },
    { href: "/contact", label: tr("تواصل معنا", "Contact") },
  ];

  const menu = (
    <div id="mobile-menu" ref={panelRef} className={`mobile-menu ${open ? "mobile-menu-open" : ""}`} hidden={!open}>
      <div className="mobile-menu-header">
        <span>{tr("القائمة", "Menu")}</span>
        <button
          ref={closeButtonRef}
          type="button"
          className="mobile-menu-close"
          aria-label={tr("إغلاق القائمة", "Close menu")}
          onClick={() => {
            setOpen(false);
            buttonRef.current?.focus();
          }}
        >
          <FaTimes size={18} aria-hidden="true" />
        </button>
      </div>
      <nav aria-label={tr("التنقل الرئيسي", "Main navigation")}>
        {links.map((link) => (
          <Link key={link.href} href={link.href} onClick={() => setOpen(false)}>
            {link.label}
          </Link>
        ))}
        <Link
          className="button button-gold mobile-menu-inquiry"
          href="/contact"
          onClick={() => setOpen(false)}
        >
          {tr("ابدأ استفسارك", "Start enquiry")}
        </Link>
        <div className="mobile-menu-contacts">
          <a
            href={`tel:${unverifiedContact.primaryPhoneTel}`}
            onClick={() => setOpen(false)}
          >
            <FaPhone size={14} aria-hidden="true" />
            <span dir="ltr">{unverifiedContact.primaryPhone}</span>
          </a>
          <div className="mobile-menu-socials" aria-label={tr("حسابات التواصل", "Social & contact links")}>
            <a
              href={unverifiedContact.facebookUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={tr("فيسبوك", "Facebook")}
              title={tr("فيسبوك", "Facebook")}
              onClick={() => setOpen(false)}
            >
              <FaFacebookF size={16} aria-hidden="true" />
            </a>
            <a
              href="https://www.instagram.com/trinitymall.new.asyut/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label={tr("إنستغرام", "Instagram")}
              title={tr("إنستغرام", "Instagram")}
              onClick={() => setOpen(false)}
            >
              <FaInstagram size={16} aria-hidden="true" />
            </a>
            <a
              href={WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={tr("واتساب", "WhatsApp")}
              title={tr("واتساب", "WhatsApp")}
              onClick={() => setOpen(false)}
            >
              <FaWhatsapp size={16} aria-hidden="true" />
            </a>
            <a
              href={`mailto:${unverifiedContact.email}`}
              aria-label={tr("البريد الإلكتروني", "Email")}
              title={tr("البريد الإلكتروني", "Email")}
              onClick={() => setOpen(false)}
            >
              <FaEnvelope size={16} aria-hidden="true" />
            </a>
          </div>
        </div>
      </nav>
    </div>
  );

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
      {open ? createPortal(menu, document.body) : null}
    </div>
  );
}
