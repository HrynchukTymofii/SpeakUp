import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The pictures in this folder are meant to be replaced one file at a time (docs/illustrations.md).
 * These checks keep a replacement safe: it re-themes with globals.css (tokens only), it follows the
 * no-emoji rule, and the screens that import it still find the component under the same name.
 * The folder is scanned, so a new picture is covered without editing this file.
 */
const DIR = __dirname;
const SOURCES = readdirSync(DIR).filter(
  (name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name),
);
/** One picture per .tsx file; .ts files (types.ts, units.ts) are helpers, not pictures. */
const PICTURES = SOURCES.filter((name) => name.endsWith(".tsx"));

const HEX_COLOUR = /#[0-9a-f]{3,8}\b/i;
const COLOUR_FUNCTION = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/i;
const EMOJI = /\p{Extended_Pictographic}/u;

/** `path-node-big.tsx` → `PathNodeBig`, `unit-1-baseline.tsx` → `Unit1Baseline`. */
function componentNameFor(fileName: string): string {
  return fileName
    .replace(/\.tsx$/, "")
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
}

/** Names of the values a file exports. Type exports don't count: they vanish at build time. */
function exportedValues(source: string): string[] {
  const declared = [
    ...source.matchAll(
      /^export\s+(?:default\s+)?(?:async\s+)?(?:function\*?|const|let|var|class)\s+([\w$]+)/gm,
    ),
  ].map((match) => match[1] ?? "");
  // Anything we can't name counts as a nameless export, so it fails the check below:
  // `export default <expression>`, and `export { a, b }` lists (with or without `from`).
  const unnamed = [
    ...source.matchAll(/^export\s+default\s+(?!(?:async\s+)?(?:function\*?|class)\s+[\w$])/gm),
    ...source.matchAll(/^export\s+(?!type\b)\*|^export\s+\{/gm),
  ].map(() => "(unnamed export)");
  return [...declared, ...unnamed];
}

describe("components/illustrations", () => {
  it("has pictures to check", () => {
    expect(PICTURES.length).toBeGreaterThan(0);
  });

  it("no file in components/illustrations contains a hex colour, rgb() or an emoji", () => {
    const hits: string[] = [];
    for (const name of SOURCES) {
      readFileSync(join(DIR, name), "utf8")
        .split("\n")
        .forEach((line, i) => {
          const where = `${name}:${i + 1}`;
          if (HEX_COLOUR.test(line)) hits.push(`${where} hex colour`);
          if (COLOUR_FUNCTION.test(line)) hits.push(`${where} colour function`);
          if (EMOJI.test(line)) hits.push(`${where} emoji`);
        });
    }
    expect(hits).toEqual([]);
  });

  it("every .tsx there exports one component named after its file", () => {
    const actual = Object.fromEntries(
      PICTURES.map((name) => [name, exportedValues(readFileSync(join(DIR, name), "utf8"))]),
    );
    const expected = Object.fromEntries(PICTURES.map((name) => [name, [componentNameFor(name)]]));
    expect(actual).toEqual(expected);
  });
});
