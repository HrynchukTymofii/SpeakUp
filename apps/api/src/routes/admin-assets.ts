import { createHash, randomUUID } from "node:crypto";
import type { DbClient } from "@speakup/db";
import {
  AdminAssetResponseSchema,
  AdminAssetsQuerySchema,
  AdminAssetsResponseSchema,
  AssetParamsSchema,
  CreateAssetBodySchema,
  CreateAssetResponseSchema,
  ErrorCode,
  funnelAssetKind,
  type AdminAsset,
  type FunnelAssetContentType,
} from "@speakup/shared";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { currentAdmin } from "../plugins/admin.js";
import { AppError } from "../plugins/error-handler.js";
import { isMissingTable } from "../services/plans.js";
import type { RateLimiter } from "../services/rate-limiter.js";
import type { Storage } from "../services/storage.js";

/** Where uploaded funnel media lives in the bucket (infra: FUNNEL_ASSETS_PREFIX, no expiry once ready). */
export const FUNNEL_ASSETS_PREFIX = "funnel-assets/";

/** Uploads an admin may start per minute: a burst of a dozen files is normal, a script isn't. */
const UPLOADS_PER_MINUTE = 30;
/** The media picker shows this many, newest first; older ones stay usable where they're placed. */
const LIST_LIMIT = 200;

const EXTENSIONS: Record<FunnelAssetContentType, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "video/mp4": "mp4",
  "video/webm": "webm",
};

type AssetRow = {
  id: string;
  kind: "image" | "video";
  contentType: string;
  sizeBytes: number;
  name: string;
  width: number | null;
  height: number | null;
  status: "pending" | "ready";
  createdAt: Date;
};

const toAdminAsset = (row: AssetRow): AdminAsset => ({
  id: row.id,
  kind: row.kind,
  contentType: row.contentType as FunnelAssetContentType,
  name: row.name,
  sizeBytes: row.sizeBytes,
  width: row.width,
  height: row.height,
  status: row.status,
  createdAt: row.createdAt.toISOString(),
});

const notFound = () => new AppError(404, ErrorCode.NOT_FOUND, "Asset not found");

/**
 * Funnel media (issue #72, brief §3.8): images and short videos admins upload for screens. The
 * browser uploads straight to S3 with a pre-signed POST, like recordings: start an upload (a
 * pending row + the POST, which allows exactly the declared size), upload, then complete (the API
 * checks the file is there at that size and takes it out of the abandoned-upload cleanup). Screens
 * may only use ready assets. Must be registered inside a `requireAdmin` scope.
 */
export const adminAssetRoutes: FastifyPluginAsyncZod<{
  db: DbClient;
  storage: Storage;
  rateLimiter: RateLimiter;
}> = async (app, { db, storage, rateLimiter }) => {
  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });

  /** Runs an asset query; before the migration has run, answers 503 instead of a 500. */
  async function assets<T>(query: () => Promise<T>): Promise<T> {
    try {
      return await query();
    } catch (err) {
      if (isMissingTable(err)) {
        throw new AppError(503, ErrorCode.NOT_CONFIGURED, "Media uploads aren't set up yet");
      }
      throw err;
    }
  }

  app.get(
    "/admin/assets",
    {
      schema: { querystring: AdminAssetsQuerySchema, response: { 200: AdminAssetsResponseSchema } },
    },
    async (request) => {
      const { kind } = request.query;
      const rows = await assets(() =>
        db.funnelAsset.findMany({
          where: { status: "ready", ...(kind && { kind }) },
          orderBy: { createdAt: "desc" },
          take: LIST_LIMIT,
        }),
      );
      return { assets: rows.map(toAdminAsset) };
    },
  );

  app.post(
    "/admin/assets",
    { schema: { body: CreateAssetBodySchema, response: { 201: CreateAssetResponseSchema } } },
    async (request, reply) => {
      const admin = currentAdmin(request);
      // Per admin; the key is hashed so no email or Clerk id ends up in Redis.
      const limitKey = `assets:admin:${createHash("sha256").update(admin.key).digest("hex")}`;
      if (!(await rateLimiter.hit(limitKey, UPLOADS_PER_MINUTE, 60))) {
        throw new AppError(429, ErrorCode.RATE_LIMITED, "Too many uploads. Try again in a minute.");
      }
      const { name, contentType, sizeBytes, width, height } = request.body;
      // A random key, not the file name: nothing the admin types ends up in a URL or the bucket.
      const key = `${FUNNEL_ASSETS_PREFIX}${randomUUID()}.${EXTENSIONS[contentType]}`;
      const row = await assets(() =>
        db.funnelAsset.create({
          data: {
            kind: funnelAssetKind(contentType),
            contentType,
            sizeBytes,
            key,
            name,
            width: width ?? null,
            height: height ?? null,
            createdBy: admin.key,
          },
        }),
      );
      // Exactly the declared size: S3 refuses any other file, so "complete" only has to compare.
      const upload = await storage.createUpload(key, contentType, {
        minBytes: sizeBytes,
        maxBytes: sizeBytes,
      });
      request.log.info({ assetId: row.id, contentType, sizeBytes }, "asset upload started");
      return reply.code(201).send({ asset: toAdminAsset(row), upload });
    },
  );

  app.post(
    "/admin/assets/:id/complete",
    { schema: { params: AssetParamsSchema, response: { 200: AdminAssetResponseSchema } } },
    async (request) => {
      const { id } = request.params;
      const row = await assets(() => db.funnelAsset.findUnique({ where: { id } }));
      if (!row) throw notFound();
      if (row.status === "ready") return { asset: toAdminAsset(row) }; // a retried request

      const size = await storage.getObjectSize(row.key);
      if (size !== row.sizeBytes) {
        throw new AppError(
          409,
          ErrorCode.UPLOAD_MISSING,
          size === null
            ? "The file hasn't arrived yet. Upload it again."
            : "The uploaded file isn't the one announced. Upload it again.",
        );
      }
      // Untag first: if marking it ready then fails, a retry finds it pending and finishes.
      await storage.markSubmitted(row.key);
      const ready = await db.funnelAsset.update({ where: { id }, data: { status: "ready" } });
      request.log.info({ assetId: id }, "asset uploaded");
      return { asset: toAdminAsset(ready) };
    },
  );
};
