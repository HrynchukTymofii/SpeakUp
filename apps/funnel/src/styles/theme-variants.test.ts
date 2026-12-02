import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** The v2 variants' looks (owner, 2026-12-02), each from its paywall board on the design canvas. */
const read = (f: string) => readFileSync(join(__dirname, f), "utf8").split("\r\n").join("\n");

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

const THEMES = [
  { name: "blue", main: "#0b5fe8", font: null, radius: "9999px" },
  { name: "graphite", main: "#18181b", font: "--font-manrope", radius: "18px" },
  { name: "violet", main: "#6c55f6", font: "--font-outfit", radius: "16px" },
] as const;

describe.each(THEMES)("$name theme", ({ name, main, font, radius }) => {
  const css = read(`theme-${name}.css`);
  const block = css.match(new RegExp(`html\\.theme-${name}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
  const token = (t: string) => block.match(new RegExp(`--${t}:\\s*(#[0-9a-fA-F]{6})`))?.[1];

  it("is loaded with the global styles", () => {
    expect(read("globals.css")).toContain(`@import "./theme-${name}.css";`);
  });

  it("takes its main colour from its paywall board", () => {
    expect(token("cobalt")?.toLowerCase()).toBe(main);
    expect(token("pw-main")?.toLowerCase()).toBe(main);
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
      "quote-mark",
      "pw-main",
      "pw-deep",
      "pw-tint",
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

  it("has its board's button shape", () => {
    expect(block).toMatch(new RegExp(`--r-btn:\\s*${radius};`));
  });

  it(font ? "uses its board's font" : "keeps Inter, like its board", () => {
    if (font) expect(block).toMatch(new RegExp(`--font:\\s*var\\(${font}\\)`));
    else expect(block).not.toMatch(/--font:/);
  });
});

describe("variant fonts", () => {
  const layout = read("../app/layout.tsx");

  it("load Manrope and Outfit only where a theme uses them (no preload on every page)", () => {
    expect(layout).toMatch(/Manrope\(\{[^}]*variable: "--font-manrope"[^}]*preload: false/s);
    expect(layout).toMatch(/Outfit\(\{[^}]*variable: "--font-outfit"[^}]*preload: false/s);
    expect(layout).toMatch(
      /className=\{`\$\{inter\.variable\} \$\{manrope\.variable\} \$\{outfit\.variable\}[ `]/,
    );
  });
});

describe("busy primary button", () => {
  it("takes the theme's colour, not a fixed blue", () => {
    const ui = read("../components/ui/ui.module.css");
    const busy = ui.slice(ui.indexOf("\n.busy {"), ui.indexOf("}", ui.indexOf("\n.busy {")));
    expect(busy).toMatch(/background: var\(--btn-busy, #3d63d9\)/);
    for (const name of ["blue", "graphite", "violet"])
      expect(read(`theme-${name}.css`), name).toMatch(/--btn-busy:\s*#[0-9a-f]{6};/);
  });
});

describe("blue reflection screens", () => {
  it("use the paywall header's blue, not a navy (owner, 2026-12-02)", () => {
    const css = read("theme-blue.css");
    const tok = (t: string) =>
      css.match(new RegExp(`--${t}:\\s*(#[0-9a-fA-F]{6})`))?.[1]?.toLowerCase();
    expect(tok("pw-main")).toBe("#0b5fe8");
    expect(tok("navy")).toBe(tok("pw-main"));
  });
});
