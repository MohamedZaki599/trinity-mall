import type { Metadata } from "next";
import { ContactContent } from "@/components/contact-content";
import type { EnquiryContext } from "@/components/enquiry-form";

export const metadata: Metadata = {
  title: "تواصل مع Trinity Mall",
  description: "أرسل استفسارًا عن نشاطك ومساحتك التقريبية في Trinity Mall بأسيوط الجديدة. الافتتاح 1 يونيو 2027.",
  alternates: { canonical: "/contact" },
  openGraph: {
    title: "تواصل مع Trinity Mall",
    description: "أرسل استفسارًا عن نشاطك ومساحتك التقريبية في Trinity Mall بأسيوط الجديدة.",
    url: "/contact",
    locale: "ar_EG",
    images: ["/brand/opengraph.jpg"],
  },
  twitter: {
    card: "summary_large_image",
    title: "تواصل مع Trinity Mall",
    description: "أرسل استفسارًا عن نشاطك ومساحتك التقريبية في Trinity Mall بأسيوط الجديدة.",
    images: ["/brand/opengraph.jpg"],
  },
};

export const instant = false;

type SearchParams = Record<string, string | string[] | undefined>;

export default async function ContactPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const value = (key: string) => typeof params[key] === "string" ? params[key] as string : "";
  const intentValue = value("intent");
  const normalizedIntent = intentValue === "purchase" ? "buy" : intentValue;
  const intent: EnquiryContext["intent"] = ["buy", "rent", "corporate"].includes(normalizedIntent)
    ? normalizedIntent as EnquiryContext["intent"]
    : undefined;
  const areaValue = value("area");
  const context: EnquiryContext = {
    intent,
    activity: (value("activity") || value("interest")).slice(0, 200),
    approximateArea: /^[1-9]\d{0,4}$/.test(areaValue) ? areaValue : "",
    sourcePage: value("source_page").startsWith("/") ? value("source_page").slice(0, 500) : "/contact",
    sourceSection: value("section").slice(0, 100) || "contact-form",
  };

  return <ContactContent initialContext={context} />;
}
