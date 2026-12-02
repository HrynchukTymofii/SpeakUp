import {
  contrastRatio,
  THEME_MIN_CONTRAST,
  ThemeColorTokenSchema,
  ThemeSizeSchema,
  type FunnelTheme,
  type ThemeFont,
  type ThemeRadius,
  type ThemeSize,
} from "@speakup/shared";

/**
 * A theme as CSS custom properties. Blocks never read a raw colour or size: their CSS reads these
 * `--fb-*` variables, set once on the player's root, so one theme restyles every screen. The
 * `--fb-` prefix keeps them from colliding with the app's own variables.
 */

/** Each size step in px. The v1 type scale (apps/funnel/src/styles/tokens.css: --fs-*). */
export const SIZE_PX: Record<ThemeSize, number> = {
  xs: 13, // --fs-label
  sm: 15, // --fs-callout
  md: 17, // --fs-body
  lg: 22, // --fs-stat
  xl: 24, // --fs-h2
  "2xl": 32, // --fs-title
  "3xl": 36, // --fs-display
};

/** Each radius step in px; md is v1's button radius (--r-btn). */
export const RADIUS_PX: Record<ThemeRadius, number> = {
  none: 0,
  sm: 6,
  md: 12,
  lg: 20,
  pill: 999,
};

/**
 * Font stacks. The family name comes first; an app that self-hosts the font (next/font) gives it
 * the same family name, and the system fonts take over until it loads.
 */
const FONT_STACK: Record<ThemeFont, string> = {
  inter: '"Inter", -apple-system, BlinkMacSystemFont, system-ui, Roboto, sans-serif',
  manrope: '"Manrope", -apple-system, BlinkMacSystemFont, system-ui, Roboto, sans-serif',
};

export type ThemeVars = Record<`--fb-${string}`, string>;

/** Every token of `theme` as a `--fb-*` variable (spread into the player root's `style`). */
export function themeVars(theme: FunnelTheme): ThemeVars {
  const vars: ThemeVars = {};
  for (const token of ThemeColorTokenSchema.options) {
    vars[`--fb-color-${token}`] = theme.colors[token];
  }
  for (const size of ThemeSizeSchema.options) vars[`--fb-size-${size}`] = `${SIZE_PX[size]}px`;
  vars["--fb-font"] = FONT_STACK[theme.font];
  vars["--fb-weight-heading"] = String(theme.weights.heading);
  vars["--fb-weight-body"] = String(theme.weights.body);
  vars["--fb-radius"] = `${RADIUS_PX[theme.radius]}px`;
  vars["--fb-screen-padding"] = `${theme.spacing.screenPadding}px`;
  vars["--fb-block-gap"] = `${theme.spacing.blockGap}px`;
  return vars;
}

/**
 * Can text in `foreground` be read on `background` (WCAG AA for body text, 4.5:1)? The theme
 * schema checks its own pairs; this is for the pairs a screen makes (a block's colour on a card).
 */
export function isReadable(foreground: string, background: string): boolean {
  return contrastRatio(foreground, background) >= THEME_MIN_CONTRAST;
}
