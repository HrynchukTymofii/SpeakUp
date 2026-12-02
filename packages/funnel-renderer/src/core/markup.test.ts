import { describe, expect, it } from "vitest";
import { parseInline, type InlineNode } from "./markup";

const text = (value: string): InlineNode => ({ kind: "text", text: value });

describe("parseInline", () => {
  it("reads **bold**, *accent* and [links](/path)", () => {
    expect(parseInline("Be **bold**, *bright* and [read](/legal/terms#refunds).")).toEqual([
      text("Be "),
      { kind: "bold", children: [text("bold")] },
      text(", "),
      { kind: "accent", children: [text("bright")] },
      text(" and "),
      { kind: "link", href: "/legal/terms#refunds", children: [text("read")] },
      text("."),
    ]);
  });

  it("finds links first, then bold, then accent", () => {
    expect(parseInline("[**Terms**](/terms) and ***both***")).toEqual([
      { kind: "link", href: "/terms", children: [{ kind: "bold", children: [text("Terms")] }] },
      text(" and "),
      { kind: "bold", children: [{ kind: "accent", children: [text("both")] }] },
    ]);
  });

  it("only exact-form site links become links — javascript:, https://, //host, /\\host, spaces stay text", () => {
    for (const source of [
      "[x](javascript:alert(1))",
      "[x](https://evil.example)",
      "[x](//evil.example)",
      "[x](/\\evil.example)",
      "[x](/legal terms)",
      "[x] (/terms)",
      "<a href='/terms'>x</a>",
      "https://evil.example",
    ]) {
      const nodes = parseInline(source);
      expect(
        nodes.some((node) => node.kind === "link"),
        source,
      ).toBe(false);
      expect(nodes.map((node) => (node.kind === "text" ? node.text : "")).join(""), source).toBe(
        source,
      );
    }
  });

  it("keeps placeholders whole, even with markup in their fallback", () => {
    expect(parseInline("For *you*, {{q:goal|*your* goal}}")).toEqual([
      text("For "),
      { kind: "accent", children: [text("you")] },
      text(", {{q:goal|*your* goal}}"),
    ]);
  });

  it("leaves links as text where links aren't allowed", () => {
    expect(parseInline("[x](/terms)", { links: false })).toEqual([text("[x](/terms)")]);
  });

  it("leaves an unclosed marker as text", () => {
    expect(parseInline("5 * 3 = **15")).toEqual([text("5 * 3 = **15")]);
  });
});
