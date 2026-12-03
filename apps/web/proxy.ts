import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { publicEnv, serverEnv } from "./lib/env";
import { consentRegion, REGION_COOKIE } from "./lib/consent";
import { routeAdmin, routeForHost } from "./lib/hosts";

/**
 * Next.js 16 "proxy" (formerly middleware.ts): runs before matching requests.
 * clerkMiddleware() only attaches the session to the request so `auth()` works in pages.
 * It does NOT protect routes — per Clerk's current guidance, protection lives next to the
 * resource (e.g. `await auth()` + redirect in app/(product)/app/layout.tsx), because path matching
 * in middleware can drift from how Next actually routes requests.
 *
 * It also routes between the two hosts (marketing site vs product app): a page asked for on the
 * wrong host is redirected to the right one. The rules and why live in lib/hosts.ts.
 */
const withClerk = clerkMiddleware((_auth, request) => {
  const decision = routeForHost(
    {
      host: request.headers.get("host"),
      pathname: request.nextUrl.pathname,
      search: request.nextUrl.search,
    },
    { siteUrl: publicEnv.NEXT_PUBLIC_SITE_URL, appUrl: publicEnv.NEXT_PUBLIC_APP_URL },
  );
  if (decision.kind === "redirect") return NextResponse.redirect(decision.url, decision.status);
  const response = NextResponse.next();
  if (decision.noindex) response.headers.set("X-Robots-Tag", "noindex");
  // Whether this visitor must be asked before analytics run (lib/consent.ts), from Vercel's
  // country header; written once, read by the cookie banner and the analytics provider.
  if (!request.cookies.has(REGION_COOKIE)) {
    response.cookies.set(REGION_COOKIE, consentRegion(request.headers.get("x-vercel-ip-country")), {
      path: "/",
      sameSite: "lax",
      maxAge: 30 * 24 * 3600,
    });
  }
  return response;
});

/**
 * /admin moved to the admin app (lib/hosts.ts `routeAdmin`). Handled before Clerk, so a
 * signed-out visitor is sent on too, without a Clerk handshake hop first.
 */
export default function proxy(request: NextRequest, event: NextFetchEvent) {
  const admin = routeAdmin(
    request.nextUrl.pathname,
    request.nextUrl.search,
    serverEnv.ADMIN_APP_URL,
  );
  if (admin?.kind === "redirect") return NextResponse.redirect(admin.url, admin.status);
  if (admin?.kind === "notFound") {
    return new NextResponse("Not Found", { status: 404, headers: { "X-Robots-Tag": "noindex" } });
  }
  return withClerk(request, event);
}

export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
    // Always run for Clerk-specific frontend API routes
    "/__clerk/(.*)",
  ],
};
