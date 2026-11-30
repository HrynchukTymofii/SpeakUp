import { z } from "zod";
import { FunnelDefinitionV2Schema, ReadableFunnelDefinitionV2Schema } from "../funnel-graph.js";
import { FunnelSlugSchema } from "../funnel.js";
import { FunnelAssetIdSchema, FunnelAssetKindSchema } from "../funnel-assets.js";

/** `Funnel.status` in the DB: only `live` funnels are served to visitors. */
export const FunnelStatusSchema = z.enum(["draft", "live"]);
export type FunnelStatus = z.infer<typeof FunnelStatusSchema>;

/**
 * What a funnel page needs to know about an uploaded asset before it loads: its size, so the
 * screen reserves the space (no layout shift). Null when the editor couldn't measure it.
 * Not strict, so a later field doesn't break web builds that predate it.
 */
export const FunnelAssetMetaSchema = z.object({
  kind: FunnelAssetKindSchema,
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
});
export type FunnelAssetMeta = z.infer<typeof FunnelAssetMetaSchema>;

/** The uploaded assets a funnel's screens use, by id (issue #72). */
export const FunnelAssetsMetaSchema = z.record(FunnelAssetIdSchema, FunnelAssetMetaSchema);
export type FunnelAssetsMeta = z.infer<typeof FunnelAssetsMetaSchema>;

/**
 * GET /v1/funnels/:slug (public). `version` is the content revision (`Funnel.version`, bumped on
 * publish), not `definition.version` (the definition's schema format). The definition is always
 * sent as a v2 graph (stored v1 lists are converted with `toV2`). The admin-only `name` isn't sent.
 * `assets`: the uploaded media the screens use, sent only when they use any (web builds from
 * before media ignore it).
 */
export const FunnelResponseSchema = z.object({
  funnel: z.object({
    slug: FunnelSlugSchema,
    version: z.number().int().min(1),
    definition: FunnelDefinitionV2Schema,
    assets: FunnelAssetsMetaSchema.optional(),
  }),
});
export type FunnelResponse = z.infer<typeof FunnelResponseSchema>;

/**
 * The same response as the web app reads it: a graph whose nodes are still phase-2 (typed)
 * screens, from an API not yet deployed or a cached response, is upgraded to template nodes.
 * The API sends with FunnelResponseSchema (a preprocess can't be encoded).
 */
export const FunnelResponseReadSchema = z.object({
  funnel: FunnelResponseSchema.shape.funnel.extend({
    definition: ReadableFunnelDefinitionV2Schema,
    assets: FunnelAssetsMetaSchema.default({}),
  }),
});

/**
 * GET /v1/funnels/:slug?version=N — an immutable published version (`FunnelVersion`), for a
 * visitor whose session started on it. Without `version`: the live one.
 */
export const FunnelVersionQuerySchema = z.strictObject({
  version: z.coerce.number().int().min(1).max(1_000_000).optional(),
});
export type FunnelVersionQuery = z.infer<typeof FunnelVersionQuerySchema>;
