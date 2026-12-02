import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COPY } from "../content";
import { getV1 } from "../state";
import { LOADER_ASK_AT, LOADER_STEP_MS, Loader, MicroQuestionBody, ReviewMarquee } from "./Special";
import { loaderCurve } from "../logic";
import v from "./v1.module.css";

describe("loader", () => {
  it("runs at 60% of its earlier speed (1.82s → 3.03s a step, owner 2026-12-02) and asks at 53%", () => {
    expect(LOADER_STEP_MS).toBe(Math.round(1820 / 0.6));
    expect(LOADER_ASK_AT).toBe(0.53);
  });

  it("starts with only the first step showing; the others appear in turn", () => {
    const out = renderToStaticMarkup(<Loader st={{ ...getV1(), cur: "loader" }} next={() => {}} />);
    expect(out).toContain(COPY.loader.steps[0]);
    expect(out).not.toContain(COPY.loader.stepNoMoment);
  });

  it("asks 'to improve your recommendations', not 'quick question'", () => {
    expect(COPY.loader.quick).toBe("To improve your recommendations, please specify");
  });
});

describe("review marquee", () => {
  it("loops the reviews (each twice, for a seamless scroll)", () => {
    const out = renderToStaticMarkup(<ReviewMarquee show />);
    for (const [text] of COPY.loader.reviews) expect(out.split(text).length - 1, text).toBe(2);
    expect(COPY.loader.reviews.length).toBeGreaterThanOrEqual(5);
  });

  it("is hidden where draft reviews must not show (production)", () => {
    expect(renderToStaticMarkup(<ReviewMarquee show={false} />)).toBe("");
  });
});

describe("loader question sheet", () => {
  const render = (options: string[]) =>
    renderToStaticMarkup(<MicroQuestionBody q="Q?" options={options} onPick={() => {}} />);

  it("stacks three answers in a column (the replay question)", () => {
    expect(render(["Often", "Sometimes", "Rarely"])).toContain(v.microCol);
  });

  it("gives yes / no answers taller buttons", () => {
    const out = render(["Yes", "No"]);
    expect(out).toContain(v.microBig);
    expect(out).not.toContain(v.microCol);
  });

  it("heads the sheet with a small grey hint, not the blue label", () => {
    const out = render(["Yes", "No"]);
    expect(out).toContain(`<span class="${v.microHint}">${COPY.loader.quick}</span>`);
  });
});

describe("loader: reviews instead of the research card (owner, 1.12.2026)", () => {
  it("drops the 'From the research' card", () => {
    const out = renderToStaticMarkup(<Loader st={{ ...getV1(), cur: "loader" }} next={() => {}} />);
    expect(out).not.toContain("From the research");
    expect("research" in COPY.loader).toBe(false);
  });

  it("puts a heading over the marquee", () => {
    expect(renderToStaticMarkup(<ReviewMarquee show />)).toContain(COPY.loader.reviewsTitle);
  });
});

describe("loader polish (owner, 2026-12-02)", () => {
  it("shows plain five gold stars on each review, not Trustpilot-style boxes", () => {
    const out = renderToStaticMarkup(<ReviewMarquee show />);
    expect(readFileSync(join(__dirname, "v1.module.css"), "utf8")).not.toContain(".starBox");
    const cards = COPY.loader.reviews.length * 2;
    expect(out.split(`class="${v.stars}"`).length - 1).toBe(cards);
    expect(out).toContain("★★★★★");
    expect(out).not.toMatch(/trustpilot/i);
  });

  it("puts the green check and red cross on Yes / No, like the other yes / no screens", () => {
    const out = renderToStaticMarkup(
      <MicroQuestionBody q="Q?" options={["Yes", "No"]} onPick={() => {}} />,
    );
    expect([...out.matchAll(/data-icon="(\w+)"/g)].map((m) => m[1])).toEqual(["check", "close"]);
    // Three-answer questions keep plain words.
    const three = renderToStaticMarkup(
      <MicroQuestionBody q="Q?" options={["Often", "Sometimes", "Rarely"]} onPick={() => {}} />,
    );
    expect(three).not.toContain("data-icon");
  });
});

describe("uneven loader progress", () => {
  const seq = (vals: number[]) => {
    let i = 0;
    return () => vals[i++ % vals.length];
  };

  it("runs from 0 to 1 and never goes backwards", () => {
    const f = loaderCurve(Math.random);
    expect(f(0)).toBe(0);
    expect(f(1)).toBe(1);
    let prev = 0;
    for (let x = 0; x <= 1.0001; x += 0.01) {
      const y = f(Math.min(1, x));
      expect(y).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = y;
    }
  });

  it("moves at an uneven rate: bursts and slow stretches, not a straight line", () => {
    const f = loaderCurve(seq([0.9, 0.1, 0.6, 0.2, 0.95, 0.3]));
    const rates = [0, 0.2, 0.4, 0.6, 0.8].map((x) => f(x + 0.2) - f(x));
    expect(Math.max(...rates) / Math.min(...rates)).toBeGreaterThan(2);
  });

  it("is a different shape each run", () => {
    const a = loaderCurve(seq([0.9, 0.1, 0.6, 0.2, 0.95, 0.3]));
    const b = loaderCurve(seq([0.1, 0.9, 0.2, 0.8, 0.3, 0.7]));
    expect(a(0.5)).not.toBeCloseTo(b(0.5), 2);
  });
});
