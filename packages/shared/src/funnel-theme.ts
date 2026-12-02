import { z } from "zod";

// A funnel's look as a small, closed set of tokens. Block screens refer to these tokens by name
// (never to a raw colour, font or CSS value), so a theme can be swapped without touching screens
// and the builder cannot produce unreadable or off-brand screens.

const HexColorSchema = z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Use a colour in #RRGGBB form");

const PALETTE_KEYS = [
  "background",
  "surface",
  "text",
  "mutedText",
  "primary",
  "primaryText",
  "accent",
  "border",
  "dark",
  "darkText",
  "darkMutedText",
  "darkAccent",
  "success",
  "danger",
] as const;

/** A palette colour a block may use (e.g. a heading's colour or a stack's background). */
export const ThemeColorTokenSchema = z.enum(PALETTE_KEYS);
export type ThemeColorToken = z.infer<typeof ThemeColorTokenSchema>;

/** Type and element size scale; the displayer maps each step to concrete px. */
export const ThemeSizeSchema = z.enum(["xs", "sm", "md", "lg", "xl", "2xl", "3xl"]);
export type ThemeSize = z.infer<typeof ThemeSizeSchema>;

export const ThemeRadiusSchema = z.enum(["none", "sm", "md", "lg", "pill"]);
export type ThemeRadius = z.infer<typeof ThemeRadiusSchema>;

export const ThemeFontSchema = z.enum(["inter", "manrope"]);
export type ThemeFont = z.infer<typeof ThemeFontSchema>;

export const THEME_SPACING_PX_MAX = 64;
const SpacingPxSchema = z.number().int().min(0).max(THEME_SPACING_PX_MAX);

/** WCAG AA for body text. */
export const THEME_MIN_CONTRAST = 4.5;

const PaletteSchema = z.strictObject(
  Object.fromEntries(PALETTE_KEYS.map((key) => [key, HexColorSchema])) as Record<
    ThemeColorToken,
    typeof HexColorSchema
  >,
);

// Every pair where the first colour is read as text on the second. The issue goes on the text
// colour, since that is usually the one to change.
const CONTRAST_PAIRS: ReadonlyArray<readonly [ThemeColorToken, ThemeColorToken]> = [
  ["text", "background"],
  ["text", "surface"],
  ["mutedText", "background"],
  ["mutedText", "surface"],
  ["primaryText", "primary"],
  ["darkText", "dark"],
  ["darkMutedText", "dark"],
  // *accent* words in copy.
  ["accent", "background"],
  ["accent", "surface"],
  ["darkAccent", "dark"],
];

function relativeLuminance(hex: string): number {
  const channels = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const [r = 0, g = 0, b = 0] = channels;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2 contrast ratio of two #RRGGBB colours, from 1 to 21. */
export function contrastRatio(foreground: string, background: string): number {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export const FunnelThemeSchema = z
  .strictObject({
    colors: PaletteSchema,
    font: ThemeFontSchema,
    weights: z.strictObject({
      heading: z.union([z.literal(600), z.literal(700), z.literal(800)]),
      body: z.union([z.literal(400), z.literal(500)]),
    }),
    radius: ThemeRadiusSchema,
    spacing: z.strictObject({ screenPadding: SpacingPxSchema, blockGap: SpacingPxSchema }),
  })
  .superRefine((theme, ctx) => {
    for (const [text, on] of CONTRAST_PAIRS) {
      const ratio = contrastRatio(theme.colors[text], theme.colors[on]);
      if (ratio < THEME_MIN_CONTRAST) {
        ctx.addIssue({
          code: "custom",
          path: ["colors", text],
          message: `${text} on ${on} has contrast ${ratio.toFixed(2)}:1; needs at least ${THEME_MIN_CONTRAST}:1`,
        });
      }
    }
  });
export type FunnelTheme = z.infer<typeof FunnelThemeSchema>;

/** The Unmuted v1 look (apps/funnel/src/styles/tokens.css), used when a funnel sets no theme. */
export const DEFAULT_FUNNEL_THEME: FunnelTheme = {
  colors: {
    background: "#F5F5F4", // --bg
    surface: "#FFFFFF", // --surface
    text: "#18181B", // --ink
    mutedText: "#52525B", // --muted
    primary: "#1F4FD8", // --cobalt
    primaryText: "#FFFFFF",
    accent: "#1F4FD8", // --cobalt, *accent* words in headings
    border: "#D4D4D8", // --border
    dark: "#0F1B3D", // --navy
    darkText: "#FFFFFF", // --navy-text
    darkMutedText: "#AEB9D6", // --navy-muted
    darkAccent: "#9DB8FF", // --navy-icon, *accent* words on dark screens
    success: "#15803D", // --good
    danger: "#B91C1C", // --danger
  },
  font: "inter",
  weights: { heading: 700, body: 400 },
  radius: "md",
  spacing: { screenPadding: 20, blockGap: 16 }, // --gutter
};
