import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth/types";
import { createHash } from "node:crypto";
import {
  decideFirstTouchCookie,
  FIRST_TOUCH_COOKIE_MAX_AGE,
  FIRST_TOUCH_COOKIE_NAME,
  firstTouchFromRequest,
  isPublicAttributionPath,
} from "@/lib/leads/attribution-cookie";

const legacySampleUnitSlugs = new Set([
  "sample-retail-frontage",
  "sample-food-beverage-space",
  "sample-administrative-suite",
  "sample-corporate-office",
]);

const notFoundHtml = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>404 | Trinity Mall</title>
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#07090d;color:#f6f0e5;font-family:Tahoma,Arial,sans-serif;padding:24px}
main{max-width:620px}
p.k{color:#f2d995;font-size:12px;letter-spacing:.12em;font-weight:700}
h1{font-size:clamp(34px,6vw,56px);line-height:1.1;margin:12px 0 16px}
p{color:#a7adb8;line-height:1.8}
a{display:inline-block;margin-top:20px;background:#cba960;color:#17120a;padding:12px 20px;border-radius:4px;font-weight:700;text-decoration:none}
small{display:block;color:#7c8492;margin-top:28px}
</style>
</head>
<body>
<main>
<p class="k">404</p>
<h1>هذه الصفحة غير متاحة.<br>This page is unavailable.</h1>
<p>قد يكون الرابط قديمًا أو مكتوبًا بشكل غير صحيح. The link may be outdated or mistyped.</p>
<a href="/units">استكشف المساحات / Explore spaces</a>
<small>Trinity Mall — New Assiut City</small>
</main>
</body>
</html>`;

function detailUnavailable(status: 404 | 503) {
  return new NextResponse(`<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex"><title>Trinity Mall CRM</title>
    <main><h1>الاستفسار غير متاح <span lang="en">Enquiry unavailable</span></h1>
    <a href="/admin/leads">العودة إلى الاستفسارات <span lang="en">Back to enquiries</span></a></main></html>`, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

function withFirstTouchCookie(request: NextRequest, response: NextResponse, includeLegacyUnit = false) {
  const pathname = request.nextUrl.pathname;
  const legacyUnit = includeLegacyUnit && pathname.startsWith("/units/");
  if ((!isPublicAttributionPath(pathname) && !legacyUnit) || !["GET", "HEAD"].includes(request.method)) {
    return response;
  }

  const incoming = firstTouchFromRequest(request.nextUrl, request.headers.get("referer"));
  const existing = request.cookies.get(FIRST_TOUCH_COOKIE_NAME)?.value;
  const decision = decideFirstTouchCookie(existing, incoming);
  if (decision.kind === "set") {
    response.cookies.set({
      name: FIRST_TOUCH_COOKIE_NAME,
      value: decision.value,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: FIRST_TOUCH_COOKIE_MAX_AGE,
    });
  }
  return response;
}

// Pages and actions still independently check the session and object scope.
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/api/") || pathname.startsWith("/_next/") ||
      pathname.startsWith("/assets/") || pathname.startsWith("/scripts/") || /\.[^/]+$/.test(pathname)) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/units/")) {
    const slug = pathname.slice("/units/".length);
    if (legacySampleUnitSlugs.has(slug)) {
      return withFirstTouchCookie(request, NextResponse.redirect(new URL("/units", request.url)), true);
    }
    if (!legacySampleUnitSlugs.has(slug)) {
      return new NextResponse(notFoundHtml, {
        status: 404,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  }

  if (isPublicAttributionPath(pathname)) return withFirstTouchCookie(request, NextResponse.next());

  if (pathname.startsWith("/admin/login")) return NextResponse.next();

  if (request.method !== "GET" && request.method !== "HEAD") return NextResponse.next();
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (token) {
    const detail = /^\/admin\/leads\/([^/]+)\/?$/.exec(pathname)?.[1];
    if (detail && detail !== "new") {
      // Emit an actual denial before Cache Components can stream any page shell.
      const { z } = await import("zod");
      if (!z.uuid().safeParse(detail).success || !/^[\w-]{43}$/.test(token)) return detailUnavailable(404);
      try {
        const { canReadLeadDetail } = await import("@/db/crm-auth");
        const hash = createHash("sha256").update(token).digest("hex");
        if (!await canReadLeadDetail(hash, detail)) return detailUnavailable(404);
      } catch {
        return detailUnavailable(503);
      }
    }
    return NextResponse.next();
  }

  const loginUrl = new URL("/admin/login", request.url);
  loginUrl.searchParams.set("next", ["/admin/staff", "/admin/dashboard", "/admin/reports", "/admin/targets"].includes(pathname) ? pathname : "/admin/leads");
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/", "/units", "/units/:path*", "/corporate-partners", "/contact", "/privacy", "/terms", "/admin/:path*"],
};
