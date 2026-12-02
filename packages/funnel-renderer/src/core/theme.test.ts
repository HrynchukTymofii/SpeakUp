import { DEFAULT_FUNNEL_THEME, ThemeColorTokenSchema, ThemeSizeSchema } from "@speakup/shared";
import { describe, expect, it } from "vitest";
import { isReadable, RADIUS_PX, SIZE_PX, themeVars } from "./theme";

describe("themeVars", () => {
  it("maps every theme token to a --fb-* variable", () => {
    const vars = themeVars(DEFAULT_FUNNEL_THEME);
    for (const token of ThemeColorTokenSchema.options) {
      expect(vars[`--fb-color-${token}`]).toBe(DEFAULT_FUNNEL_THEME.colors[token]);
    }
    for (const size of ThemeSizeSchema.options) {
      expect(vars[`--fb-size-${size}`]).toBe(`${SIZE_PX[size]}px`);
    }
    expect(vars["--fb-font"]).toContain("Inter");
    expect(vars["--fb-weight-heading"]).toBe("700");
    expect(vars["--fb-weight-body"]).toBe("400");
    expect(vars["--fb-radius"]).toBe(`${RADIUS_PX.md}px`);
    expect(vars["--fb-screen-padding"]).toBe("20px");
    expect(vars["--fb-block-gap"]).toBe("16px");
    // Nothing but --fb-* names, so the variables can't override the app's own.
    expect(Object.keys(vars).every((name) => name.startsWith("--fb-"))).toBe(true);
  });

  it("follows the theme's font and radius", () => {
    const vars = themeVars({ ...DEFAULT_FUNNEL_THEME, font: "manrope", radius: "pill" });
    expect(vars["--fb-font"]).toContain("Manrope");
    expect(vars["--fb-radius"]).toBe("999px");
  });
});

describe("isReadable", () => {
  it("contrast helper rejects < 4.5:1", () => {
    expect(isReadable("#000000", "#FFFFFF")).toBe(true);
    // #767676 on white is 4.54:1, #777777 is 4.48:1.
    expect(isReadable("#767676", "#FFFFFF")).toBe(true);
    expect(isReadable("#777777", "#FFFFFF")).toBe(false);
    expect(isReadable("#FFFFFF", "#FFFFFF")).toBe(false);
  });
});
