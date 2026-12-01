"use client";

import type { Attribution } from "./store";

/**
 * Ad attribution, captured on the first page view.
 * _fbp / _fbc follow Meta's format (fb.1.<ms>.<value>) so the Conversions API matches events to the ad click even
 * when the Pixel is blocked or hasn't loaded yet (common in Instagram/Facebook in-app browsers on first paint).
 * The values are kept in the funnel state; the cookies themselves are only written once measurement is allowed
 * (see lib/consent.ts).
 */

const DAYS90 = 90 * 24 * 3600;

function readCookie(name: string): string | null {
  const m = document.cookie.match(new RegExp("(?:^|; )" + name + "=([^;]*)"));
  return m ? decodeURIComponent(m[1]!) : null;
}

function writeCookie(name: string, value: string) {
  try {
    document.cookie = `${name}=${encodeURIComponent(value)}; Max-Age=${DAYS90}; Path=/; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
  } catch {
    /* ignore */
  }
}

export function captureAttribution(prev: Attribution): Attribution {
  const q = new URLSearchParams(location.search);
  const utm: Record<string, string> = { ...prev.utm };
  [
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_content",
    "utm_term",
    "ad_id",
    "adset_id",
    "campaign_id",
  ].forEach((k) => {
    const v = q.get(k);
    if (v) utm[k] = v;
  });

  const clickId = q.get("fbclid");
  const fbclid = clickId || prev.fbclid;
  let fbc = readCookie("_fbc") || prev.fbc;
  if (clickId && (!fbc || !fbc.endsWith("." + clickId))) fbc = `fb.1.${Date.now()}.${clickId}`;
  const fbp =
    readCookie("_fbp") || prev.fbp || `fb.1.${Date.now()}.${Math.floor(1e9 + Math.random() * 9e9)}`;

  return {
    fbclid,
    fbc,
    fbp,
    utm,
    landingUrl: prev.landingUrl ?? location.href,
    referrer: prev.referrer ?? (document.referrer || null),
  };
}

/** First-party _fbp / _fbc cookies, written only with consent (the Pixel reuses them when it loads). */
export function writeAttributionCookies(a: Attribution) {
  if (a.fbp) writeCookie("_fbp", a.fbp);
  if (a.fbc) writeCookie("_fbc", a.fbc);
}

/** Ad-context hook: ?ctx=interview (production) or #ctx-interview (prototype links). */
export function readCtx(): "work" | "interview" | "presentation" | "english" | null {
  const v =
    new URLSearchParams(location.search).get("ctx") ||
    location.hash.match(/^#ctx-(\w+)$/)?.[1] ||
    null;
  return v === "work" || v === "interview" || v === "presentation" || v === "english" ? v : null;
}
