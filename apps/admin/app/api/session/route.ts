import { AdminLoginBodySchema, AdminLoginResponseSchema, ApiErrorSchema } from "@speakup/shared";
import { NextResponse, type NextRequest } from "next/server";
import { serverEnv } from "@/lib/env";
import { BodyTooLargeError, clientIp, isSameOrigin, jsonError, readBody } from "@/lib/http";
import { clearSessionCookie, setSessionCookie } from "@/lib/session-cookie";

/** A login body is two short fields; anything bigger is refused before it is parsed. */
const MAX_BODY_BYTES = 4 * 1024;

/**
 * POST /api/session: sign in. The email and password go to the API (POST /v1/admin/session),
 * which checks them, rate-limits and answers with a 24 h token. The API only takes sign-ins that
 * carry ADMIN_APP_SECRET (so outsiders can't spend the admins' tries) and limits them per visitor
 * IP, which this server passes on. The token goes into the httpOnly
 * session cookie only; the page gets back who signed in and until when, never the token.
 */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return jsonError(403, "FORBIDDEN", "Cross-site request refused");

  let raw: string;
  try {
    raw = await readBody(request, MAX_BODY_BYTES);
  } catch (error) {
    if (error instanceof BodyTooLargeError) {
      return jsonError(413, "PAYLOAD_TOO_LARGE", "Request body too large");
    }
    throw error;
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return jsonError(400, "BAD_REQUEST", "Malformed JSON body");
  }
  const body = AdminLoginBodySchema.safeParse(json);
  if (!body.success) return jsonError(400, "VALIDATION_ERROR", "Enter an email and a password");

  const env = serverEnv();
  const headers = new Headers({
    "Content-Type": "application/json",
    Accept: "application/json",
    "X-Admin-App-Secret": env.ADMIN_APP_SECRET,
  });
  const ip = clientIp(request);
  if (ip) headers.set("X-Admin-Client-Ip", ip);

  let res: Response;
  try {
    res = await fetch(`${env.API_URL}/v1/admin/session`, {
      method: "POST",
      headers,
      body: JSON.stringify(body.data),
      cache: "no-store",
      redirect: "manual",
    });
  } catch {
    return jsonError(502, "UPSTREAM_UNAVAILABLE", "The API can't be reached right now");
  }
  const answer: unknown = await res.json().catch(() => null);

  if (!res.ok) {
    // The API's own refusal (401 wrong email or password, 429 too many tries, 503 not set up).
    const error = ApiErrorSchema.safeParse(answer);
    if (error.success) {
      const { code, message } = error.data.error;
      return jsonError(res.status, code, message);
    }
    return jsonError(502, "UPSTREAM_ERROR", "The API gave an unexpected answer");
  }
  const session = AdminLoginResponseSchema.safeParse(answer);
  if (!session.success) {
    return jsonError(502, "UPSTREAM_ERROR", "The API gave an unexpected answer");
  }

  const { token, email, expiresAt } = session.data;
  const response = NextResponse.json(
    { email, expiresAt },
    { headers: { "Cache-Control": "no-store" } },
  );
  setSessionCookie(response, token, expiresAt);
  return response;
}

/**
 * DELETE /api/session: sign out on this browser (the cookie is cleared). The token itself stays
 * valid until it expires; to cut every session, change ADMIN_SESSION_SECRET or the password.
 */
export async function DELETE(request: NextRequest) {
  if (!isSameOrigin(request)) return jsonError(403, "FORBIDDEN", "Cross-site request refused");
  const response = new NextResponse(null, {
    status: 204,
    headers: { "Cache-Control": "no-store" },
  });
  clearSessionCookie(response);
  return response;
}
