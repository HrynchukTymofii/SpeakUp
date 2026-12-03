import { funnelAssetPath, FunnelAssetIdSchema } from "@speakup/shared";
import { NextResponse, type NextRequest } from "next/server";
import { serverEnv } from "@/lib/env";
import { jsonError } from "@/lib/http";
import { sessionCookieName } from "@/lib/session-cookie";

/**
 * GET /api/assets/:id: where the editor's pictures of uploaded media load from. The file itself
 * is served by the API's public GET /v1/assets/:id (a redirect to the private bucket); this sends
 * the browser there, so the browser needs no API address of its own (API_URL stays server-only).
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!request.cookies.get(sessionCookieName())?.value) {
    return jsonError(401, "UNAUTHORIZED", "Sign in to continue");
  }
  const id = FunnelAssetIdSchema.safeParse((await params).id);
  if (!id.success) return jsonError(400, "VALIDATION_ERROR", "Not an asset id");
  return NextResponse.redirect(`${serverEnv().API_URL}${funnelAssetPath(id.data)}`, 307);
}
