import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COPY } from "../content";
import { getV1 } from "../state";
import { LOADER_ASK_AT, LOADER_STEP_MS, Loader, ReviewMarquee } from "./Special";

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
