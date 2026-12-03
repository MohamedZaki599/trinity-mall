import type { Metadata } from "next";
import "./globals.css";
import "./overrides.css";
import "./production.css";
import { FloatingWhatsApp } from "@/components/floating-whatsapp";
import { LanguageProvider } from "@/components/language-provider";
import { siteUrl } from "@/lib/env";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Trinity Mall | Sales, Leasing & Partnerships",
    template: "%s | Trinity Mall",
  },
  description:
    "Commercial and administrative spaces for sale or lease at Trinity Mall, New Assiut City, with a dedicated corporate partnership route.",
  icons: {
    icon: "/brand/website-logo-icon.svg",
    shortcut: "/brand/website-logo-icon.svg",
    apple: "/brand/website-logo-transparent.png",
  },
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: "Trinity Mall",
    title: "Trinity Mall | Sales, Leasing & Partnerships",
    description:
      "Commercial and administrative spaces for sale or lease at Trinity Mall, New Assiut City.",
    url: "/",
    locale: "ar_EG",
    alternateLocale: ["en_US"],
    images: [
      {
        url: "/brand/opengraph-1200x630.jpg",
        width: 1200,
        height: 630,
        alt: "Trinity Mall — New Assiut City",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Trinity Mall | Sales, Leasing & Partnerships",
    description:
      "Commercial and administrative spaces for sale or lease at Trinity Mall, New Assiut City.",
    images: ["/brand/opengraph-1200x630.jpg"],
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ar" dir="rtl" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body>
        <a className="skip-link" href="#main">
          تخطَّ إلى المحتوى
        </a>
        <LanguageProvider>
          {children}
          <FloatingWhatsApp />
        </LanguageProvider>
      </body>
    </html>
  );
}
