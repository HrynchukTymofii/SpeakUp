"use client";

import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { cx } from "@/components/ui/ui";
import { COOKIES } from "@/content/paywall";
import { consentRequired, setConsent } from "@/lib/consent";
import { useFunnel, useHydrated } from "@/lib/store";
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

/**
 * Non-blocking cookie banner for measurement consent (lib/consent.ts decides who is asked). Never covers answers:
 *  - "inline": on the opener, in the page flow under the portrait tiles (the opener renders it);
 *  - "floating": on the paywall (Boot renders it), fixed at the bottom with a spacer so the footer stays reachable.
 * Events from before the decision are held in memory and sent only if the visitor accepts.
 */
export function ConsentBanner({ placement }: { placement: "inline" | "floating" }) {
  const st = useFunnel();
  const path = usePathname();
  const hydrated = useHydrated();
  const again = useReopened();
  if (!hydrated || !consentRequired()) return null;
  const here = placement === "inline" ? path === "/" && st.cur === "Q1" : path !== "/";
  const undecided = st.consent === null && (placement === "inline" || path === "/plan");
  if (!here || (!undecided && !again)) return null;

  const decide = (v: "granted" | "denied") => {
    reopened = false;
    setConsent(v);
    services.tracking.event("cookie_consent", { value: v });
  };

  const card = (
    <aside
      className={cx(s.banner, placement === "floating" ? s.floating : s.inline)}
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
  return (
    <>
      <div className={s.spacer} aria-hidden="true" />
      {card}
    </>
  );
}
