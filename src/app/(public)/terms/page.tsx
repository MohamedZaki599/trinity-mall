import type { Metadata } from "next";
import { LegalContent } from "@/components/legal-content";
import { POLICY_VERSION, termsSections } from "@/content/legal";

export const metadata: Metadata = {
  title: "شروط الاستخدام",
  description: "الشروط المنظمة لاستخدام موقع Trinity Mall ونماذج الاستفسار.",
  alternates: { canonical: "/terms" },
  openGraph: {
    title: "شروط الاستخدام | Trinity Mall",
    description: "الشروط المنظمة لاستخدام موقع Trinity Mall ونماذج الاستفسار.",
    url: "/terms",
    locale: "ar_EG",
    images: ["/brand/opengraph.jpg"],
  },
  twitter: {
    card: "summary_large_image",
    title: "شروط الاستخدام | Trinity Mall",
    description: "الشروط المنظمة لاستخدام موقع Trinity Mall ونماذج الاستفسار.",
    images: ["/brand/opengraph.jpg"],
  },
};

export default function TermsPage() {
  return (
    <LegalContent
      kicker={{ ar: "الشروط", en: "TERMS" }}
      title={{ ar: "شروط الاستخدام.", en: "Terms of Use." }}
      version={POLICY_VERSION}
      sections={termsSections}
    />
  );
}
