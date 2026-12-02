import { BillingPlansQuerySchema } from "@speakup/shared";
import { NextResponse, type NextRequest } from "next/server";
import { serverEnv } from "@/lib/env";
import { jsonError } from "@/lib/http";
import { sessionCookieName } from "@/lib/session-cookie";

/**
 * GET /api/billing-plans?ids=a,b: what the given plans cost now, from the API's public
 * GET /v1/billing/plans (Stripe's pricing, worked out by the API). The plans page shows it next
 * to each plan. It goes through this server because the API's CORS doesn't list the admin app;
 * no token is sent (the endpoint is public), but only signed-in admins may ask.
 */
export async function GET(request: NextRequest) {
  if (!request.cookies.get(sessionCookieName())?.value) {
    return jsonError(401, "UNAUTHORIZED", "Sign in to continue");
  }
  const all = request.nextUrl.searchParams.getAll("ids");
  const query = BillingPlansQuerySchema.safeParse({ ids: all[0] });
  if (all.length !== 1 || !query.success || !query.data.ids) {
    return jsonError(400, "VALIDATION_ERROR", "ids: 1 to 4 plan ids, comma-separated");
  }

  let upstream: Response;
  try {
    upstream = await fetch(
      `${serverEnv().API_URL}/v1/billing/plans?ids=${encodeURIComponent(query.data.ids.join(","))}`,
      { headers: { Accept: "application/json" }, cache: "no-store", redirect: "manual" },
    );
  } catch {
    return jsonError(502, "UPSTREAM_UNAVAILABLE", "The API can't be reached right now");
  }
  return new NextResponse(await upstream.arrayBuffer(), {
    status: upstream.status,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": upstream.headers.get("content-type") ?? "application/json",
    },
  });
}
