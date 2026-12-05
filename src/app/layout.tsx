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
    default: "Trinity Mall | وحدات تجارية وإدارية في أسيوط الجديدة",
    template: "%s | Trinity Mall",
  },
  description:
    "مساحات تجارية وإدارية للبيع والتأجير في Trinity Mall بمدينة أسيوط الجديدة أمام إدارة المرور، مع مسار مخصص للبنوك والشركات. مقدم 50% والباقي على سنة أو سنتين، والسعر عند المعاينة والتفاوض.",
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
      "مساحات تجارية وإدارية للبيع والتأجير في Trinity Mall بمدينة أسيوط الجديدة أمام إدارة المرور. مقدم 50% والباقي على سنة أو سنتين، والسعر عند المعاينة والتفاوض.",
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
  "@type": ["ShoppingCenter", "LocalBusiness"],
  name: "Trinity Mall",
  url: "https://www.trinity-mall.shop",
  image: "https://www.trinity-mall.shop/brand/opengraph.jpg",
  logo: "https://www.trinity-mall.shop/brand/logo.png",
  telephone: ["+201222373445", "+201119027005"],
  email: "trinitymall.asyut@gmail.com",
  address: {
    "@type": "PostalAddress",
    streetAddress: "أمام إدارة المرور، مدينة أسيوط الجديدة",
    addressLocality: "New Assiut",
    addressRegion: "Assiut Governorate",
    addressCountry: "EG",
  },
  openingHoursSpecification: [
    {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: [
        "Monday",
        "Tuesday",
        "Wednesday",
        "Thursday",
        "Friday",
        "Saturday",
        "Sunday",
      ],
      opens: "10:00",
      closes: "24:00",
    },
  ],
  openingDate: "2027-06-01",
  hasMap:
    "https://www.google.com/maps/search/?api=1&query=Trinity%20Mall%20New%20Assiut%20City%20opposite%20Traffic%20Department",
  sameAs: ["https://www.facebook.com/trinity.mall.new.asyut"],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ar" dir="rtl" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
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
