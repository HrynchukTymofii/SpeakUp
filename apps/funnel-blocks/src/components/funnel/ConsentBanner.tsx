"use client";

import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { cx } from "@/components/ui/ui";
import { COOKIES } from "@/content/consent";
import { consentRequired, setConsent } from "@/lib/consent";
import { useFunnel, useHydrated, type Consent } from "@/lib/store";
import { services } from "@/services";
import s from "./ConsentBanner.module.css";

/* "Cookie settings" (paywall footer) reopens the banner even after a decision. */
let reopened = false;
const subs = new Set<() => void>();
export function openCookieSettings() {
  reopened = true;
  subs.forEach((f) => f());
}
function useReopened() {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => reopened,
    () => false,
  );
}

type Placement = "inline" | "floating";
/** Where the visitor is in a funnel: its opener, its paywall, or neither. */
export type BannerSpot = "entry" | "paywall" | null;

/**
 * The inline card belongs on the opener, the floating one on the paywall. Either shows while the visitor hasn't
 * decided, or again after "Cookie settings" reopened it.
 */
export function bannerVisible(o: {
  placement: Placement;
  at: BannerSpot;
  consent: Consent;
  reopened: boolean;
}): boolean {
  const here = o.at === (o.placement === "inline" ? "entry" : "paywall");
  return here && (o.consent === null || o.reopened);
}

/**
 * Non-blocking cookie banner for measurement consent (lib/consent.ts decides who is asked). Never covers answers:
 *  - "inline": on the funnel's opener, in the page flow (the opener screen renders it);
 *  - "floating": on the paywall, fixed at the bottom with a spacer so the footer stays reachable (the paywall
 *    renders it).
 * All of a funnel's screens share one route, so the screen that renders the banner says where it is (`at`).
 * Events from before the decision are held in memory and sent only if the visitor accepts.
 */
export function ConsentBanner({ placement, at }: { placement: Placement; at: BannerSpot }) {
  const st = useFunnel();
  const hydrated = useHydrated();
  const again = useReopened();
  if (!hydrated || !consentRequired()) return null;
  if (!bannerVisible({ placement, at, consent: st.consent, reopened: again })) return null;

  const decide = (v: "granted" | "denied") => {
    reopened = false;
    setConsent(v);
    services.tracking.event("cookie_consent", { value: v });
  };

  const card = (
    <aside
      className={cx(s.banner, placement === "floating" ? s.floating : s.inline)}
      data-consent={placement}
      role="region"
      aria-label={COOKIES.title}
    >
      <p className={s.text}>
        {COOKIES.body} <a href="/legal/privacy">{COOKIES.privacy}</a>
      </p>
      <div className={s.actions}>
        <button type="button" className={s.decline} onClick={() => decide("denied")}>
          {COOKIES.decline}
        </button>
        <button type="button" className={s.accept} onClick={() => decide("granted")}>
          {COOKIES.accept}
        </button>
      </div>
    </aside>
  );
  if (placement === "inline") return card;
  // On <body>: a screen's slide-in transform would pin a fixed card to the column, not the window.
  return (
    <>
      <div className={s.spacer} aria-hidden="true" />
      {createPortal(card, document.body)}
    </>
  );
}
