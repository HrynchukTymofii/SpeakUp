import { describe, expect, it } from "vitest";
import { DARK_PAGE, paintPage, timerShown } from "./page";

/** Just the bits of `document` paintPage touches. */
function fakeDoc() {
  const classes = new Set<string>();
  const meta = { content: "#F5F5F4", setAttribute: (_: string, v: string) => (meta.content = v) };
  return {
    classes,
    meta,
    documentElement: {
      classList: { toggle: (c: string, on: boolean) => (on ? classes.add(c) : classes.delete(c)) },
    },
    querySelector: (sel: string) => (sel === 'meta[name="theme-color"]' ? meta : null),
  };
}

describe("paintPage", () => {
  it("makes the whole window dark for a dark screen, and light again after", () => {
    const doc = fakeDoc();
    paintPage(doc, true);
    expect(doc.classes.has(DARK_PAGE)).toBe(true);
    expect(doc.meta.content).toBe("#0F1B3D");
    paintPage(doc, false);
    expect(doc.classes.has(DARK_PAGE)).toBe(false);
    expect(doc.meta.content).toBe("#F5F5F4");
  });
});

describe("paintPage in a themed funnel", () => {
  it("colours the browser bar with the theme's own navy and background (v2 variants)", () => {
    const doc = {
      ...fakeDoc(),
      defaultView: {
        getComputedStyle: () => ({
          getPropertyValue: (name: string) =>
            ({ "--navy": " #2e1f8f", "--bg": " #f7f7f8" })[name] ?? "",
        }),
      },
    };
    paintPage(doc, true);
    expect(doc.meta.content).toBe("#2e1f8f");
    paintPage(doc, false);
    expect(doc.meta.content).toBe("#f7f7f8");
  });
});

describe("timerShown", () => {
  it("hides the paywall timer at the top and shows it once the visitor scrolls", () => {
    expect(timerShown(0)).toBe(false);
    expect(timerShown(4)).toBe(false);
    expect(timerShown(24)).toBe(true);
    expect(timerShown(2000)).toBe(true);
  });
});
