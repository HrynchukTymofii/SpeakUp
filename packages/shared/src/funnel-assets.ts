import { z } from "zod";
import type { FunnelDefinitionV2 } from "./funnel-graph.js";

/**
 * Images and videos admins upload for funnel screens (issue #72, brief §3.8). A definition stores
 * only an asset's id; the file is served at `GET /v1/assets/:id` (funnelAssetPath).
 */

/** An asset's id: a cuid (lowercase letters and digits), so it is always safe in a URL path. */
export const FunnelAssetIdSchema = z.string().regex(/^[a-z0-9]{20,40}$/, "Not an asset id");
export type FunnelAssetId = z.infer<typeof FunnelAssetIdSchema>;

export const FunnelAssetKindSchema = z.enum(["image", "video"]);
export type FunnelAssetKind = z.infer<typeof FunnelAssetKindSchema>;

/**
 * The file types an admin may upload, and the kind each one is. No SVG (it can carry script) and
 * no GIF (a video is far smaller); every type here plays in current browsers.
 */
const TYPES = {
  "image/png": "image",
  "image/jpeg": "image",
  "image/webp": "image",
  "video/mp4": "video",
  "video/webm": "video",
} as const satisfies Record<string, FunnelAssetKind>;

export const FunnelAssetContentTypeSchema = z.enum(
  Object.keys(TYPES) as [keyof typeof TYPES, ...(keyof typeof TYPES)[]],
);
export type FunnelAssetContentType = z.infer<typeof FunnelAssetContentTypeSchema>;

export const funnelAssetKind = (contentType: FunnelAssetContentType): FunnelAssetKind =>
  TYPES[contentType];

const MB = 1024 * 1024;
/**
 * Largest upload per kind. A funnel loads on a phone over mobile data: an image rarely needs more
 * than 5 MB, and a short muted loop well under 50 MB.
 */
export const FUNNEL_ASSET_MAX_BYTES: Record<FunnelAssetKind, number> = {
  image: 5 * MB,
  video: 50 * MB,
};

/** Where visitors load an asset, relative to the API's origin. */
export const funnelAssetPath = (id: FunnelAssetId) => `/v1/assets/${id}`;

/** An uploaded asset a funnel uses, and the kind the slot that uses it needs. */
export interface FunnelAssetRef {
  id: FunnelAssetId;
  kind: FunnelAssetKind;
}

/**
 * Every uploaded asset a graph's screens use (their content and their variations'), once per id and
 * kind (so one id used as a video and as a poster shows up as both), in the order first met: an image slot's `asset`, a video slot's `asset` (a video) and `poster` (an
 * image). The API checks they all exist and are ready before a publish (an asset the slot can't
 * show would leave a hole on the screen).
 */
export function funnelAssetRefs(graph: FunnelDefinitionV2): FunnelAssetRef[] {
  const refs = new Map<string, FunnelAssetRef>();
  const add = (id: FunnelAssetId | undefined, kind: FunnelAssetKind) => {
    if (id !== undefined && !refs.has(`${id}:${kind}`)) refs.set(`${id}:${kind}`, { id, kind });
  };
  for (const node of Object.values(graph.nodes)) {
    const contents: object[] = [node.content, ...(node.variants ?? []).map((v) => v.content)];
    for (const content of contents) {
      // Only some templates have these slots; the schemas say what they hold where they do.
      const { image, video } = content as {
        image?: { asset?: FunnelAssetId };
        video?: { asset: FunnelAssetId; poster?: FunnelAssetId };
      };
      add(image?.asset, "image");
      add(video?.asset, "video");
      add(video?.poster, "image");
    }
    // Photo cards: a choice's options may each carry an image.
    const { options } = node.content as { options?: unknown };
    if (Array.isArray(options)) {
      for (const option of options as { image?: { asset?: FunnelAssetId } }[]) {
        add(option.image?.asset, "image");
      }
    }
  }
  return [...refs.values()];
}
