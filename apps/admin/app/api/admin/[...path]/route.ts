import { NextResponse, type NextRequest } from "next/server";
import { adminApiPath } from "@/lib/admin-path";
import { serverEnv } from "@/lib/env";
import { BodyTooLargeError, isSameOrigin, jsonError, readBody } from "@/lib/http";
import { clearSessionCookie, sessionCookieName } from "@/lib/session-cookie";

/** The largest body passed on (a funnel draft is the biggest thing the editor saves). */
const MAX_BODY_BYTES = 100 * 1024;

type Context = { params: Promise<{ path?: string[] }> };

/**
 * The browser's only way to the admin API: `/api/admin/<path>` → `${API_URL}/v1/admin/<path>`,
 * with `Authorization: Admin <token>` from the httpOnly session cookie. Nothing else from the
 * browser is passed on (no cookies, no Authorization, no other headers), only the body's
 * Content-Type. Changes need a same-origin Origin (CSRF). Answers are never cached, and a 401
 * from the API clears the cookie, so the next page load asks to sign in again.
 */
async function forward(request: NextRequest, context: Context): Promise<NextResponse> {
  const { path = [] } = await context.params;
  const apiPath = adminApiPath(path, request.nextUrl.pathname);
  if (!apiPath) return jsonError(404, "NOT_FOUND", "Not found");

  const method = request.method;
  if (method !== "GET" && !isSameOrigin(request)) {
    return jsonError(403, "FORBIDDEN", "Cross-site request refused");
  }

  const token = request.cookies.get(sessionCookieName())?.value;
  if (!token) return jsonError(401, "UNAUTHORIZED", "Sign in to continue");

  let body: string | undefined;
  if (method !== "GET") {
    try {
      body = (await readBody(request, MAX_BODY_BYTES)) || undefined;
    } catch (error) {
      if (error instanceof BodyTooLargeError) {
        return jsonError(413, "PAYLOAD_TOO_LARGE", "Request body too large");
      }
      throw error;
    }
  }

  const headers = new Headers({ Accept: "application/json", Authorization: `Admin ${token}` });
  const contentType = request.headers.get("content-type");
  if (body !== undefined && contentType) headers.set("Content-Type", contentType);

  let upstream: Response;
  try {
    upstream = await fetch(`${serverEnv().API_URL}${apiPath}${request.nextUrl.search}`, {
      method,
      headers,
      body,
      cache: "no-store",
      redirect: "manual",
    });
  } catch {
    return jsonError(502, "UPSTREAM_UNAVAILABLE", "The API can't be reached right now");
  }

  const noBody = upstream.status === 204 || upstream.status === 304;
  const response = new NextResponse(noBody ? null : await upstream.arrayBuffer(), {
    status: upstream.status,
    headers: { "Cache-Control": "no-store" },
  });
  const upstreamType = upstream.headers.get("content-type");
  if (upstreamType && !noBody) response.headers.set("Content-Type", upstreamType);
  if (upstream.status === 401) clearSessionCookie(response);
  return response;
}

export const GET = forward;
export const POST = forward;
export const PUT = forward;
export const PATCH = forward;
export const DELETE = forward;
