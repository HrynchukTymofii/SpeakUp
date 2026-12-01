import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COPY, LEADERS, SCREEN } from "../content";
import { getV1 } from "../state";
import { Leaders } from "./Questions";

const html = () =>
  renderToStaticMarkup(<Leaders st={{ ...getV1(), cur: "leaders" }} next={() => {}} />);

describe("leaders screen", () => {
  it("is a single choice: one radio per leader, no Continue button", () => {
    const out = html();
    expect(out).toMatch(/role="radiogroup"/);
    expect(out.match(/role="radio"/g)).toHaveLength(LEADERS.length);
    expect(out).not.toMatch(/role="checkbox"/);
    expect(out).not.toContain(`>${COPY.continue}<`);
  });

  it("asks for one leader", () => {
    expect(SCREEN.leaders.title).toBe("Which of these leaders inspires you most?");
  });
});
