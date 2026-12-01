import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COPY } from "../content";
import { getV1 } from "../state";
import { Science } from "./Reflections";
import v from "./v1.module.css";

const html = () =>
  renderToStaticMarkup(<Science st={{ ...getV1(), cur: "science" }} next={() => {}} />);

describe("screen 4 · science reflection", () => {
  it("is a dark (blue) reflection that scrolls, with Continue pinned to the bottom", () => {
    const out = html();
    expect(out).toContain(v.dark);
    expect(out).not.toContain(v.sciScreen);
    expect(out).toMatch(new RegExp(`class="[^"]*${v.sciSticky}[^"]*"><button`));
  });

  it("shows a video placeholder at the top until a clip is set", () => {
    expect(COPY.science.video).toBeNull();
    const out = html();
    expect(out).toContain('data-video="placeholder"');
    expect(out.indexOf('data-video="placeholder"')).toBeLessThan(out.indexOf("your best ally"));
  });

  it("quotes Harvard Business Review word for word instead of the old study line", () => {
    expect(COPY.science.body).not.toMatch(/heard\* a pitch/);
    expect(COPY.science.body).toContain("“your best ally may be your own voice.”");
    expect(COPY.science.source).toBe("Schroeder & Epley, Harvard Business Review, 2015");
  });

  it("has no 'Same words' title: the HBR quote is the headline", () => {
    const out = html();
    expect(out).not.toContain("Same words");
    expect(out).toMatch(new RegExp(`<h1 class="${v.sciQuote}">When you want`));
  });

  it("then the quote, its source, then the two-line chart", () => {
    const out = html();
    const C = COPY.science.chart;
    const at = ["your best ally", "Harvard Business Review", C.with, C.without].map((t) =>
      out.indexOf(t),
    );
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
});
