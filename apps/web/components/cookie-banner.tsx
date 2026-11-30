"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { readConsent, readRegion, writeConsent, type Consent } from "@/lib/consent";

/** Cookies don't announce changes; the banner reads them once and then follows its own state. */
const noSubscription = () => () => {};
const needsAsking = () => readRegion() !== "none" && readConsent() === undefined;

/**
 * Asks for analytics consent where the law needs it (lib/consent.ts). A slim bar at the top, so
 * it never covers the funnel's buttons at the bottom of the screen. Nothing is tracked until
 * the visitor accepts; declining is as easy as accepting.
 */
export function CookieBanner() {
  const asking = useSyncExternalStore(noSubscription, needsAsking, () => false);
  const [decided, setDecided] = useState(false);
  if (!asking || decided) return null;
  const choose = (consent: Consent) => {
    writeConsent(consent);
    setDecided(true);
  };
  return (
    <section
      aria-label="Cookies"
      className="fixed inset-x-0 top-0 z-40 border-b border-line bg-card px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 shadow-soft"
    >
      <div className="mx-auto flex max-w-md flex-col gap-2 text-sm text-ink">
        <p>
          We use cookies to see how people use the quiz and improve it.{" "}
          <Link href="/privacy" className="font-bold underline underline-offset-2">
            Privacy
          </Link>
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            className="btn btn-secondary btn-sm flex-1"
            onClick={() => choose("denied")}
          >
            Decline
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm flex-1"
            onClick={() => choose("granted")}
          >
            Accept
          </button>
        </div>
      </div>
    </section>
  );
}
