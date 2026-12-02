import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COPY } from "../content";
import { getV1 } from "../state";
import {
  LOADER_ASK_AT,
  LOADER_STEP_MS,
  Loader,
  MicroQuestionBody,
  ReviewMarquee,
  stepScale,
} from "./Special";
import { loaderCurve } from "../logic";
import v from "./v1.module.css";

describe("loader", () => {
  it("runs 50% slower again (3.03s → 4.55s a step, owner 2026-12-02)", () => {
    expect(LOADER_STEP_MS).toBe(4550);
  });

  it("asks its three questions at 63%, 48% and 54% of their steps (owner, 2026-12-02)", () => {
    expect(LOADER_ASK_AT).toEqual([0.63, 0.48, 0.54]);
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

  it("is a different shape each run", () => {
    const a = loaderCurve(seq([0.9, 0.1, 0.6, 0.2, 0.95, 0.3]));
    const b = loaderCurve(seq([0.1, 0.9, 0.2, 0.8, 0.3, 0.7]));
    const gap = Math.max(
      ...[0.1, 0.2, 0.3, 0.4, 0.6, 0.7, 0.8, 0.9].map((x) => Math.abs(a(x) - b(x))),
    );
    expect(gap).toBeGreaterThan(0.01);
  });
});

describe("smooth loader progress (owner: smooth, sometimes slower, sometimes faster)", () => {
  const rates = (f: (x: number) => number, h = 0.002) => {
    const r: number[] = [];
    for (let x = 0; x + h <= 1 + 1e-9; x += h) r.push((f(Math.min(1, x + h)) - f(x)) / h);
    return r;
  };

  it("changes speed gradually: no jump in pace from one frame to the next", () => {
    for (let run = 0; run < 50; run++) {
      const r = rates(loaderCurve(Math.random));
      const jumps = r.slice(1).map((v, i) => Math.abs(v - r[i]));
      expect(Math.max(...jumps)).toBeLessThan(0.05);
    }
  });

  it("still has slower and faster stretches, within a calm range", () => {
    for (let run = 0; run < 50; run++) {
      const r = rates(loaderCurve(Math.random), 0.01);
      expect(Math.max(...r) / Math.min(...r)).toBeLessThan(6);
    }
    const vals = [0.95, 0.05, 0.9, 0.1, 0.95, 0.05];
    let i = 0;
    const uneven = rates(
      loaderCurve(() => vals[i++ % vals.length]),
      0.01,
    );
    expect(Math.max(...uneven) / Math.min(...uneven)).toBeGreaterThan(1.8);
  });

  it("fills each step's bar from the exact progress, not whole percents", () => {
    expect(stepScale(0, 0, 0.4567)).toBe(0.4567);
    expect(stepScale(0, 1, 0.2)).toBe(1);
    expect(stepScale(2, 1, 0.2)).toBe(0);
  });
});
