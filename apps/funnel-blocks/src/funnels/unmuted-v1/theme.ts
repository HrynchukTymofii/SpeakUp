import type { FunnelTheme } from "@speakup/shared";

/**
 * The Unmuted v1 look, from apps/funnel/src/styles/tokens.css (the same values as this app's
 * src/styles/tokens.css). Spelled out rather than taken from DEFAULT_FUNNEL_THEME, so a change to
 * the shared default never restyles this funnel.
 */
export const UNMUTED_THEME: FunnelTheme = {
  colors: {
    background: "#F5F5F4", // --bg
    surface: "#FFFFFF", // --surface
    text: "#18181B", // --ink
    mutedText: "#52525B", // --muted
    primary: "#1F4FD8", // --cobalt
    primaryText: "#FFFFFF",
    accent: "#1F4FD8", // --cobalt
    border: "#D4D4D8", // --border
    dark: "#0F1B3D", // --navy
    darkText: "#FFFFFF", // --navy-text
    darkMutedText: "#AEB9D6", // --navy-muted
    darkAccent: "#9DB8FF", // --navy-icon
    success: "#15803D", // --good
    danger: "#B91C1C", // --danger
  },
  font: "inter",
  weights: { heading: 700, body: 400 },
  radius: "md",
  spacing: { screenPadding: 20, blockGap: 16 },
};
