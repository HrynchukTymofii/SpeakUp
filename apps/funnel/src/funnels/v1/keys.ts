/**
 * The funnels built on the v1 screens. v2 starts as a copy of v1 and diverges (option emojis, its own look); the
 * four v2 variants (owner, 2026-12-02) each add their own colours, font and the new paywall from the design canvas.
 */
export const V2_VARIANTS = ["v2-blue", "v2-green", "v2-graphite", "v2-violet"] as const;
export type V2Variant = (typeof V2_VARIANTS)[number];
export type V1Funnel = "v1" | "v2" | V2Variant;

/** localStorage key of each funnel's saved run (kept apart from the quiz's and from each other). */
export const STORAGE_KEYS: Record<V1Funnel, string> = {
  v1: "unmuted-funnel-v1:v1",
  v2: "unmuted-funnel-v2:v1",
  "v2-blue": "unmuted-funnel-v2-blue:v1",
  "v2-green": "unmuted-funnel-v2-green:v1",
  "v2-graphite": "unmuted-funnel-v2-graphite:v1",
  "v2-violet": "unmuted-funnel-v2-violet:v1",
};

export const V1_STORAGE_KEY = STORAGE_KEYS.v1;

/**
 * Classes (space-separated) each funnel puts on <html> to pick its look (styles/theme-*.css); null keeps Cobalt Glow.
 * Green is v2's own graphite + electric lime look (the canvas board L is "the v2 funnel theme") plus theme-green for
 * what L does differently, so /v2 itself stays as it is.
 */
export const THEMES: Record<V1Funnel, string | null> = {
  v1: null,
  v2: "theme-lime",
  "v2-blue": "theme-blue",
  "v2-green": "theme-lime theme-green",
  "v2-graphite": "theme-graphite",
  "v2-violet": "theme-violet",
};

/**
 * Which layout of the new paywall a funnel shows (screens/PaywallV2): f = the blue "F v2" board (also L, its lime
 * twin), g = the graphite board G, h = the violet board H. Funnels not listed keep the v1 paywall.
 */
export type PaywallLook = "f" | "g" | "h";
export const PAYWALL_LOOK: Partial<Record<V1Funnel, PaywallLook>> = {
  "v2-blue": "f",
  "v2-green": "f",
  "v2-graphite": "g",
  "v2-violet": "h",
};

/** The classes of a funnel's look, for classList.add / remove. */
export const themeClasses = (f: V1Funnel): string[] => THEMES[f]?.split(" ") ?? [];

/** v2 and its variants: option emojis instead of v1's object pictures. */
export const isV2Family = (f: V1Funnel): boolean => f !== "v1";

/** v1's colour logo (also the quiz's). */
export const LOGO_COLOUR = "/img/brand/unmuted-logo.webp";
/**
 * The one-colour logo (owner's pick from the logo canvas, #166): drawn white by a filter on dark screens it keeps
 * its waves, where the colour one turns into a blob. Its name still contains "unmuted-logo" for the .dark rule.
 */
export const LOGO_MONO = "/img/brand/unmuted-logo-mono.svg";

/** The logo a funnel's header shows: the v2 family the one-colour one, v1 its colour one. */
export const logoFor = (f: V1Funnel): string => (isV2Family(f) ? LOGO_MONO : LOGO_COLOUR);
