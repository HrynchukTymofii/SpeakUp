import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { QuoteMarks } from "./Icon";

/** The "Is this you?" quote marks take their colour from a token, so v2's lime theme can re-colour them. */
describe("QuoteMarks", () => {
  it("paints with --quote-mark, falling back to Cobalt Glow's blue (v1 unchanged)", () => {
    expect(renderToStaticMarkup(<QuoteMarks />)).toContain('fill="var(--quote-mark, #1F4FD8)"');
  });

  it("is re-coloured by the lime theme (v2)", () => {
    const css = readFileSync(join(__dirname, "../../styles/theme-lime.css"), "utf8");
    const block = css.match(/html\.theme-lime\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(block).toMatch(/--quote-mark:\s*#[0-9a-fA-F]{6};/);
    expect(block).not.toMatch(/--quote-mark:\s*#1F4FD8/i);
  });

  it("is green in v2, the same green as the answers' check mark (owner)", () => {
    const tokens = readFileSync(join(__dirname, "../../styles/tokens.css"), "utf8");
    const good = tokens.match(/--good:\s*(#[0-9a-fA-F]{6});/)?.[1];
    expect(good).toBeDefined();
    const css = readFileSync(join(__dirname, "../../styles/theme-lime.css"), "utf8");
    expect(css).toMatch(new RegExp(`--quote-mark:\\s*${good};`, "i"));
  });
});
