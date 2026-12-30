"use client";

import { FaWhatsapp } from "react-icons/fa";
import { useLanguage } from "@/components/language-provider";
import { whatsappEnquiryMessage } from "@/content/project";

const WHATSAPP_URL =
  "https://wa.me/201134193688?text=" +
  encodeURIComponent(whatsappEnquiryMessage);

export function FloatingWhatsApp() {
  const { tr } = useLanguage();

  return (
    <a
      href={WHATSAPP_URL}
      target="_blank"
      rel="noopener noreferrer"
      className="floating-whatsapp"
      aria-label={tr("تواصل عبر واتساب", "Contact via WhatsApp")}
      title={tr("تواصل عبر واتساب: 01134193688", "WhatsApp: 01134193688")}
    >
      <FaWhatsapp size={28} aria-hidden="true" />
    </a>
  );
}
