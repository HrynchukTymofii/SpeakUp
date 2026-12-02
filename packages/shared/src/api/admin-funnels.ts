import { z } from "zod";
import { StoredFunnelDraftSchema } from "../funnel-graph.js";
import { EditableFunnelDefinitionSchema } from "../funnel-screens.js";
import { FunnelStepIdSchema } from "../funnel-definition.js";
import { FunnelNodeSchema, isScreenNode, type FunnelScreenNodeDef } from "../funnel-templates.js";
import { FunnelSlugSchema } from "../funnel.js";
import { FunnelThemeSchema } from "../funnel-theme.js";
import { FunnelStatusSchema } from "./funnels.js";

/** One funnel as the admin list shows it (`/v1/admin/funnels`, admins only). */
export const AdminFunnelSchema = z.object({
  slug: FunnelSlugSchema,
  name: z.string(),
  status: FunnelStatusSchema,
  /** Content revision (`Funnel.version`). */
  version: z.number().int().min(1),
  updatedAt: z.iso.datetime(),
  /** Saved edits that visitors don't see until they're published. */
  hasDraft: z.boolean(),
  /** Funnel sessions started in the last 30 days, and how many of them signed up (claimed). */
  sessions30d: z.object({
    started: z.number().int().min(0),
    signedUp: z.number().int().min(0),
  }),
});
export type AdminFunnel = z.infer<typeof AdminFunnelSchema>;

/** GET /v1/admin/funnels */
export const AdminFunnelsResponseSchema = z.object({ funnels: z.array(AdminFunnelSchema) });
export type AdminFunnelsResponse = z.infer<typeof AdminFunnelsResponseSchema>;

/** PATCH …/status and POST …/duplicate answer with the changed or new funnel. */
export const AdminFunnelResponseSchema = z.object({ funnel: AdminFunnelSchema });
export type AdminFunnelResponse = z.infer<typeof AdminFunnelResponseSchema>;

/** PATCH /v1/admin/funnels/:slug/status */
export const UpdateFunnelStatusBodySchema = z.strictObject({ status: FunnelStatusSchema });
export type UpdateFunnelStatusBody = z.infer<typeof UpdateFunnelStatusBodySchema>;

/** POST /v1/admin/funnels/:slug/duplicate — the copy starts as a draft at version 1. */
export const DuplicateFunnelBodySchema = z.strictObject({
  slug: FunnelSlugSchema,
  name: z.string().trim().min(1).max(80),
});
export type DuplicateFunnelBody = z.infer<typeof DuplicateFunnelBodySchema>;

/** POST /v1/admin/funnels — a new funnel at version 1, starting as an empty draft. */
export const CreateFunnelBodySchema = DuplicateFunnelBodySchema;
export type CreateFunnelBody = DuplicateFunnelBody;

/**
 * GET /v1/admin/funnels/:slug — the funnel with what visitors see (`definition`) and the saved,
 * unpublished edits (`draft`, null when there are none). Both may have no screens: a funnel that
 * was never published has an empty `definition`, and a new funnel's draft starts empty. Each is a
 * v2 graph, or a v1 list when sent by an API from before graphs: read them with `toV2`.
 * `draftInvalid`: a draft is stored but no longer passes the schema (rules got stricter since it
 * was saved); it can only be discarded or replaced, so `draft` is null then.
 */
export const AdminFunnelDetailResponseSchema = z.object({
  funnel: AdminFunnelSchema,
  definition: StoredFunnelDraftSchema,
  draft: StoredFunnelDraftSchema.nullable(),
  draftInvalid: z.boolean(),
});
export type AdminFunnelDetailResponse = z.infer<typeof AdminFunnelDetailResponseSchema>;

/**
 * PUT /v1/admin/funnels/:slug/draft — a v2 graph (or a v1 list) that passes the editor's rules
 * (EditableFunnelDefinitionSchema): its screens run in a working order on every path.
 */
export const SaveFunnelDraftBodySchema = z.strictObject({
  definition: EditableFunnelDefinitionSchema,
  expectedUpdatedAt: z.iso.datetime(),
});
export type SaveFunnelDraftBody = z.infer<typeof SaveFunnelDraftBodySchema>;

/** One published version of a funnel (`FunnelVersion`), as the version history lists it. */
export const AdminFunnelVersionSchema = z.object({
  version: z.number().int().min(1),
  createdAt: z.iso.datetime(),
  /** How many screens it has (0 when the stored definition no longer parses). */
  screens: z.number().int().min(0),
  /** The version published now (`Funnel.version`): what visitors get while the funnel is live. */
  current: z.boolean(),
});
export type AdminFunnelVersion = z.infer<typeof AdminFunnelVersionSchema>;

