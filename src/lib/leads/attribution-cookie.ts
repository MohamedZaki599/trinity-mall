import {
  hasTrackedUtm,
  normalizeLandingAttribution,
  normalizeLeadAttribution,
  type LandingAttribution,
  type LeadAttribution,
} from "@/lib/leads/attribution";

export const FIRST_TOUCH_COOKIE_NAME = "trinity_first_touch_v1";
export const FIRST_TOUCH_COOKIE_MAX_AGE = 30 * 24 * 60 * 60;
const FIRST_TOUCH_COOKIE_VERSION = 1;
const MAX_COOKIE_LENGTH = 4096;

export type FirstTouchCookie = {
  version: typeof FIRST_TOUCH_COOKIE_VERSION;
  capturedAt: number;
  attribution: LandingAttribution;
};

export type FirstTouchCookieDecision =
  | { kind: "keep" }
  | { kind: "set"; value: string }
  | { kind: "none" };

export function isPublicAttributionPath(pathname: string): boolean {
  return pathname === "/" || pathname === "/units" || pathname === "/contact" ||
    pathname === "/corporate-partners" || pathname === "/privacy" || pathname === "/terms";
}

export function firstTouchFromRequest(
  url: URL,
  referrer: string | null,
  capturedAt = Date.now(),
): FirstTouchCookie {
  const params = url.searchParams;
  return {
    version: FIRST_TOUCH_COOKIE_VERSION,
    capturedAt,
    attribution: normalizeLandingAttribution({
      utmSource: params.get("utm_source"),
      utmMedium: params.get("utm_medium"),
      utmCampaign: params.get("utm_campaign"),
      utmContent: params.get("utm_content"),
      utmTerm: params.get("utm_term"),
      landingPage: url.pathname,
      referrer,
    }),
  };
}

export function serializeFirstTouchCookie(value: FirstTouchCookie): string | null {
  const attribution = normalizeLandingAttribution(value.attribution as unknown as Record<string, unknown>);
  if (!hasTrackedUtm(attribution) || !Number.isFinite(value.capturedAt)) return null;
  return encodeURIComponent(JSON.stringify({
    version: FIRST_TOUCH_COOKIE_VERSION,
    capturedAt: Math.max(0, Math.trunc(value.capturedAt)),
    attribution,
  } satisfies FirstTouchCookie));
}

export function parseFirstTouchCookie(value: string | null | undefined, now = Date.now()): FirstTouchCookie | null {
  if (!value || value.length > MAX_COOKIE_LENGTH) return null;
  try {
    let candidate = value;
    let parsed: unknown;
    let validJson = false;
    // Next's RequestCookies normally removes one URI layer. Other cookie
    // adapters can pass the wire value (one additional layer), so accept raw
    // JSON plus up to two encodings without unbounded recursive decoding.
    for (let layer = 0; layer <= 2; layer += 1) {
      try {
        parsed = JSON.parse(candidate);
        validJson = true;
        break;
      } catch {
        if (layer === 2) break;
        candidate = decodeURIComponent(candidate);
      }
    }
    if (!validJson) return null;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const raw = parsed as Record<string, unknown>;
    if (raw.version !== FIRST_TOUCH_COOKIE_VERSION || typeof raw.capturedAt !== "number" || !Number.isFinite(raw.capturedAt)) return null;
    const capturedAt = Math.min(Math.max(0, raw.capturedAt), now);
    if (now - capturedAt > FIRST_TOUCH_COOKIE_MAX_AGE * 1000) return null;
    if (!raw.attribution || typeof raw.attribution !== "object" || Array.isArray(raw.attribution)) return null;
    const attribution = normalizeLandingAttribution(raw.attribution as Record<string, unknown>);
    if (!hasTrackedUtm(attribution)) return null;
    return { version: FIRST_TOUCH_COOKIE_VERSION, capturedAt, attribution };
  } catch {
    return null;
  }
}

export function decideFirstTouchCookie(
  existingValue: string | null | undefined,
  incoming: FirstTouchCookie,
  now = Date.now(),
): FirstTouchCookieDecision {
  const existing = parseFirstTouchCookie(existingValue, now);
  if (existing) return { kind: "keep" };
  const value = serializeFirstTouchCookie(incoming);
  return value ? { kind: "set", value } : { kind: "none" };
}

export function mergeFirstTouchAttribution(
  clientValues: Record<string, unknown>,
  cookieValue: string | null | undefined,
  now = Date.now(),
): LeadAttribution {
  const client = normalizeLeadAttribution(clientValues);
  const serverFirstTouch = parseFirstTouchCookie(cookieValue, now);
  if (!serverFirstTouch) return client;
  return {
    ...client,
    ...serverFirstTouch.attribution,
  };
}
