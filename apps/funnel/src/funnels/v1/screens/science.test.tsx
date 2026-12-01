import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COPY } from "../content";
import { getV1 } from "../state";
import { Science } from "./Reflections";

const html = () =>
  renderToStaticMarkup(<Science st={{ ...getV1(), cur: "science" }} next={() => {}} />);

describe("screen 4 · science reflection", () => {
  it("shows a video placeholder at the top until a clip is set", () => {
    expect(COPY.science.video).toBeNull();
    const out = html();
    expect(out).toContain('data-video="placeholder"');
    expect(out.indexOf('data-video="placeholder"')).toBeLessThan(out.indexOf(COPY.science.title));
  });

  it("then the text, then the two-line chart, then the Harvard Business Review note", () => {
    const out = html();
    const C = COPY.science.chart;
    const order = [COPY.science.title, C.with, C.without, C.caption, COPY.science.hbr.name];
    const at = order.map((t) => out.indexOf(t));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("no longer has the read-it / heard-it cards", () => {
    expect(html()).not.toMatch(/Read it|Heard it/);
  });
});