/** GET /v1/admin/funnels/:slug/versions — newest first. */
export const AdminFunnelVersionsResponseSchema = z.object({
  versions: z.array(AdminFunnelVersionSchema),
});
export type AdminFunnelVersionsResponse = z.infer<typeof AdminFunnelVersionsResponseSchema>;

/**
 * POST /v1/admin/funnels/:slug/rollback — publishes that version's definition again, as a new
 * version (history is never rewritten). The draft, if any, is kept.
 */
export const RollbackFunnelBodySchema = z.strictObject({
  version: z.number().int().min(1),
  expectedUpdatedAt: z.iso.datetime(),
});
export type RollbackFunnelBody = z.infer<typeof RollbackFunnelBodySchema>;

/**
 * Every editor write names the funnel's `updatedAt` as the admin loaded it (body for PUT/POST,
 * query for DELETE). A write made meanwhile, by another admin or tab, changes it, and the request
 * is refused with 409 instead of overwriting or publishing changes nobody here has seen.
 */
export const FunnelWriteGuardSchema = z.strictObject({ expectedUpdatedAt: z.iso.datetime() });
export type FunnelWriteGuard = z.infer<typeof FunnelWriteGuardSchema>;

/**
 * Funnel presence: which admins have a funnel open in the editor. The editor sends a heartbeat
 * every 30 s (and one when its tab becomes visible again).
 */
export const FUNNEL_PRESENCE_HEARTBEAT_MS = 30_000;
/**
 * An editor stays listed this long after their last heartbeat. 75 s, not just over 30 s, because
 * browsers throttle timers in hidden tabs: a backgrounded editor can miss a beat or two without
 * dropping out of the list.
 */
export const FUNNEL_PRESENCE_TTL_MS = 75_000;

/**
 * One admin editing a funnel. Strict so a Clerk user id can never ride along to the client: the
 * server works out `isYou` (another tab or device of the caller) instead.
 */
export const FunnelEditorSchema = z.strictObject({
  name: z.string().min(1).max(80),
  isYou: z.boolean(),
});
export type FunnelEditor = z.infer<typeof FunnelEditorSchema>;

/** GET /v1/admin/funnel-presence — only funnels someone is editing, each with its editors. */
export const AdminFunnelPresenceResponseSchema = z.strictObject({
  funnels: z.array(
    z.strictObject({
      slug: FunnelSlugSchema,
      editors: z.array(FunnelEditorSchema).min(1),
    }),
  ),
});
export type AdminFunnelPresenceResponse = z.infer<typeof AdminFunnelPresenceResponseSchema>;

/**
 * PUT /v1/admin/funnels/:slug/presence (heartbeat). Empty on purpose: the display name comes from
 * Clerk on the server, never from the client.
 */
export const FunnelPresenceBodySchema = z.strictObject({});
export type FunnelPresenceBody = z.infer<typeof FunnelPresenceBodySchema>;

/** A node visitors see: any screen template, never a node without UI (union, router). */
const ScreenNodeSchema = FunnelNodeSchema.refine(
  (node): node is FunnelScreenNodeDef => isScreenNode(node),
  "Only a screen can be in the library",
);

/**
 * One screen of the screen library (brief §3.6a): a screen of a funnel's current graph (its draft,
 * else what visitors see), with the funnel it's in. The library is every funnel's screens; adding
 * one to a funnel copies `node`. `starred`: a favourite of the whole team (stars are shared).
 * `label`: what the library calls it (its name, else a block screen's first heading), when it has
 * one; `theme`: its funnel's theme, so a block screen is drawn in its own colours. Both optional:
 * an API from before them leaves them out.
 */
export const AdminScreenSchema = z.strictObject({
  funnel: z.strictObject({ slug: FunnelSlugSchema, name: z.string() }),
  nodeId: FunnelStepIdSchema,
  node: ScreenNodeSchema,
  starred: z.boolean(),
  label: z.string().min(1).max(300).optional(),
  theme: FunnelThemeSchema.optional(),
});
export type AdminScreen = z.infer<typeof AdminScreenSchema>;

/** GET /v1/admin/screens — every funnel's screens, starred first. */
export const AdminScreensResponseSchema = z.strictObject({ screens: z.array(AdminScreenSchema) });
export type AdminScreensResponse = z.infer<typeof AdminScreensResponseSchema>;

/** PUT / DELETE /v1/admin/screens/:slug/:nodeId/star — star or unstar one screen (204). */
export const ScreenStarParamsSchema = z.strictObject({
  slug: FunnelSlugSchema,
  nodeId: FunnelStepIdSchema,
});
export type ScreenStarParams = z.infer<typeof ScreenStarParamsSchema>;
