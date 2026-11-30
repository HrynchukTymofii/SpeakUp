import type { DbClient } from "@speakup/db";
import { AssetParamsSchema, ErrorCode } from "@speakup/shared";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { AppError } from "../plugins/error-handler.js";
import { isMissingTable } from "../services/plans.js";
import type { Storage } from "../services/storage.js";

/** How long the signed link a visitor is redirected to works. */
const LINK_TTL_SECONDS = 60 * 60;
/**
 * How long the browser may reuse the redirect. Far below the link's life, and below the 5 minutes
 * of credential life the SDK keeps in hand (storage.createDownloadUrl), so a cached redirect never
 * points at a dead link. `private`: the link is signed, nothing for shared caches.
 */
const REDIRECT_CACHE_CONTROL = "private, max-age=240";

/**
 * Uploaded funnel media for anonymous visitors (issue #72; SPEC §14): `<img>` and `<video>` on a
 * funnel point here, and get a 302 to a short-lived pre-signed GET of the private bucket. No CDN or
 * public bucket is needed, and the bucket stays private. Only ready assets are served.
 */
export const assetPublicRoutes: FastifyPluginAsyncZod<{ db: DbClient; storage: Storage }> = async (
  app,
  { db, storage },
) => {
  app.get("/assets/:id", { schema: { params: AssetParamsSchema } }, async (request, reply) => {
    // no-store: an asset completed a moment later must not stay hidden behind a cached 404.
    const notFound = () =>
      new AppError(404, ErrorCode.NOT_FOUND, "Asset not found", { "cache-control": "no-store" });
    let row: { key: string; status: "pending" | "ready" } | null;
    try {
      row = await db.funnelAsset.findUnique({
        where: { id: request.params.id },
        select: { key: true, status: true },
      });
    } catch (err) {
      if (isMissingTable(err)) throw notFound(); // before the migration: there are no assets
      throw err;
    }
    if (!row || row.status !== "ready") throw notFound();

    const url = await storage.createDownloadUrl(row.key, LINK_TTL_SECONDS);
    return (
      reply
        .header("cache-control", REDIRECT_CACHE_CONTROL)
        // helmet's default (same-origin) would stop the web app's pages from loading it.
        .header("cross-origin-resource-policy", "cross-origin")
        .redirect(url, 302)
    );
  });
};
