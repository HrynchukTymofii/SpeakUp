/** The funnels built on the v1 screens: v2 starts as a copy of v1 and diverges (paywall first). */
export type V1Funnel = "v1" | "v2";

/** localStorage key of each funnel's saved run (kept apart from the quiz's and from each other). */
export const STORAGE_KEYS: Record<V1Funnel, string> = {
  v1: "unmuted-funnel-v1:v1",
  v2: "unmuted-funnel-v2:v1",
};

export const V1_STORAGE_KEY = STORAGE_KEYS.v1;

/** Class each funnel puts on <html> to pick its look (styles/theme-lime.css); null keeps Cobalt Glow. */
export const THEMES: Record<V1Funnel, string | null> = { v1: null, v2: "theme-lime" };
