"use client";

import { usePathname } from "next/navigation";
import { useReportWebVitals } from "next/web-vitals";
import { useEffect } from "react";
import { captureAttribution } from "@/lib/attribution";
import { isInAppBrowser } from "@/lib/device";
import { getState, update } from "@/lib/store";
import { services } from "@/services";

let booted = false;

/**
 * Runs on every page, once per page load: ad attribution, tracking (consent-aware) and real-user web vitals.
 * Errors are caught earlier, in src/instrumentation-client.ts.
 */
export function Boot() {
  const path = usePathname();

  useEffect(() => {
    if (booted) return;
    booted = true;
    update((s) => ({ ...s, attribution: captureAttribution(s.attribution) }));
    services.tracking.init();
  }, []);

  useReportWebVitals((metric) => {
    const s = getState();
    services.monitoring.vital(
      { name: metric.name, value: metric.value, rating: metric.rating, id: metric.id },
      { path, screen: null, in_app: isInAppBrowser(), variants: s.variants },
    );
  });

  // The consent banner is placed by the funnel's own screens (opener and paywall), not here.
  return null;
}
