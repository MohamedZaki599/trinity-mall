import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "شراكات الشركات والبنوك",
  description:
    "مسار مخصص للبنوك وشركات الاتصالات والعلامات التجارية ومشغلي الأغذية والمشروبات لطلب زيارة موقع في Trinity Mall.",
  alternates: { canonical: "/corporate-partners" },
  openGraph: {
    title: "شراكات الشركات والبنوك | Trinity Mall",
    description:
      "مسار مخصص للبنوك وشركات الاتصالات والعلامات التجارية لطلب زيارة موقع في Trinity Mall.",
    url: "/corporate-partners",
    locale: "ar_EG",
    images: ["/brand/opengraph.jpg"],
  },
  twitter: {
    card: "summary_large_image",
    title: "شراكات الشركات والبنوك | Trinity Mall",
    description:
      "مسار مخصص للبنوك وشركات الاتصالات والعلامات التجارية لطلب زيارة موقع في Trinity Mall.",
    images: ["/brand/opengraph.jpg"],
  },
};

export default function CorporateLayout({ children }: { children: React.ReactNode }) {
  return children;
}
