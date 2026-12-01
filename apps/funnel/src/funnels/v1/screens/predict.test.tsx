import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { fmt } from "@/lib/quiz/logic";
import { COPY } from "../content";
import { planEnd } from "../logic";
import { getV1 } from "../state";
import type { Answers } from "../types";
import { GrowthChart } from "./GrowthChart";
import { Predict } from "./Predict";

const html = (answers: Answers) =>
  renderToStaticMarkup(<Predict st={{ ...getV1(), cur: "predict", answers }} next={() => {}} />);

describe("prediction screen (after minutes)", () => {
  it("predicts the date from the minutes chosen", () => {
    const P = COPY.predict;
    const out = html({ minutes_per_day: "5" });
    expect(out).toContain(P.title);
    expect(out).toContain(fmt(planEnd({ minutes_per_day: "5" })));
    expect(out).toContain(">12 weeks<");
  });

  it("draws Now → New skill, Today → the plan length", () => {
    const out = html({ minutes_per_day: "20" });
    for (const t of [">Now<", ">New skill<", ">Today<", ">4 weeks<"]) expect(out).toContain(t);
  });
});

describe("GrowthChart", () => {
  it("labels the axis with what it's given and tags start and end", () => {
    const out = renderToStaticMarkup(
      <GrowthChart
        tone="plan"
        start="Now"
        end="After 8 weeks"
        axis={["Week 1", "Week 3", "Week 5", "Week 8"]}
      />,
    );
    for (const t of ["Now", "After 8 weeks", "Week 1", "Week 8"]) expect(out).toContain(`>${t}<`);
  });
});
