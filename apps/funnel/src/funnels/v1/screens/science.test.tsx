import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COPY, SCIENCE_QUOTES } from "../content";
import { getV1 } from "../state";
import type { Answers } from "../types";
import { ConfidenceChart, Science } from "./Reflections";
import v from "./v1.module.css";

const html = (answers: Answers = {}) =>
  renderToStaticMarkup(<Science st={{ ...getV1(), cur: "science", answers }} next={() => {}} />);

// React escapes "&" in text; the sources contain it ("Schroeder & Epley").
const text = (t: string) => t.replace(/&/g, "&amp;");

describe("screen 5 · science reflection", () => {
  it("is a dark (blue) reflection with Continue pinned to the bottom", () => {
    const out = html();
    expect(out).toContain(v.dark);
    expect(out).toMatch(new RegExp(`class="[^"]*${v.sciSticky}[^"]*"><button`));
  });

  it("plays the science clip, then the quote", () => {
    expect(COPY.science.video).toBe("/video/science.mp4");
    const out = html({ situation: "interview" });
    expect(out).not.toContain('data-video="placeholder"');
    const clip = out.indexOf(`<video class="${v.sciVideo}" src="/video/science.mp4"`);
    expect(clip).toBeGreaterThan(-1);
    expect(clip).toBeLessThan(out.indexOf(SCIENCE_QUOTES.interview.quote));
  });

  it("shows the line that fits screen 3's situation, with the research behind it", () => {
    const q = SCIENCE_QUOTES.meetings;
    const out = html({ situation: "work" });
    expect(out).toMatch(new RegExp(`<h1 class="${v.sciQuote}">${q.quote}</h1>`));
    // Credited as the research the line is based on, not as words those authors said.
    expect(out).toMatch(
      new RegExp(
        `<p class="${v.sciSource}">${COPY.science.basedOn} (<!-- -->)?${text(q.source)}</p>`,
      ),
    );
    expect(out).not.toContain(SCIENCE_QUOTES.interview.quote);
  });

  it("no longer shows the chart here", () => {
    const out = html();
    expect(out).not.toContain(COPY.science.chart.with);
    expect(out).not.toContain(v.sciChart);
  });

  it("keeps the chart as its own component for later (before the paywall)", () => {
    const out = renderToStaticMarkup(<ConfidenceChart />);
    expect(out).toContain(COPY.science.chart.with);
    expect(out).toContain(COPY.science.chart.without);
  });

  it("sets the quote 40% bigger than the old 22px (31px)", () => {
    const css = readFileSync(join(__dirname, "v1.module.css"), "utf8").split("\r\n").join("\n");
    const at = css.indexOf("\n.sciQuote {");
    expect(css.slice(at, css.indexOf("}", at))).toMatch(/font-size: 31px/);
  });
});
