import "../globals.css";
import "../overrides.css";
import "../production.css";
import { LanguageProvider } from "@/components/language-provider";

export const metadata = { title: "Trinity Mall CRM", robots: { index: false, follow: false } };

// A separate root forces a document navigation across the public/CRM boundary.
// Third-party public scripts cannot survive in the CRM document.
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <html lang="ar" dir="rtl" suppressHydrationWarning><body>
    <a className="skip-link" href="#main">تخطَّ إلى المحتوى</a>
    <LanguageProvider>{children}</LanguageProvider>
  </body></html>;
}
