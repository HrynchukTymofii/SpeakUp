import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { THEMES } from "../funnels/v1/keys";

/** v2's "Graphite / electric lime" look: tokens re-mapped under html.theme-lime, v1 keeps Cobalt Glow. */
const read = (f: string) => readFileSync(join(__dirname, f), "utf8").split("\r\n").join("\n");
const css = read("theme-lime.css");
const block = css.match(/html\.theme-lime\s*\{([^}]*)\}/)?.[1] ?? "";
const token = (name: string) => block.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`))?.[1];

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("lime theme", () => {
  it("belongs to v2 only", () => {
    expect(THEMES.v1).toBeNull();
    expect(THEMES.v2).toBe("theme-lime");
  });

  it("is loaded with the global styles", () => {
    expect(read("globals.css")).toContain('@import "./theme-lime.css";');
  });

  it("re-maps every colour the screens paint with", () => {
    for (const t of [
      "bg",
      "surface",
      "ink",
      "muted",
      "line",
      "chip",
      "cobalt",
      "cobalt-bright",
      "cobalt-tint",
      "navy",
      "navy-muted",
      "navy-icon",
      "on-cobalt",
      "on-bright",
      "chart-gold-ink",
    ])
      expect(token(t), t).toBeDefined();
    expect(block).toMatch(/--glow-rgb:\s*\d+,\s*\d+,\s*\d+/);
  });

  it("keeps text readable (WCAG AA, 4.5:1)", () => {
    const pairs: [string, string][] = [
      ["ink", "bg"],
      ["muted", "bg"],
      ["muted", "surface"],
      ["on-cobalt", "cobalt"],
      ["on-bright", "cobalt-bright"],
      ["navy-muted", "navy"],
      ["chart-gold-ink", "surface"],
      ["cobalt", "cobalt-tint"],
    ];
    for (const [fg, bg] of pairs)
      expect(contrast(token(fg)!, token(bg)!), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
  });
});
