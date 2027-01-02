"use client";

import { Suspense, useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { getOrCaptureLandingAttribution } from "@/lib/leads/attribution";

export function AttributionRecorder() {
  return (
    <Suspense fallback={null}>
      <AttributionRouteRecorder />
    </Suspense>
  );
}

function AttributionRouteRecorder() {
  const pathname = usePathname();
  const search = useSearchParams().toString();

  useEffect(() => {
    getOrCaptureLandingAttribution();
  }, [pathname, search]);

  return null;
}
