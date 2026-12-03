import type { FunnelAssetId } from "@speakup/shared";

/**
 * Where the browser loads an uploaded funnel asset: this app's /api/assets/:id, which sends it on
 * to the API (app/api/assets/[id]/route.ts).
 */
export const funnelAssetUrl = (id: FunnelAssetId) => `/api/assets/${encodeURIComponent(id)}`;
