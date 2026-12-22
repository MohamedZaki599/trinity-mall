"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import Script from "next/script";

export const META_PIXEL_ID = "29173616575649787";

type MetaStandardEvent = "PageView" | "Contact" | "Lead";

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
  }
}

export function trackMetaEvent(event: MetaStandardEvent) {
  if (
    typeof window !== "undefined" &&
    !window.location.pathname.startsWith("/admin") &&
    typeof window.fbq === "function"
  ) {
    window.fbq("track", event);
  }
}

export function MetaPixel() {
  const pathname = usePathname();
  const isAdminRoute = pathname.startsWith("/admin");
  const isFirstRoute = useRef(true);

  useEffect(() => {
    if (isAdminRoute) return;
    if (isFirstRoute.current) {
      isFirstRoute.current = false;
      return;
    }
    trackMetaEvent("PageView");
  }, [isAdminRoute, pathname]);

  useEffect(() => {
    if (isAdminRoute) return;
    const handleClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest("a[href]");
      if (!link) return;
      const href = link.getAttribute("href") ?? "";
      if (href.startsWith("tel:") || href.includes("wa.me/")) {
        trackMetaEvent("Contact");
      }
    };
    document.addEventListener("click", handleClick);
    return () => document.removeEventListener("click", handleClick);
  }, [isAdminRoute]);

  if (isAdminRoute) return null;

  return (
    <>
      <Script id="meta-pixel" strategy="afterInteractive">
        {`!function(f,b,e,v,n,t,s)
{if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};
if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
n.queue=[];t=b.createElement(e);t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];
s.parentNode.insertBefore(t,s)}(window, document,'script',
'https://connect.facebook.net/en_US/fbevents.js');
fbq('init', '${META_PIXEL_ID}');
fbq('track', 'PageView');`}
      </Script>
      <noscript>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          height="1"
          width="1"
          style={{ display: "none" }}
          src={`https://www.facebook.com/tr?id=${META_PIXEL_ID}&ev=PageView&noscript=1`}
          alt=""
        />
      </noscript>
    </>
  );
}
