import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COPY } from "../content";
import { getV1 } from "../state";
import { LOADER_ASK_AT, LOADER_STEP_MS, Loader, MicroQuestionBody, ReviewMarquee } from "./Special";
import v from "./v1.module.css";

describe("loader", () => {
  it("runs 40% slower than before (1.3s → 1.82s a step) and asks at 53%", () => {
    expect(LOADER_STEP_MS).toBe(1820);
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

  it("gives each review five star boxes and a heading over the marquee", () => {
    const out = renderToStaticMarkup(<ReviewMarquee show />);
    expect(out).toContain(COPY.loader.reviewsTitle);
    const cards = COPY.loader.reviews.length * 2;
    expect(out.split(`class="${v.starBox}"`).length - 1).toBe(cards * 5);
  });
});
