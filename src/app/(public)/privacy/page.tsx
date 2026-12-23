import type { Metadata } from "next";
import { LegalContent } from "@/components/legal-content";
import { POLICY_VERSION, privacySections } from "@/content/legal";

export const metadata: Metadata = {
  title: "سياسة الخصوصية",
  description: "كيف يجمع Trinity Mall بيانات الاستفسارات ويحفظها ويستخدمها.",
  alternates: { canonical: "/privacy" },
  openGraph: {
    title: "سياسة الخصوصية | Trinity Mall",
    description: "كيف يجمع Trinity Mall بيانات الاستفسارات ويحفظها ويستخدمها.",
    url: "/privacy",
    locale: "ar_EG",
    images: ["/brand/opengraph.jpg"],
  },
  twitter: {
    card: "summary_large_image",
    title: "سياسة الخصوصية | Trinity Mall",
    description: "كيف يجمع Trinity Mall بيانات الاستفسارات ويحفظها ويستخدمها.",
    images: ["/brand/opengraph.jpg"],
  },
};

export default function PrivacyPage() {
  return (
    <LegalContent
      kicker={{ ar: "الخصوصية", en: "PRIVACY" }}
      title={{ ar: "سياسة الخصوصية.", en: "Privacy Policy." }}
      version={POLICY_VERSION}
      sections={privacySections}
    />
  );
}
