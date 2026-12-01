import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COPY, LEADERS } from "../content";
import { getV1 } from "../state";
import type { Answers } from "../types";
import { LeaderLine } from "./Reflections";
import v from "./v1.module.css";

const html = (answers: Answers) =>
  renderToStaticMarkup(
    <LeaderLine st={{ ...getV1(), cur: "leader_line", answers }} next={() => {}} />,
  );

describe("learn-from-the-best reflection (after leaders)", () => {
  it("is a light screen: title, then the video, then the leader's line", () => {
    const L = COPY.leaderLine;
    const jobs = LEADERS.find((l) => l.v === "jobs")!;
    const out = html({ role_models: ["jobs"] });
    expect(out).not.toContain(v.dark);
    expect(L.video).toBe("/video/leader.mp4");
    expect(out).not.toContain('data-video="placeholder"');
    const at = [L.title, `src="${L.video}"`, jobs.name, jobs.line].map((t) =>
      out.indexOf(t.replace(/’/g, "’")),
    );
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("falls back to a general line without a pick", () => {
    expect(html({})).toContain(COPY.leaderLine.fallback);
  });
});
