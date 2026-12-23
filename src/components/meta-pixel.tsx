"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";

export const META_PIXEL_ID = "29173616575649787";
const consentKey = "trinity-meta-consent-v1";
type MetaStandardEvent = "PageView" | "Contact" | "Lead";
type Pixel = ((...args: unknown[]) => void) & { queue?: unknown[][]; callMethod?: (...args: unknown[]) => void; push?: Pixel; loaded?: boolean; version?: string };
declare global { interface Window { fbq?: Pixel; _fbq?: Pixel; } }
function consent() { try { return localStorage.getItem(consentKey) ?? "unset"; } catch { return "unset"; } }
function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener("meta-consent", callback);
  return () => { window.removeEventListener("storage", callback); window.removeEventListener("meta-consent", callback); };
}
export function trackMetaEvent(event: MetaStandardEvent) {
  if (typeof window !== "undefined" && !window.location.pathname.startsWith("/admin") && consent() === "granted") {
    window.fbq?.("track", event);
  }
}
export function MetaPixel() {
  const pathname = usePathname();
  const choice = useSyncExternalStore(subscribe, consent, () => "unset");
  const lastPath = useRef<string | null>(null);
  useEffect(() => {
    if (pathname.startsWith("/admin")) return;
    if (choice !== "granted") {
      if (window.fbq) { window.fbq("consent", "revoke"); window.location.reload(); }
      return;
    }
    if (!window.fbq) {
      const pixel: Pixel = (...args) => { if (pixel.callMethod) pixel.callMethod(...args); else pixel.queue!.push(args); };
      pixel.queue = []; pixel.push = pixel; pixel.loaded = true; pixel.version = "2.0";
      window.fbq = window._fbq = pixel;
      pixel("consent", "grant");
      pixel("set", "autoConfig", false, META_PIXEL_ID);
      pixel("init", META_PIXEL_ID);
      const script = document.createElement("script");
      script.async = true; script.src = "https://connect.facebook.net/en_US/fbevents.js";
      document.head.appendChild(script);
    }
    if (lastPath.current !== pathname) { trackMetaEvent("PageView"); lastPath.current = pathname; }
  }, [pathname, choice]);
  useEffect(() => {
    if (choice !== "granted" || pathname.startsWith("/admin")) return;
    const click = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!link) return;
      const url = new URL(link.getAttribute("href")!, window.location.href);
      if (url.protocol === "tel:" || (url.protocol === "https:" && url.hostname === "wa.me")) trackMetaEvent("Contact");
    };
    document.addEventListener("click", click);
    return () => document.removeEventListener("click", click);
  }, [pathname, choice]);
  function choose(value: string) {
    try { localStorage.setItem(consentKey, value); } catch { return; }
    if (value !== "granted" && window.fbq) { window.fbq("consent", "revoke"); window.location.reload(); return; }
    window.dispatchEvent(new Event("meta-consent"));
  }
  if (pathname.startsWith("/admin")) return null;
  return <aside aria-label="Tracking preferences / تفضيلات التتبع" style={{ padding: "1rem", background: "#111", color: "#fff" }}>
    {choice === "unset" ? <>
      <p>نستخدم Meta Pixel بعد موافقتك لقياس الزيارات والتواصل والاستفسارات. / With your permission, Meta Pixel measures visits, contact clicks and enquiries. <a href="/privacy">الخصوصية / Privacy</a></p>
      <button type="button" onClick={() => choose("granted")}>السماح / Allow tracking</button>{" "}
      <button type="button" onClick={() => choose("denied")}>رفض / Decline tracking</button>
    </> : <button type="button" onClick={() => choose("unset")}>تفضيلات التتبع / Tracking preferences</button>}
  </aside>;
}
