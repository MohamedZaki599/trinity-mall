import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { NextRequest } from "next/server";
import { proxy, config } from "../src/proxy";
import { buildEnquirySubmission } from "../src/lib/leads/enquiry-submission";
import {
  decideFirstTouchCookie,
  FIRST_TOUCH_COOKIE_MAX_AGE,
  FIRST_TOUCH_COOKIE_NAME,
  firstTouchFromRequest,
  mergeFirstTouchAttribution,
  parseFirstTouchCookie,
  serializeFirstTouchCookie,
} from "../src/lib/leads/attribution-cookie";

const originalNodeEnv = process.env.NODE_ENV;
const mutableEnv = process.env as Record<string, string | undefined>;

afterEach(() => {
  if (originalNodeEnv === undefined) delete mutableEnv.NODE_ENV;
  else mutableEnv.NODE_ENV = originalNodeEnv;
});

function trackedRequest(path: string, now = Date.now()) {
  const url = new URL(`https://preview.example${path}`);
  return firstTouchFromRequest(url, "https://publisher.example/launch?discard=private", now);
}

test("initial public /units request sets a bounded first-touch cookie with secure production flags", async () => {
  mutableEnv.NODE_ENV = "production";
  const request = new NextRequest("https://preview.example/units?utm_source=source&utm_medium=qa&utm_campaign=campaign&utm_content=creative&utm_term=bank", {
    headers: { referer: "https://publisher.example/launch?discard=private" },
  });
  const response = await proxy(request);
  const cookie = response.cookies.get(FIRST_TOUCH_COOKIE_NAME);
  assert.ok(cookie?.value);
  const serialized = response.headers.get("set-cookie") ?? "";
  assert.match(serialized, /HttpOnly/i);
  assert.match(serialized, /SameSite=Lax/i);
  assert.match(serialized, /Path=\//i);
  assert.match(serialized, /Secure/i);
  assert.match(serialized, new RegExp(`Max-Age=${FIRST_TOUCH_COOKIE_MAX_AGE}`));
  assert.deepEqual(parseFirstTouchCookie(cookie.value)?.attribution, {
    utmSource: "source",
    utmMedium: "qa",
    utmCampaign: "campaign",
    utmContent: "creative",
    utmTerm: "bank",
    landingPage: "/units",
    referrer: "https://publisher.example/launch",
  });
});

test("a clean /contact request keeps the existing first-touch cookie", async () => {
  const first = trackedRequest("/units?utm_source=first&utm_medium=qa&utm_campaign=original");
  const initial = decideFirstTouchCookie(null, first);
  assert.equal(initial.kind, "set");
  if (initial.kind !== "set") return;
  const request = new NextRequest("https://preview.example/contact", {
    headers: { cookie: `${FIRST_TOUCH_COOKIE_NAME}=${initial.value}` },
  });
  const response = await proxy(request);
  assert.equal(response.cookies.get(FIRST_TOUCH_COOKIE_NAME)?.value, undefined);
  assert.equal(parseFirstTouchCookie(request.cookies.get(FIRST_TOUCH_COOKIE_NAME)?.value)?.attribution.landingPage, "/units");
});

test("proxy Set-Cookie survives Next request parsing and supplies enquiry attribution on clean /contact", async () => {
  const landing = new NextRequest("https://preview.example/units?utm_source=flow&utm_medium=qa&utm_campaign=initial-request");
  const landingResponse = await proxy(landing);
  const setCookie = landingResponse.headers.get("set-cookie");
  assert.ok(setCookie);
  assert.match(setCookie, new RegExp(`^${FIRST_TOUCH_COOKIE_NAME}=`));

  // Simulate the browser's Cookie request header using the actual proxy response.
  // NextRequest parses/decodeURIComponent()s one cookie layer as cookies() does.
  const cookiePair = setCookie.split(";", 1)[0];
  const wireCookieValue = cookiePair.slice(cookiePair.indexOf("=") + 1);
  assert.equal(parseFirstTouchCookie(wireCookieValue)?.attribution.landingPage, "/units");
  const contactRequest = new NextRequest("https://preview.example/contact?intent=buy", {
    headers: { cookie: cookiePair },
  });
  const contactResponse = await proxy(contactRequest);
  assert.equal(contactResponse.headers.get("set-cookie"), null);

  const serverCookie = contactRequest.cookies.get(FIRST_TOUCH_COOKIE_NAME)?.value;
  const submission = mergeFirstTouchAttribution({
    utmSource: null,
    utmMedium: null,
    utmCampaign: null,
    utmTerm: null,
    utmContent: null,
    landingPage: null,
    intent: "buy",
    activity: "banks",
    sourcePage: "/contact",
    sourceSection: "units-banks",
  }, serverCookie);

  assert.equal(submission.utmSource, "flow");
  assert.equal(submission.utmMedium, "qa");
  assert.equal(submission.utmCampaign, "initial-request");
  assert.equal(submission.landingPage, "/units");
  assert.equal(submission.intent, "buy");
  assert.equal(submission.activity, "banks");
  assert.equal(submission.sourcePage, "/contact");
});

test("root untracked cookie is replaced by the first tracked /units request and reaches the action builder", async () => {
  const rootResponse = await proxy(new NextRequest("https://preview.example/"));
  const rootSetCookie = rootResponse.headers.get("set-cookie");
  assert.ok(rootSetCookie);
  const rootPair = rootSetCookie.split(";", 1)[0];
  const rootCookie = parseFirstTouchCookie(rootPair.slice(rootPair.indexOf("=") + 1));
  assert.equal(rootCookie?.attribution.landingPage, "/");
  assert.equal(rootCookie?.attribution.utmSource, null);

  const unitsResponse = await proxy(new NextRequest(
    "https://preview.example/units?utm_source=manual-aa2&utm_medium=qa&utm_campaign=raw-cookie-2027-01-02",
    { headers: { cookie: rootPair } },
  ));
  const unitsSetCookie = unitsResponse.headers.get("set-cookie");
  assert.ok(unitsSetCookie);
  const unitsPair = unitsSetCookie.split(";", 1)[0];
  const unitsCookie = parseFirstTouchCookie(unitsPair.slice(unitsPair.indexOf("=") + 1));
  assert.equal(unitsCookie?.attribution.utmSource, "manual-aa2");
  assert.equal(unitsCookie?.attribution.utmMedium, "qa");
  assert.equal(unitsCookie?.attribution.utmCampaign, "raw-cookie-2027-01-02");
  assert.equal(unitsCookie?.attribution.landingPage, "/units");

  const contactRequest = new NextRequest("https://preview.example/contact", {
    headers: { cookie: unitsPair },
  });
  const contactResponse = await proxy(contactRequest);
  assert.equal(contactResponse.headers.get("set-cookie"), null);
  const form = new FormData();
  form.set("utm_source", "");
  form.set("utm_medium", "");
  form.set("utm_campaign", "");
  form.set("landing_page", "/");
  form.set("source_page", "/contact");
  const submission = buildEnquirySubmission({
    name: "Staging regression",
    phoneE164: "+201012345678",
    email: null,
    category: "buy",
    business: "banks",
    areaSqm: 41,
    message: null,
    locale: "ar",
  }, "00000000-0000-4000-8000-000000000004", "policy-test", form,
  contactRequest.cookies.get(FIRST_TOUCH_COOKIE_NAME)?.value,
  contactRequest.headers.get("cookie"));

  assert.equal(submission.attribution.utmSource, "manual-aa2");
  assert.equal(submission.attribution.utmMedium, "qa");
  assert.equal(submission.attribution.utmCampaign, "raw-cookie-2027-01-02");
  assert.equal(submission.attribution.landingPage, "/units");
  assert.equal(submission.attribution.intent, "buy");
  assert.equal(submission.attribution.activity, "banks");
  assert.equal(submission.areaSqm, 41);
});

test("server enquiry attribution uses the cookie UTM values when the client payload is empty", () => {
  const first = trackedRequest("/units?utm_source=server&utm_medium=qa&utm_campaign=authoritative");
  const cookie = serializeFirstTouchCookie(first);
  assert.ok(cookie);
  const merged = mergeFirstTouchAttribution({
    utmSource: null,
    utmMedium: null,
    utmCampaign: null,
    landingPage: null,
    intent: "buy",
    activity: "بنوك وخدمات شركات",
    sourcePage: "/units",
    sourceSection: "units-banks",
  }, cookie);
  assert.deepEqual(merged, {
    utmSource: "server",
    utmMedium: "qa",
    utmCampaign: "authoritative",
    utmContent: null,
    utmTerm: null,
    landingPage: "/units",
    referrer: "https://publisher.example/launch",
    intent: "buy",
    activity: "بنوك وخدمات شركات",
    sourcePage: "/units",
    sourceSection: "units-banks",
  });
});

test("action submission builder gives tracked server cookie precedence over null UTMs and landingPage /", () => {
  const firstTouch = trackedRequest("/units?utm_source=action-cookie&utm_medium=qa&utm_campaign=action-regression");
  const serialized = serializeFirstTouchCookie(firstTouch);
  assert.ok(serialized);
  const form = new FormData();
  form.set("utm_source", "");
  form.set("utm_medium", "");
  form.set("utm_campaign", "");
  form.set("utm_content", "");
  form.set("utm_term", "");
  form.set("landing_page", "/");
  form.set("referrer", "");
  form.set("source_page", "/contact");
  form.set("source_section", "units-banks");

  // Proxy ResponseCookies adds one encoding layer around the serialized value.
  const cookieHeader = `${FIRST_TOUCH_COOKIE_NAME}=${encodeURIComponent(serialized)}`;
  const submission = buildEnquirySubmission({
    name: "Staging regression",
    phoneE164: "+201012345678",
    email: null,
    category: "buy",
    business: "banks",
    areaSqm: 40,
    message: null,
    locale: "ar",
  }, "00000000-0000-4000-8000-000000000001", "policy-test", form, "adapter-value-is-invalid", cookieHeader);

  assert.equal(submission.attribution.utmSource, "action-cookie");
  assert.equal(submission.attribution.utmMedium, "qa");
  assert.equal(submission.attribution.utmCampaign, "action-regression");
  assert.equal(submission.attribution.landingPage, "/units");
  assert.equal(submission.attribution.intent, "buy");
  assert.equal(submission.attribution.activity, "banks");
  assert.equal(submission.areaSqm, 40);
});

test("action submission builder keeps tracked client UTMs when cookie is absent", () => {
  const form = new FormData();
  form.set("utm_source", "client-source");
  form.set("utm_medium", "qa");
  form.set("utm_campaign", "client-campaign");
  form.set("landing_page", "/contact");
  const submission = buildEnquirySubmission({
    name: "Staging regression",
    phoneE164: "+201012345678",
    email: null,
    category: "buy",
    business: "banks",
    areaSqm: 40,
    message: null,
    locale: "ar",
  }, "00000000-0000-4000-8000-000000000002", "policy-test", form, null, null);

  assert.equal(submission.attribution.utmSource, "client-source");
  assert.equal(submission.attribution.utmCampaign, "client-campaign");
  assert.equal(submission.attribution.landingPage, "/contact");
  assert.equal(submission.areaSqm, 40);
});

test("untracked root cookie cannot overwrite tracked client landing attribution", () => {
  const root = firstTouchFromRequest(new URL("https://preview.example/"), null);
  const rootCookie = serializeFirstTouchCookie(root);
  assert.ok(rootCookie);
  const merged = mergeFirstTouchAttribution({
    utmSource: "manual-aa2",
    utmMedium: "qa",
    utmCampaign: "raw-cookie-2027-01-02",
    landingPage: "/units",
    intent: "buy",
    activity: "banks",
    sourcePage: "/contact",
  }, rootCookie);

  assert.equal(merged.utmSource, "manual-aa2");
  assert.equal(merged.utmCampaign, "raw-cookie-2027-01-02");
  assert.equal(merged.landingPage, "/units");
});

test("action submission builder accepts a no-UTM submission without a cookie", () => {
  const form = new FormData();
  form.set("landing_page", "/contact");
  const submission = buildEnquirySubmission({
    name: "Staging regression",
    phoneE164: "+201012345678",
    email: null,
    category: "general",
    business: null,
    areaSqm: null,
    message: null,
    locale: "ar",
  }, "00000000-0000-4000-8000-000000000003", "policy-test", form, null, null);

  assert.equal(submission.attribution.utmSource, null);
  assert.equal(submission.attribution.utmMedium, null);
  assert.equal(submission.attribution.utmCampaign, null);
  assert.equal(submission.attribution.landingPage, "/contact");
});

test("an existing valid first tracked touch is not overwritten by a later campaign", () => {
  const now = Date.now();
  const original = trackedRequest("/units?utm_source=first&utm_medium=qa&utm_campaign=first-touch", now);
  const later = trackedRequest("/contact?utm_source=later&utm_medium=other&utm_campaign=second-touch", now + 1000);
  const originalCookie = serializeFirstTouchCookie(original);
  assert.ok(originalCookie);
  const decision = decideFirstTouchCookie(originalCookie, later, now + 1000);
  assert.deepEqual(decision, { kind: "keep" });
});

test("an untracked or expired cookie is replaced when a tracked UTM arrives", () => {
  const now = Date.now();
  const incoming = trackedRequest("/units?utm_source=new-source&utm_medium=qa&utm_campaign=new-campaign", now);
  const untracked = encodeURIComponent(JSON.stringify({
    version: 1,
    capturedAt: now,
    attribution: { utmSource: null, utmMedium: null, utmCampaign: null, utmContent: null, utmTerm: null, landingPage: "/", referrer: null },
  }));
  const expired = serializeFirstTouchCookie({
    ...trackedRequest("/contact?utm_source=old", now - FIRST_TOUCH_COOKIE_MAX_AGE * 1000 - 1),
    capturedAt: now - FIRST_TOUCH_COOKIE_MAX_AGE * 1000 - 1,
  });
  assert.equal(decideFirstTouchCookie(untracked, incoming, now).kind, "set");
  assert.equal(decideFirstTouchCookie(expired, incoming, now).kind, "set");
});

test("invalid and oversized UTM values are normalized before cookie storage", () => {
  const value = firstTouchFromRequest(new URL(`https://preview.example/units?utm_source=${"s".repeat(180)}&utm_medium=${"m".repeat(180)}&utm_campaign=${"c".repeat(220)}&utm_content=${"d".repeat(220)}&utm_term=${"t".repeat(220)}`), null);
  assert.equal(value.attribution.utmSource?.length, 100);
  assert.equal(value.attribution.utmMedium?.length, 100);
  assert.equal(value.attribution.utmCampaign?.length, 150);
  assert.equal(value.attribution.utmContent?.length, 150);
  assert.equal(value.attribution.utmTerm?.length, 150);
  const serialized = serializeFirstTouchCookie(value);
  assert.ok(serialized);
  assert.ok(serialized.length < 4096);
  assert.equal(parseFirstTouchCookie(`${serialized}${"x".repeat(4096)}`), null);
});

test("no UTM request stores an untracked landing touch without losing client context", () => {
  const incoming = firstTouchFromRequest(new URL("https://preview.example/contact?intent=buy"), null);
  const decision = decideFirstTouchCookie(null, incoming);
  assert.equal(decision.kind, "set");
  if (decision.kind !== "set") return;
  assert.equal(parseFirstTouchCookie(decision.value)?.attribution.landingPage, "/contact");
  const merged = mergeFirstTouchAttribution({ intent: "buy", activity: "Retail", sourcePage: "/", sourceSection: "home" }, decision.value);
  assert.equal(merged.utmSource, null);
  assert.equal(merged.intent, "buy");
  assert.equal(merged.activity, "Retail");
});

test("Proxy leaves admin, API, Next static, and public asset routes outside attribution capture", async () => {
  const adminLogin = await proxy(new NextRequest("https://preview.example/admin/login"));
  const adminPage = await proxy(new NextRequest("https://preview.example/admin/leads"));
  const api = await proxy(new NextRequest("https://preview.example/api/cron/lead-notifications"));
  const nextStatic = await proxy(new NextRequest("https://preview.example/_next/static/chunk.js"));
  const asset = await proxy(new NextRequest("https://preview.example/brand/logo.png"));
  assert.equal(adminLogin.headers.get("set-cookie"), null);
  assert.equal(adminPage.headers.get("set-cookie"), null);
  assert.equal(api.headers.get("set-cookie"), null);
  assert.equal(nextStatic.headers.get("set-cookie"), null);
  assert.equal(asset.headers.get("set-cookie"), null);
  assert.deepEqual(config.matcher, ["/", "/units", "/units/:path*", "/corporate-partners", "/contact", "/privacy", "/terms", "/admin/:path*"]);
});
