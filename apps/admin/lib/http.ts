import { randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Helpers for this app's route handlers (app/api/*). Errors use the API's standard body
 * (`{ error: { code, message, requestId } }`, shared ApiErrorSchema) so the browser parses one
 * shape whichever side refused.
 */
export function jsonError(status: number, code: string, message: string): NextResponse {
  return NextResponse.json(
    { error: { code, message, requestId: `admin-${randomUUID()}` } },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

/**
 * CSRF check for anything that changes state: the request must come from a page of this app.
 * Browsers always send Origin on POST/PUT/PATCH/DELETE, so a missing one is refused too; and
 * where the browser says where the request came from (Sec-Fetch-Site), it must be this origin.
 */
export function isSameOrigin(request: NextRequest): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin") return false;
  return request.headers.get("origin") === request.nextUrl.origin;
}

/**
 * The visitor's IP, for the API's per-IP sign-in limit: the first X-Forwarded-For entry (Vercel
 * sets it to the client's address), else X-Real-IP. Null unless it is an actual IP address.
 */
export function clientIp(request: NextRequest): string | null {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || request.headers.get("x-real-ip")?.trim();
  return ip && isIP(ip) ? ip : null;
}

export class BodyTooLargeError extends Error {}

/**
 * The request body as text, refused once it passes `maxBytes` (checked against Content-Length
 * first, then while reading, since a chunked body has no length).
 */
export async function readBody(request: NextRequest, maxBytes: number): Promise<string> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) throw new BodyTooLargeError();
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new BodyTooLargeError();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}
