import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COPY } from "../content";
import { getV1 } from "../state";
import { Science } from "./Reflections";
import v from "./v1.module.css";

const html = () =>
  renderToStaticMarkup(<Science st={{ ...getV1(), cur: "science" }} next={() => {}} />);

describe("screen 4 · science reflection", () => {
  it("is a dark (blue) reflection screen that fits one viewport", () => {
    const out = html();
    expect(out).toContain(v.dark);
    expect(out).toContain(v.sciScreen);
  });

  it("shows a video placeholder at the top until a clip is set", () => {
    expect(COPY.science.video).toBeNull();
    const out = html();
    expect(out).toContain('data-video="placeholder"');
    expect(out.indexOf('data-video="placeholder"')).toBeLessThan(out.indexOf(COPY.science.title));
  });

  it("cites the finding to Harvard Business Review instead of 'In a study'", () => {
    expect(COPY.science.body).not.toMatch(/In a study/);
    expect(COPY.science.source).toContain("Harvard Business Review");
    expect("hbr" in COPY.science).toBe(false);
  });

  it("then the text, then the two-line chart", () => {
    const out = html();
    const C = COPY.science.chart;
    const at = [COPY.science.title, COPY.science.source, C.with, C.without].map((t) =>
      out.indexOf(t),
    );
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
});
