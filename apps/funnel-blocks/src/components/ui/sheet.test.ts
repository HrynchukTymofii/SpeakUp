import { describe, expect, it } from "vitest";
import { inertBehind } from "./Sheet";

/** A stand-in for document: matches the selectors the sheet asks for against a few tagged elements. */
function page() {
  const els = ["app-column", "consent", "other"].map((tag) => ({ tag, attrs: new Set<string>() }));
  const matches = (sel: string, tag: string) =>
    sel
      .split(",")
      .map((x) => x.trim())
      .some(
        (x) =>
          (x === ".app-column" && tag === "app-column") ||
          (x === "[data-consent]" && tag === "consent"),
      );
  const root = {
    querySelectorAll: (sel: string) =>
      els
        .filter((e) => matches(sel, e.tag))
        .map((e) => ({
          setAttribute: (a: string) => e.attrs.add(a),
          removeAttribute: (a: string) => e.attrs.delete(a),
        })),
  };
  const inert = () => els.filter((e) => e.attrs.has("inert")).map((e) => e.tag);
  return { root: root as unknown as ParentNode, inert };
}

describe("sheet", () => {
  // The floating consent card is portalled to <body>, outside .app-column: without this it stays tabbable under
  // the checkout sheet.
  it("makes the page and the consent card inert while open, and restores them on close", () => {
    const p = page();
    const restore = inertBehind(p.root);
    expect(p.inert()).toEqual(["app-column", "consent"]);
    restore();
    expect(p.inert()).toEqual([]);
  });
});
