import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COPY } from "../content";
import { getV1 } from "../state";
import { LeaderLine } from "./Reflections";
import v from "./v1.module.css";

const html = () =>
  renderToStaticMarkup(<LeaderLine st={{ ...getV1(), cur: "leader_line" }} next={() => {}} />);

describe("learn-from-the-best reflection (owner, 2026-12-02)", () => {
  it("is a navy reflection screen, not a light one", () => {
    expect(html()).toContain(v.dark);
  });

  it("says to follow the rules of the top performers, in 12 words or fewer", () => {
    const L = COPY.leaderLine;
    expect(L.title).toBe("To become the best, follow the rules of your field’s top performers");
    expect(L.title.split(" ").length).toBeLessThanOrEqual(12);
  });

  it("shows the title, then the video, then the line; no leader names", () => {
    const L = COPY.leaderLine;
    const out = html();
    expect(L.video).toBe("/video/leader.mp4");
    const at = [L.title, `src="${L.video}"`, L.body].map((t) => out.indexOf(t));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(out).not.toMatch(/Jobs|Obama/);
  });
});
