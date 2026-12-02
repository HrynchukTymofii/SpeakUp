import { describe, expect, it } from "vitest";
import {
  DEFAULT_FUNNEL_THEME,
  FunnelThemeSchema,
  ThemeColorTokenSchema,
  ThemeSizeSchema,
  contrastRatio,
} from "./funnel-theme.js";

function withColors(colors: Record<string, string>) {
  return { ...DEFAULT_FUNNEL_THEME, colors: { ...DEFAULT_FUNNEL_THEME.colors, ...colors } };
}

describe("FunnelThemeSchema", () => {
  it("accepts the default theme (the v1 tokens)", () => {
    expect(FunnelThemeSchema.parse(DEFAULT_FUNNEL_THEME)).toEqual(DEFAULT_FUNNEL_THEME);
  });

  it.each(["red", "#fff", "rgb(0, 0, 0)", "var(--x)", "#12345g", "#1234567"])(
    "refuses the colour %s (only #RRGGBB)",
    (value) => {
      const result = FunnelThemeSchema.safeParse(withColors({ accent: value }));
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual(["colors", "accent"]);
    },
  );

  it("refuses a font outside the list", () => {
    expect(
      FunnelThemeSchema.safeParse({ ...DEFAULT_FUNNEL_THEME, font: "comic-sans" }).success,
    ).toBe(false);
    expect(FunnelThemeSchema.safeParse({ ...DEFAULT_FUNNEL_THEME, font: "manrope" }).success).toBe(
      true,
    );
  });

  it("refuses weights, radius and spacing outside their ranges", () => {
    const bad = [
      { weights: { heading: 500, body: 400 } },
      { weights: { heading: 700, body: 600 } },
      { radius: "xl" },
      { spacing: { screenPadding: 65, blockGap: 12 } },
      { spacing: { screenPadding: 20, blockGap: -1 } },
      { spacing: { screenPadding: 20.5, blockGap: 12 } },
    ];
    for (const patch of bad) {
      expect(FunnelThemeSchema.safeParse({ ...DEFAULT_FUNNEL_THEME, ...patch }).success).toBe(
        false,
      );
    }
    expect(
      FunnelThemeSchema.safeParse({
        ...DEFAULT_FUNNEL_THEME,
        spacing: { screenPadding: 64, blockGap: 0 },
      }).success,
    ).toBe(true);
  });

  it("refuses unknown keys at every level", () => {
    expect(FunnelThemeSchema.safeParse({ ...DEFAULT_FUNNEL_THEME, css: "a{}" }).success).toBe(
      false,
    );
    expect(FunnelThemeSchema.safeParse(withColors({ link: "#000000" })).success).toBe(false);
    expect(
      FunnelThemeSchema.safeParse({
        ...DEFAULT_FUNNEL_THEME,
        spacing: { ...DEFAULT_FUNNEL_THEME.spacing, gutter: 4 },
      }).success,
    ).toBe(false);
  });

  it("refuses low-contrast text and points at the colour to fix", () => {
    const result = FunnelThemeSchema.safeParse(
      withColors({ background: "#FFFFFF", mutedText: "#999999" }),
    );
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path)).toContainEqual(["colors", "mutedText"]);
  });

  it.each([
    [{ surface: "#FFFFFF", text: "#AAAAAA" }, "text"],
    [{ primary: "#FFFF00", primaryText: "#FFFFFF" }, "primaryText"],
    [{ dark: "#0F1B3D", darkText: "#333333" }, "darkText"],
    [{ dark: "#0F1B3D", darkMutedText: "#3A3A5A" }, "darkMutedText"],
    [{ background: "#F5F5F4", accent: "#9DB8FF" }, "accent"],
    [{ surface: "#FFFFFF", accent: "#F2C230" }, "accent"],
    [{ dark: "#0F1B3D", darkAccent: "#1F4FD8" }, "darkAccent"],
  ])("checks contrast for %o", (colors, key) => {
    const result = FunnelThemeSchema.safeParse(withColors(colors));
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path)).toContainEqual(["colors", key]);
  });
});

describe("contrastRatio", () => {
  it("matches WCAG for black on white", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contrastRatio("#FFFFFF", "#FFFFFF")).toBeCloseTo(1, 5);
  });
});

describe("theme tokens", () => {
  it("names every palette key as a colour token", () => {
    expect(ThemeColorTokenSchema.options).toEqual(Object.keys(DEFAULT_FUNNEL_THEME.colors));
  });

  it("has a size scale from xs to 3xl", () => {
    expect(ThemeSizeSchema.options).toEqual(["xs", "sm", "md", "lg", "xl", "2xl", "3xl"]);
  });
});

describe("accent colours", () => {
  it("has a light accent for dark screens, from the v1 navy tokens", () => {
    expect(DEFAULT_FUNNEL_THEME.colors.darkAccent).toBe("#9DB8FF");
    expect(ThemeColorTokenSchema.options).toContain("darkAccent");
  });
});
