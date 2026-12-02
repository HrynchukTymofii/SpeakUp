import type { NextResponse } from "next/server";

/**
 * The admin session cookie holds the API's admin token (POST /v1/admin/session). Only this app's
 * server reads it: it is httpOnly (no script can read it), SameSite=Lax (other sites' pages never
 * send it with their requests, only a top-level link into this app does, so a link from an email
 * or chat opens the app signed in; CSRF is stopped by the Origin and Sec-Fetch-Site checks on
 * every state-changing route, lib/http.ts) and, in production, `__Host-` prefixed and Secure, which the browser only
 * accepts over HTTPS, with Path=/ and no Domain (never shared with another subdomain). It lives
 * exactly as long as the token: 24 h, no refresh.
 */
const isProduction = () => process.env.NODE_ENV === "production";

/** `__Host-speakup_admin` in production; a plain name on http://localhost, where `__Host-` can't be set. */
export function sessionCookieName(): string {
  return isProduction() ? "__Host-speakup_admin" : "speakup_admin";
}

/** Seconds from `now` until `expiresAt` (0 once passed). */
export function secondsUntil(expiresAt: string, now = Date.now()): number {
  return Math.max(0, Math.floor((Date.parse(expiresAt) - now) / 1000));
}

export function setSessionCookie(response: NextResponse, token: string, expiresAt: string) {
  response.cookies.set(sessionCookieName(), token, {
    httpOnly: true,
    secure: isProduction(),
    sameSite: "lax",
    path: "/",
    maxAge: secondsUntil(expiresAt),
  });
}

export function clearSessionCookie(response: NextResponse) {
  response.cookies.set(sessionCookieName(), "", {
    httpOnly: true,
    secure: isProduction(),
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}
