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
const STORAGE_VERSION = 2;
// First-touch metadata stays in this tab's session and is ignored after 30 days.
const ATTRIBUTION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const intentValues = new Set<InquiryIntent>(["buy", "rent", "corporate", "general"]);

type StoredLandingAttribution = {
  version: typeof STORAGE_VERSION;
  capturedAt: number;
  attribution: LandingAttribution;
};

declare global {
  interface Window {
    __trinityFirstTouchCandidate?: unknown;
  }
}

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

export function hasTrackedUtm(attribution: LandingAttribution): boolean {
  return Boolean(
    attribution.utmSource || attribution.utmMedium || attribution.utmCampaign ||
    attribution.utmContent || attribution.utmTerm,
  );
}

function captureFromLocation(): StoredLandingAttribution {
  const params = new URLSearchParams(window.location.search);
  const now = Date.now();
  const current = normalizeLandingAttribution({
    utmSource: params.get("utm_source"),
    utmMedium: params.get("utm_medium"),
    utmCampaign: params.get("utm_campaign"),
    utmContent: params.get("utm_content"),
    utmTerm: params.get("utm_term"),
    landingPage: window.location.pathname,
    referrer: document.referrer,
  });
  const early = window.__trinityFirstTouchCandidate;

  if (early && typeof early === "object" && !Array.isArray(early)) {
    const raw = early as Record<string, unknown>;
    const earlyAttribution = normalizeLandingAttribution(raw);
    if (hasTrackedUtm(earlyAttribution)) {
      const capturedAt = typeof raw.capturedAt === "number" && Number.isFinite(raw.capturedAt)
        ? Math.min(raw.capturedAt, now)
        : now;
      if (now - capturedAt <= ATTRIBUTION_TTL_MS) {
        return { version: STORAGE_VERSION, capturedAt, attribution: earlyAttribution };
      }
    }
  }

  return { version: STORAGE_VERSION, capturedAt: now, attribution: current };
}

function readStoredAttribution(value: string, now: number): StoredLandingAttribution | null {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const raw = parsed as Record<string, unknown>;

    // Migrate the previous plain-object session value without dropping a tracked first touch.
    if (!Object.hasOwn(raw, "attribution")) {
      return {
        version: STORAGE_VERSION,
        capturedAt: now,
        attribution: normalizeLandingAttribution(raw),
      };
    }

    if (!raw.attribution || typeof raw.attribution !== "object" || Array.isArray(raw.attribution)) return null;
    if (typeof raw.capturedAt !== "number" || !Number.isFinite(raw.capturedAt)) return null;
    const capturedAt = Math.min(raw.capturedAt, now);
    if (now - capturedAt > ATTRIBUTION_TTL_MS) return null;
    return {
      version: STORAGE_VERSION,
      capturedAt,
      attribution: normalizeLandingAttribution(raw.attribution as Record<string, unknown>),
    };
  } catch {
    return null;
  }
}

export function getOrCaptureLandingAttribution(): LandingAttribution {
  if (typeof window === "undefined") return normalizeLandingAttribution({});
  const current = captureFromLocation();
  try {
    const saved = window.sessionStorage.getItem(STORAGE_KEY);
    const previous = saved ? readStoredAttribution(saved, Date.now()) : null;
    // Preserve an existing tracked touch; replace an untracked first page only when UTMs arrive.
    const selected = previous && (hasTrackedUtm(previous.attribution) || !hasTrackedUtm(current.attribution))
      ? previous
      : current;
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(selected));
    return selected.attribution;
  } catch {
    // The captured first page remains available in memory if storage is unavailable.
    return current.attribution;
  }
}
