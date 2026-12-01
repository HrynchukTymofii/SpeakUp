import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COPY } from "../content";
import { getV1 } from "../state";
import { QuietCost } from "./Reflections";
import v from "./v1.module.css";

const html = () =>
  renderToStaticMarkup(
    <QuietCost
      st={{ ...getV1(), cur: "quiet_cost", answers: { quiet_count: "4-10" } }}
      next={() => {}}
    />,
  );

describe("cost of staying quiet: picture on top (owner, 1.12.2026)", () => {
  it("opens with the picture, then the count and its line", () => {
    const out = html();
    const at = [`src="${COPY.quietCost.art}"`, v.costNum, COPY.quietCost.title].map((t) =>
      out.indexOf(t),
    );
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("shows the owner's man thinking under a cloud of ideas", () => {
    expect(COPY.quietCost.art).toBe("/img/scenes/quiet-ideas.webp?v=1");
  });
});
