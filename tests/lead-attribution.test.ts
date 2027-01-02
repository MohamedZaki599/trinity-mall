import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { afterEach, test } from "node:test";
import { normalizeLeadAttribution, normalizeLandingAttribution, getOrCaptureLandingAttribution } from "../src/lib/leads/attribution";
import { parseEnquiryInput } from "../src/lib/validation/enquiry";

const originalWindow = globalThis.window;
const originalDocument = globalThis.document;

afterEach(() => {
  Object.defineProperty(globalThis, "window", { configurable: true, value: originalWindow });
  Object.defineProperty(globalThis, "document", { configurable: true, value: originalDocument });
});

test("captures landing UTMs once and preserves them after navigation", () => {
  const values = new Map<string, string>();
  const location = {
    pathname: "/units",
    search: "?utm_source=search&utm_medium=cpc&utm_campaign=winter&utm_content=tile&utm_term=mall",
  };
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      location,
      sessionStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
      },
    },
  });
  Object.defineProperty(globalThis, "document", { configurable: true, value: { referrer: "https://example.test/campaign?customer=omit" } });

  const first = getOrCaptureLandingAttribution();
  location.pathname = "/contact";
  location.search = "";
  const later = getOrCaptureLandingAttribution();

  assert.equal(first.utmSource, "search");
  assert.equal(first.utmCampaign, "winter");
  assert.equal(first.landingPage, "/units");
  assert.equal(first.referrer, "https://example.test/campaign");
  assert.deepEqual(later, first);
});

test("keeps the early first-touch snapshot after the address bar loses the UTM query", () => {
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      location: { pathname: "/units", search: "" },
      __trinityFirstTouchCandidate: {
        utmSource: "package1-production",
        utmMedium: "qa",
        utmCampaign: "publish-2026-12-31",
        utmContent: "bank-buy",
        utmTerm: "commercial",
        landingPage: "/units",
        referrer: "",
        capturedAt: Date.now(),
      },
      sessionStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
      },
    },
  });
  Object.defineProperty(globalThis, "document", { configurable: true, value: { referrer: "" } });

  const attribution = getOrCaptureLandingAttribution();
  assert.equal(attribution.utmSource, "package1-production");
  assert.equal(attribution.utmMedium, "qa");
  assert.equal(attribution.utmCampaign, "publish-2026-12-31");
  assert.equal(attribution.landingPage, "/units");
});

test("promotes the first tracked touch over an earlier untracked page and keeps it first-touch", () => {
  const now = Date.now();
  const values = new Map<string, string>([["trinity-lead-attribution-v1", JSON.stringify({
    version: 2,
    capturedAt: now - 1000,
    attribution: { utmSource: null, utmMedium: null, utmCampaign: null, utmContent: null, utmTerm: null, landingPage: "/", referrer: null },
  })]]);
  const candidate = {
    utmSource: null,
    utmMedium: null,
    utmCampaign: null,
    utmContent: null,
    utmTerm: null,
    landingPage: "/",
    referrer: null,
    capturedAt: now,
  };
  const windowValue: Record<string, unknown> = {
    location: { pathname: "/units", search: "?utm_source=first-campaign&utm_medium=paid&utm_campaign=spring" },
    __trinityFirstTouchCandidate: candidate,
    sessionStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    },
  };
  Object.defineProperty(globalThis, "window", { configurable: true, value: windowValue });
  Object.defineProperty(globalThis, "document", { configurable: true, value: { referrer: "" } });

  assert.equal(getOrCaptureLandingAttribution().utmCampaign, "spring");
  (windowValue.location as { search: string }).search = "?utm_source=later-campaign";
  windowValue.__trinityFirstTouchCandidate = { ...candidate, capturedAt: Date.now() };
  assert.equal(getOrCaptureLandingAttribution().utmCampaign, "spring");
});

test("client sessionStorage replaces homepage untracked first touch with tracked /units touch", () => {
  const values = new Map<string, string>();
  const location = { pathname: "/", search: "" };
  const windowValue: Record<string, unknown> = {
    location,
    sessionStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    },
  };
  Object.defineProperty(globalThis, "window", { configurable: true, value: windowValue });
  Object.defineProperty(globalThis, "document", { configurable: true, value: { referrer: "" } });

  const homepage = getOrCaptureLandingAttribution();
  assert.equal(homepage.landingPage, "/");
  assert.equal(homepage.utmSource, null);

  location.pathname = "/units";
  location.search = "?utm_source=manual-aa2&utm_medium=qa&utm_campaign=raw-cookie-2027-01-02";
  windowValue.__trinityFirstTouchCandidate = {
    utmSource: "manual-aa2",
    utmMedium: "qa",
    utmCampaign: "raw-cookie-2027-01-02",
    landingPage: "/units",
    capturedAt: Date.now(),
  };
  const units = getOrCaptureLandingAttribution();
  assert.equal(units.utmSource, "manual-aa2");
  assert.equal(units.utmMedium, "qa");
  assert.equal(units.utmCampaign, "raw-cookie-2027-01-02");
  assert.equal(units.landingPage, "/units");

  location.pathname = "/contact";
  location.search = "";
  windowValue.__trinityFirstTouchCandidate = undefined;
  assert.deepEqual(getOrCaptureLandingAttribution(), units);
});

