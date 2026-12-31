import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "مسارات الاهتمام بالمساحات",
  description:
    "سجّل اهتمامك بنشاط تجاري أو إداري في Trinity Mall بأسيوط الجديدة. المساحات النهائية تعتمد على المخطط المعتمد ومتطلبات النشاط.",
  alternates: { canonical: "/units" },
  openGraph: {
    title: "مسارات الاهتمام بالمساحات | Trinity Mall",
    description:
      "سجّل اهتمامك بنشاط تجاري أو إداري في Trinity Mall بأسيوط الجديدة.",
    url: "/units",
    locale: "ar_EG",
    images: ["/brand/opengraph.jpg"],
  },
  twitter: {
    card: "summary_large_image",
    title: "مسارات الاهتمام بالمساحات | Trinity Mall",
    description:
      "سجّل اهتمامك بنشاط تجاري أو إداري في Trinity Mall بأسيوط الجديدة.",
    images: ["/brand/opengraph.jpg"],
  },
};

export default function UnitsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
