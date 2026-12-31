import type { Metadata } from "next";
import "../globals.css";
import "../overrides.css";
import "../production.css";
import { FloatingWhatsApp } from "@/components/floating-whatsapp";
import { AttributionRecorder } from "@/components/attribution-recorder";
import { LanguageProvider } from "@/components/language-provider";
import { MetaPixel } from "@/components/meta-pixel";
import Script from "next/script";
import { siteUrl } from "@/lib/env";



export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Trinity Mall | وحدات تجارية وإدارية في أسيوط الجديدة",
    template: "%s | Trinity Mall",
  },
  description:
    "Trinity Mall في أسيوط الجديدة أمام إدارة المرور. مساحات تجارية وإدارية تبدأ من 20 م². الافتتاح 1 يونيو 2027، والتسليم هيكل مفتوح لتجهيز كل علامة هويتها.",
  icons: {
    icon: "/brand/favicon.png",
    shortcut: "/brand/favicon.png",
    apple: "/brand/favicon.png",
  },
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: "Trinity Mall",
    title: "Trinity Mall | وحدات تجارية وإدارية في أسيوط الجديدة",
    description:
      "Trinity Mall في أسيوط الجديدة أمام إدارة المرور. مساحات تجارية وإدارية تبدأ من 20 م². الافتتاح 1 يونيو 2027.",
    url: "/",
    locale: "ar_EG",
    images: [
      {
        url: "/brand/opengraph.jpg",
        width: 1200,
        height: 630,
        alt: "Trinity Mall — مدينة أسيوط الجديدة",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Trinity Mall | وحدات تجارية وإدارية في أسيوط الجديدة",
    description:
      "مساحات تجارية وإدارية للبيع والتأجير في Trinity Mall بمدينة أسيوط الجديدة أمام إدارة المرور.",
    images: ["/brand/opengraph.jpg"],
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "ShoppingCenter",
  name: "Trinity Mall",
  url: "https://www.trinity-mall.shop",
  image: "https://www.trinity-mall.shop/brand/opengraph.jpg",
  logo: "https://www.trinity-mall.shop/brand/logo.png",
  telephone: ["+201134193688", "+201222373445"],
  email: "info@trinity-mall.shop",
  address: {
    "@type": "PostalAddress",
    streetAddress: "أسيوط الجديدة، أمام إدارة المرور مباشرة",
    addressLocality: "New Assiut",
    addressRegion: "Assiut Governorate",
    addressCountry: "EG",
  },
  openingDate: "2027-06-01",
  hasMap: "https://maps.google.com/?cid=13423641695619682595",
  sameAs: [
    "https://www.facebook.com/trinity.mall.new.asyut",
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ar" dir="rtl" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body>
        <Script src="/scripts/first-touch-attribution.js" strategy="beforeInteractive" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <a className="skip-link" href="#main">
          تخطَّ إلى المحتوى
        </a>
        <LanguageProvider>
          <AttributionRecorder />
          {children}
          <FloatingWhatsApp />
        </LanguageProvider>
        <MetaPixel />
      </body>
    </html>
  );
}
