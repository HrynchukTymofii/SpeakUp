"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** `/start…` and `/f/<slug>…`: the ad funnel, quiz through paywall. */
const FUNNEL_PATH = /^\/(start|f)(\/|$)/;

/**
 * Hides site chrome (the navbar) on the funnel. Visitors arrive there from an ad, and every link
 * away from the quiz or the paywall costs conversions, so the funnel is a full-screen page.
 */
export function HideOnFunnel({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return FUNNEL_PATH.test(pathname) ? null : <>{children}</>;
}
