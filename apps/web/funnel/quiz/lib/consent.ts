"use client";

import { CONSENT_MODE } from "@/funnel/quiz/config/funnel";
import { getState, update, type Consent } from "./store";

/**
 * Cookie consent for measurement (Meta Pixel, Conversions API, product analytics).
 * No server means no IP geolocation, so "eu" mode uses the device time zone: every Europe/* zone plus the Atlantic
 * islands of EEA countries. It over-asks a little (e.g. Turkey, Ukraine), which is the safe side.
 * When a backend exists, the country header from the edge (Vercel: x-vercel-ip-country) is more exact.
 */

const EXTRA_ZONES = [
  "Atlantic/Canary",
  "Atlantic/Madeira",
  "Atlantic/Azores",
  "Atlantic/Reykjavik",
  "Atlantic/Faroe",
  "Arctic/Longyearbyen",
];

function timeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "";
  } catch {
    return "";
  }
}

export function consentRequired(): boolean {
  if (CONSENT_MODE === "off") return false;
  if (CONSENT_MODE === "all") return true;
  const tz = timeZone();
  return tz.startsWith("Europe/") || EXTRA_ZONES.includes(tz);
}

/** "yes" = measure now, "wait" = hold events until the visitor answers, "no" = drop. */
export function measurement(consent: Consent = getState().consent): "yes" | "wait" | "no" {
  if (!consentRequired()) return "yes";
  return consent === "granted" ? "yes" : consent === "denied" ? "no" : "wait";
}

let onChange: (() => void) | null = null;

/** Tracking registers here so a decision immediately flushes or drops waiting events. */
export function onConsentChange(fn: () => void) {
  onChange = fn;
}

export function setConsent(value: "granted" | "denied") {
  update((s) => ({ ...s, consent: value }));
  onChange?.();
}
