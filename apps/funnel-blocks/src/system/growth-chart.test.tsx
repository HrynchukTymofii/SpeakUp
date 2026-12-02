import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GrowthChart } from "./GrowthChart";
import g from "./GrowthChart.module.css";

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
    expect(out).toContain(g.plan);
  });

  it("draws the predict tone blue to gold, from tokens only", () => {
    const out = renderToStaticMarkup(
      <GrowthChart
        tone="predict"
        start="Today"
        end="New skill"
        axis={["Today"]}
        caption="Your voice"
      />,
    );
    expect(out).toContain('stop-color="var(--cobalt)"');
    expect(out).toContain('stop-color="var(--chart-gold)"');
    expect(out).toContain(">Your voice</figcaption>");
  });
});
