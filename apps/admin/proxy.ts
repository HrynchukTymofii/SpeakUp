import { NextResponse, type NextRequest } from "next/server";
import { loginPath } from "./lib/local-path";
import { sessionCookieName } from "./lib/session-cookie";

/** Where "/" goes: the funnels list (the plans page is linked from it). */
const HOME = "/funnels";

/**
 * Next.js 16 "proxy" (formerly middleware.ts): runs before every page. A visitor without the
 * session cookie is sent to sign in, then back. This only checks the cookie is there (the token
 * is opaque to this app); the API checks it on every call, and a 401 there clears the cookie and
 * sends the admin back here. /login and the /api routes are left out: they answer for themselves.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const target = pathname === "/" ? HOME : pathname + search;
  if (!request.cookies.has(sessionCookieName())) {
    return NextResponse.redirect(new URL(loginPath(target), request.url));
  }
  if (pathname === "/") return NextResponse.redirect(new URL(HOME, request.url));
  return NextResponse.next();
}

export const config = {
  matcher: [
    // Every page except /login, the API routes, Next's internals and static files.
    "/((?!login$|login/|api/|_next/|favicon\\.ico$|[^?]*\\.(?:css|js|png|jpe?g|webp|gif|svg|ico|woff2?|txt)$).*)",
  ],
};
