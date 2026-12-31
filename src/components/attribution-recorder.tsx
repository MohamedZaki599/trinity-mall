"use client";

import { useEffect } from "react";
import { getOrCaptureLandingAttribution } from "@/lib/leads/attribution";

export function AttributionRecorder() {
  useEffect(() => {
    getOrCaptureLandingAttribution();
  }, []);
  return null;
}
