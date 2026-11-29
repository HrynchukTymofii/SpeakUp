import { z } from "zod";
import { FunnelDefinitionV2Schema } from "../funnel-graph.js";
import { FunnelSlugSchema } from "../funnel.js";

/** `Funnel.status` in the DB: only `live` funnels are served to visitors. */
export const FunnelStatusSchema = z.enum(["draft", "live"]);
export type FunnelStatus = z.infer<typeof FunnelStatusSchema>;

/**
 * GET /v1/funnels/:slug (public). `version` is the content revision (`Funnel.version`, bumped on
 * publish), not `definition.version` (the definition's schema format). The definition is always
 * sent as a v2 graph (stored v1 lists are converted with `toV2`). The admin-only `name` isn't sent.
 */
export const FunnelResponseSchema = z.object({
  funnel: z.object({
    slug: FunnelSlugSchema,
    version: z.number().int().min(1),
    definition: FunnelDefinitionV2Schema,
  }),
});
export type FunnelResponse = z.infer<typeof FunnelResponseSchema>;

/**
 * GET /v1/funnels/:slug?version=N — an immutable published version (`FunnelVersion`), for a
 * visitor whose session started on it. Without `version`: the live one.
 */
export const FunnelVersionQuerySchema = z.strictObject({
  version: z.coerce.number().int().min(1).max(1_000_000).optional(),
});
export type FunnelVersionQuery = z.infer<typeof FunnelVersionQuerySchema>;
