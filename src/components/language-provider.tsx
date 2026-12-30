"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";

export type Locale = "ar" | "en";
type LanguageContextValue = { locale: Locale; isArabic: boolean; setLocale: (locale: Locale) => void; tr: (ar: string, en: string) => string };
const LanguageContext = createContext<LanguageContextValue | null>(null);
const localeKey = "trinity-locale";

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const storageKey = pathname === "/admin" || pathname?.startsWith("/admin/")
    ? "trinity-crm-locale" : localeKey;
  return <LanguagePreference key={storageKey} storageKey={storageKey}>{children}</LanguagePreference>;
}

function LanguagePreference({ children, storageKey }: { children: React.ReactNode; storageKey: string }) {
  const [selection, setSelection] = useState<Locale | null>(null);
  const publicArabicOnly = storageKey === localeKey;
  const locale = publicArabicOnly ? "ar" : selection ?? "ar";
  useEffect(() => {
    if (publicArabicOnly) return;
    const timer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem(storageKey);
        if (saved === "ar" || saved === "en") setSelection((current) => current ?? saved);
      } catch {
        // Use the default locale if storage is unavailable.
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [publicArabicOnly, storageKey]);

  const setLocale = useCallback((selection: Locale) => {
    if (publicArabicOnly) return;
    setSelection(selection);
    try {
      window.localStorage.setItem(storageKey, selection);
    } catch {
      // Keep the preference for this document if storage is unavailable.
    }
  }, [publicArabicOnly, storageKey]);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
  }, [locale]);
  const value = useMemo(() => ({ locale, isArabic: locale === "ar", setLocale, tr: (ar: string, en: string) => locale === "ar" ? ar : en }), [locale, setLocale]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("useLanguage must be used inside LanguageProvider");
  return context;
}
