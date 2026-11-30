/**
 * Cookie consent (Unmuted v1, #92). Where the law asks for it (the EU, the EEA, the UK and
 * Switzerland), analytics (Amplitude, later the Meta Pixel) start only after the visitor
 * accepts; elsewhere they run as before. The proxy writes the region from Vercel's country
 * header; the visitor's choice lives in a cookie for a year.
 */

/** "ask" (consent needed) or "none", written by the proxy (proxy.ts). */
export const REGION_COOKIE = "consent_region";
/** The visitor's choice: "granted" or "denied". */
export const CONSENT_COOKIE = "cookie_consent";
/** Fired on `window` when the visitor decides, so analytics can start without a reload. */
export const CONSENT_EVENT = "speakup:consent";

export type ConsentRegion = "ask" | "none";
export type Consent = "granted" | "denied";

/** EU member states, the rest of the EEA, the UK and Switzerland (ISO 3166-1 alpha-2). */
const ASK_IN = new Set([
  ...["AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE"],
  ...["IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE"],
  ...["IS", "LI", "NO", "GB", "CH"],
]);

/** Whether to ask a visitor from `country`: always when it isn't known (to be safe). */
export function consentRegion(country: string | null): ConsentRegion {
  return country === null || ASK_IN.has(country.toUpperCase()) ? "ask" : "none";
}

/** Analytics may run: nobody needs asking here, or the visitor said yes. */
export function analyticsAllowed(
  region: ConsentRegion | undefined,
  consent: Consent | undefined,
): boolean {
  return region === "none" || consent === "granted";
}

function readCookie(name: string): string | undefined {
  if (typeof document === "undefined") return undefined;
  const found = document.cookie.split("; ").find((part) => part.startsWith(`${name}=`));
  return found?.slice(name.length + 1);
}

export function readRegion(): ConsentRegion | undefined {
  const value = readCookie(REGION_COOKIE);
  return value === "ask" || value === "none" ? value : undefined;
}

export function readConsent(): Consent | undefined {
  const value = readCookie(CONSENT_COOKIE);
  return value === "granted" || value === "denied" ? value : undefined;
}

/** Saves the choice for a year and tells the page (analytics start on "granted"). */
export function writeConsent(consent: Consent): void {
  document.cookie = `${CONSENT_COOKIE}=${consent}; Max-Age=${365 * 24 * 3600}; Path=/; SameSite=Lax`;
  window.dispatchEvent(new Event(CONSENT_EVENT));
}
