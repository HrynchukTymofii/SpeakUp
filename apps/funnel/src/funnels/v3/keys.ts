import type { V3Funnel } from "./types.ts";

/** localStorage key of each v3 funnel's saved run (kept apart from the quiz's, v1's and v2's). */
export const V3_STORAGE_KEYS: Record<V3Funnel, string> = {
  "v3-moment": "unmuted-funnel-v3-moment:v1",
  "v3-gap": "unmuted-funnel-v3-gap:v1",
};

/** The class a v3 funnel puts on <html> to pick its look (styles/theme-v3-*.css). */
export const v3Theme = (f: V3Funnel): string => `theme-${f}`;
