import { z } from "zod";
import {
  FUNNEL_ASSET_MAX_BYTES,
  FunnelAssetContentTypeSchema,
  FunnelAssetIdSchema,
  FunnelAssetKindSchema,
  funnelAssetKind,
} from "../funnel-assets.js";
import { PresignedUploadSchema } from "./attempts.js";

/** Most pixels across or down an upload: big enough for any real image or video, sane. */
export const FUNNEL_ASSET_MAX_PIXELS = 20_000;

/** Pixels an editor measured. */
const PixelsSchema = z
  .number()
  .int()
  .min(1)
  .max(
    FUNNEL_ASSET_MAX_PIXELS,
    `Images and videos can be at most ${FUNNEL_ASSET_MAX_PIXELS} px wide or tall`,
  );

/**
 * POST /v1/admin/assets — start an upload. The API answers with a pre-signed POST that allows
 * exactly `sizeBytes`, so the size checked here is the size S3 will accept. `width`/`height` are
 * measured by the editor in the browser; screens use them to reserve the space before it loads.
 */
export const CreateAssetBodySchema = z
  .strictObject({
    name: z.string().trim().min(1).max(200),
    contentType: FunnelAssetContentTypeSchema,
    sizeBytes: z.number().int().min(1),
    width: PixelsSchema.optional(),
    height: PixelsSchema.optional(),
  })
  .superRefine((body, ctx) => {
    const kind = funnelAssetKind(body.contentType);
    const max = FUNNEL_ASSET_MAX_BYTES[kind];
    if (body.sizeBytes > max) {
      ctx.addIssue({
        code: "custom",
        path: ["sizeBytes"],
        message: `${kind === "image" ? "An image" : "A video"} can be at most ${max / (1024 * 1024)} MB`,
      });
    }
    if ((body.width === undefined) !== (body.height === undefined)) {
      ctx.addIssue({
        code: "custom",
        path: [body.width === undefined ? "width" : "height"],
        message: "Width and height go together",
      });
    }
  });
export type CreateAssetBody = z.infer<typeof CreateAssetBodySchema>;

/** One uploaded asset as admins see it. Only `ready` ones can be used on a screen. */
export const AdminAssetSchema = z.strictObject({
  id: FunnelAssetIdSchema,
  kind: FunnelAssetKindSchema,
  contentType: FunnelAssetContentTypeSchema,
  name: z.string(),
  sizeBytes: z.number().int(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  status: z.enum(["pending", "ready"]),
  createdAt: z.iso.datetime(),
});
export type AdminAsset = z.infer<typeof AdminAssetSchema>;

/** POST /v1/admin/assets response: the pending asset and where the browser uploads its file. */
export const CreateAssetResponseSchema = z.strictObject({
  asset: AdminAssetSchema,
  upload: PresignedUploadSchema,
});
export type CreateAssetResponse = z.infer<typeof CreateAssetResponseSchema>;

/** POST /v1/admin/assets/:id/complete response: the asset, now ready. */
export const AdminAssetResponseSchema = z.strictObject({ asset: AdminAssetSchema });
export type AdminAssetResponse = z.infer<typeof AdminAssetResponseSchema>;

export const AssetParamsSchema = z.strictObject({ id: FunnelAssetIdSchema });

/** GET /v1/admin/assets?kind= — ready assets (of one kind, or all), newest first. */
export const AdminAssetsQuerySchema = z.strictObject({ kind: FunnelAssetKindSchema.optional() });
export type AdminAssetsQuery = z.infer<typeof AdminAssetsQuerySchema>;

export const AdminAssetsResponseSchema = z.strictObject({ assets: z.array(AdminAssetSchema) });
export type AdminAssetsResponse = z.infer<typeof AdminAssetsResponseSchema>;
