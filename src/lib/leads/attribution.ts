export type InquiryIntent = "buy" | "rent" | "corporate" | "general";

export type LeadAttribution = {
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  utmTerm: string | null;
  landingPage: string | null;
  referrer: string | null;
  intent: InquiryIntent;
  activity: string | null;
  sourcePage: string;
  sourceSection: string | null;
};

export type LandingAttribution = Pick<
  LeadAttribution,
  "utmSource" | "utmMedium" | "utmCampaign" | "utmContent" | "utmTerm" | "landingPage" | "referrer"
>;

const STORAGE_KEY = "trinity-lead-attribution-v1";
const intentValues = new Set<InquiryIntent>(["buy", "rent", "corporate", "general"]);

function limitedText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const clean = value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max).trim();
  return clean || null;
}

function safeLandingPath(value: unknown): string | null {
  const clean = limitedText(value, 500);
  if (!clean || !clean.startsWith("/") || clean.startsWith("//")) return null;
  try {
    const parsed = new URL(clean, "https://trinity-mall.shop");
    return parsed.origin === "https://trinity-mall.shop" ? parsed.pathname.slice(0, 500) : null;
  } catch {
    return null;
  }
}

function safeReferrer(value: unknown): string | null {
  const clean = limitedText(value, 1000);
  if (!clean) return null;
  try {
    const parsed = new URL(clean);
    if (!(["https:", "http:"].includes(parsed.protocol)) || parsed.username || parsed.password) return null;
    return `${parsed.origin}${parsed.pathname}`.slice(0, 500);
  } catch {
    return null;
  }
}

export function normalizeLandingAttribution(raw: Record<string, unknown>): LandingAttribution {
  return {
    utmSource: limitedText(raw.utmSource, 100),
    utmMedium: limitedText(raw.utmMedium, 100),
    utmCampaign: limitedText(raw.utmCampaign, 150),
    utmContent: limitedText(raw.utmContent, 150),
    utmTerm: limitedText(raw.utmTerm, 150),
    landingPage: safeLandingPath(raw.landingPage),
    referrer: safeReferrer(raw.referrer),
  };
}

export function normalizeLeadAttribution(raw: Record<string, unknown>): LeadAttribution {
  const intent = typeof raw.intent === "string" && intentValues.has(raw.intent as InquiryIntent)
    ? raw.intent as InquiryIntent
    : "general";
  return {
    ...normalizeLandingAttribution(raw),
    intent,
    activity: limitedText(raw.activity, 200),
    sourcePage: safeLandingPath(raw.sourcePage) ?? "/contact",
    sourceSection: limitedText(raw.sourceSection, 100),
  };
}

export function getOrCaptureLandingAttribution(): LandingAttribution {
  if (typeof window === "undefined") return normalizeLandingAttribution({});
  try {
    const saved = window.sessionStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed: unknown = JSON.parse(saved);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return normalizeLandingAttribution(parsed as Record<string, unknown>);
      }
    }
  } catch {
    // Continue with the current page when browser storage is unavailable.
  }

  const params = new URLSearchParams(window.location.search);
  const captured = normalizeLandingAttribution({
    utmSource: params.get("utm_source"),
    utmMedium: params.get("utm_medium"),
    utmCampaign: params.get("utm_campaign"),
    utmContent: params.get("utm_content"),
    utmTerm: params.get("utm_term"),
    landingPage: window.location.pathname,
    referrer: document.referrer,
  });
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(captured));
  } catch {
    // The attribution fields remain available in memory for this page.
  }
  return captured;
}