test("expires saved first-touch attribution after 30 days", () => {
  const values = new Map<string, string>([["trinity-lead-attribution-v1", JSON.stringify({
    version: 2,
    capturedAt: Date.now() - 31 * 24 * 60 * 60 * 1000,
    attribution: { utmSource: "expired", utmMedium: null, utmCampaign: null, utmContent: null, utmTerm: null, landingPage: "/units", referrer: null },
  })]]);
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      location: { pathname: "/contact", search: "?utm_source=current" },
      sessionStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
      },
    },
  });
  Object.defineProperty(globalThis, "document", { configurable: true, value: { referrer: "" } });

  const attribution = getOrCaptureLandingAttribution();
  assert.equal(attribution.utmSource, "current");
  assert.equal(attribution.landingPage, "/contact");
});

test("limits attribution lengths and rejects unsafe page or referrer values", () => {
  const attribution = normalizeLeadAttribution({
    utmSource: "s".repeat(140),
    utmMedium: "m".repeat(140),
    utmCampaign: "c".repeat(180),
    utmContent: "d".repeat(180),
    utmTerm: "t".repeat(180),
    landingPage: "//outside.example/path",
    referrer: "https://user:pass@example.test/path?private=value",
    intent: "admin",
    activity: "a".repeat(240),
    sourcePage: "/units",
    sourceSection: "x".repeat(120),
  });

  assert.equal(attribution.utmSource?.length, 100);
  assert.equal(attribution.utmMedium?.length, 100);
  assert.equal(attribution.utmCampaign?.length, 150);
  assert.equal(attribution.utmContent?.length, 150);
  assert.equal(attribution.utmTerm?.length, 150);
  assert.equal(attribution.activity?.length, 200);
  assert.equal(attribution.sourceSection?.length, 100);
  assert.equal(attribution.landingPage, null);
  assert.equal(attribution.referrer, null);
  assert.equal(attribution.intent, "general");
  assert.equal(attribution.sourcePage, "/units");
});

test("accepts a safe referrer without its query string", () => {
  const attribution = normalizeLandingAttribution({
    referrer: "https://publisher.example/article?email=private#section",
  });
  assert.equal(attribution.referrer, "https://publisher.example/article");
});

test("allows an enquiry without UTM values", () => {
  const attribution = normalizeLeadAttribution({
    intent: "buy",
    activity: "Retail",
    sourcePage: "/",
    sourceSection: "homepage-buy",
  });
  assert.equal(attribution.utmSource, null);
  assert.equal(attribution.utmCampaign, null);
  assert.equal(attribution.intent, "buy");
  assert.equal(attribution.sourcePage, "/");
});

test("captures a direct contact landing without inventing UTM fields", () => {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { location: { pathname: "/contact", search: "" }, sessionStorage: { getItem: () => null, setItem: () => undefined } },
  });
  Object.defineProperty(globalThis, "document", { configurable: true, value: { referrer: "" } });
  const attribution = getOrCaptureLandingAttribution();
  assert.equal(attribution.landingPage, "/contact");
  assert.equal(attribution.utmSource, null);
  assert.equal(attribution.utmMedium, null);
  assert.equal(attribution.utmCampaign, null);
});

test("rejects oversized activity values at the enquiry boundary", () => {
  const result = parseEnquiryInput({
    name: "Test User",
    phone: "01134193688",
    email: "",
    category: "corporate",
    business: "a".repeat(201),
    area: "80",
    message: "",
    locale: "ar",
    consent: "on",
  });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.fields.business, "INVALID_BUSINESS");
});

test("stores attribution as an optional JSONB field and exposes it in CRM detail", async () => {
  const migration = await readFile("drizzle/0011_faithful_sprite.sql", "utf8");
  const schema = await readFile("src/db/schema.ts", "utf8");
  const reads = await readFile("src/db/pipeline-reads.ts", "utf8");
  const detail = await readFile("src/components/admin/lead-detail.tsx", "utf8");
  const form = await readFile("src/components/enquiry-form.tsx", "utf8");
  const layout = await readFile("src/app/(public)/layout.tsx", "utf8");
  const earlyCapture = await readFile("public/scripts/first-touch-attribution.js", "utf8");
  assert.match(migration, /ADD COLUMN "attribution" jsonb/);
  assert.match(schema, /attribution: jsonb\("attribution"\)/);
  assert.match(reads, /lead\.attribution/);
  assert.match(detail, /lead\.attribution\?\.utmCampaign/);
  assert.match(form, /<Link href="\/privacy">/);
  assert.match(form, /name="utm_campaign"/);
  assert.match(layout, /first-touch-attribution\.js[\s\S]*strategy="beforeInteractive"/);
  assert.match(earlyCapture, /utm_campaign/);
});

test("keeps legal copy in draft, uses the production sitemap host and exact map place", async () => {
  const legal = await readFile("src/content/legal.ts", "utf8");
  const sitemap = await readFile("src/app/sitemap.ts", "utf8");
  const project = await readFile("src/content/project.ts", "utf8");
  assert.match(legal, /initial operational draft currently under final legal review/);
  assert.doesNotMatch(legal, /sample data for illustration only|بيانات تجريبية للتوضيح فقط/i);
  assert.match(sitemap, /https:\/\/www\.trinity-mall\.shop/);
  assert.doesNotMatch(sitemap, /siteUrl/);
  assert.match(project, /https:\/\/maps\.google\.com\/\?cid=13423641695619682595/);
});
