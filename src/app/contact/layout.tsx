import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "تواصل معنا واحجز معاينة",
  description:
    "أرسل استفسارك للتملك أو التأجير أو شراكات الشركات في Trinity Mall بأسيوط الجديدة، أو احجز زيارة ميدانية للموقع.",
  alternates: { canonical: "/contact" },
  openGraph: {
    title: "تواصل معنا واحجز معاينة | Trinity Mall",
    description:
      "أرسل استفسارك للتملك أو التأجير أو شراكات الشركات في Trinity Mall بأسيوط الجديدة.",
    url: "/contact",
    locale: "ar_EG",
    images: ["/brand/opengraph.jpg"],
  },
  twitter: {
    card: "summary_large_image",
    title: "تواصل معنا واحجز معاينة | Trinity Mall",
    description:
      "أرسل استفسارك للتملك أو التأجير أو شراكات الشركات في Trinity Mall بأسيوط الجديدة.",
    images: ["/brand/opengraph.jpg"],
  },
};

export default function ContactLayout({ children }: { children: React.ReactNode }) {
  return children;
}
