import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "استكشف المساحات والوحدات",
  description:
    "استعرض نماذج توضيحية للمساحات التجارية والإدارية في Trinity Mall بأسيوط الجديدة. يتم تأكيد التوافر والشروط عند المعاينة.",
  alternates: { canonical: "/units" },
  openGraph: {
    title: "استكشف المساحات والوحدات | Trinity Mall",
    description:
      "استعرض نماذج توضيحية للمساحات التجارية والإدارية في Trinity Mall بأسيوط الجديدة.",
    url: "/units",
    locale: "ar_EG",
    images: ["/brand/opengraph.jpg"],
  },
  twitter: {
    card: "summary_large_image",
    title: "استكشف المساحات والوحدات | Trinity Mall",
    description:
      "استعرض نماذج توضيحية للمساحات التجارية والإدارية في Trinity Mall بأسيوط الجديدة.",
    images: ["/brand/opengraph.jpg"],
  },
};

export default function UnitsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
