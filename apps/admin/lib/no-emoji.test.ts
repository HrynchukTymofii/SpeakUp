import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Owner's rule, as in apps/web (lib/no-emoji.test.ts): no emoji in the UI, and no ✓ or ↻ glyphs
 * standing in for icons: use the line icons in components/icons.tsx instead.
 */
const ROOT = join(__dirname, "..");
const DIRS = ["app", "components", "lib"];
const EMOJI = /\p{Extended_Pictographic}/u;
const TEXT_SYMBOLS = new Set(["×", "©", "®", "™", "↗", "→", "←"]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(tsx?|css)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("admin UI source", () => {
  it("uses icons, not emoji or glyph icons", () => {
    const hits: string[] = [];
    for (const file of DIRS.flatMap((d) => sourceFiles(join(ROOT, d)))) {
      readFileSync(file, "utf8")
        .split("\n")
        .forEach((line, i) => {
          for (const char of line) {
            if ((EMOJI.test(char) && !TEXT_SYMBOLS.has(char)) || char === "✓" || char === "↻") {
              hits.push(`${relative(ROOT, file)}:${i + 1} ${char}`);
            }
          }
        });
    }
    expect(hits).toEqual([]);
  });
});
