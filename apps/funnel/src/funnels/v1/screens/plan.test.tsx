import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ARCHETYPES, COPY } from "../content";
import { archetype, planFacts, planWeekBlocks } from "../logic";
import { getV1 } from "../state";
import type { Answers } from "../types";
import { PlanReady } from "./Special";

const ANSWERS: Answers = {
  gender: "man",
  situation: "work",
  difficulties: ["fast", "nervous", "words"],
  personality: "both",
  role_models: ["jobs"],
  voice_goal: ["calm", "clear"],
  minutes_per_day: "10",
};
const html = (answers: Answers = ANSWERS) =>
  renderToStaticMarkup(<PlanReady st={{ ...getV1(), cur: "plan", answers }} next={() => {}} />);

describe("personal plan screen", () => {
  it("opens with the title, then the confidence chart: Now → After 8 weeks", () => {
    const out = html();
    const P = COPY.plan;
    const at = [P.title, P.chartCaption, ">Now<", ">After 8 weeks<", ">Week 1<", ">Week 8<"].map(
      (t) => out.indexOf(t),
    );
    expect(at.every((i) => i >= 0)).toBe(true);
    expect(at[0]).toBeLessThan(at[1]);
  });

  it("splits the plan into four week cards", () => {
    expect(planWeekBlocks(56)).toEqual(["Weeks 1–2", "Weeks 3–4", "Weeks 5–6", "Weeks 7–8"]);
    expect(planWeekBlocks(28)).toEqual(["Week 1", "Week 2", "Week 3", "Week 4"]);
    const out = html();
    for (const b of COPY.plan.blocks) expect(out).toContain(b.replace(/“|”/g, (q) => q));
  });

  it("then shows the profile card and a grid of what the visitor told us", () => {
    const out = html();
    expect(out).toContain(ARCHETYPES[archetype(ANSWERS)].name);
    expect(planFacts(ANSWERS)).toEqual([
      ["Situation", "At work or in a meeting"],
      ["Hardest part", "Speaking too fast · Feeling nervous"],
      ["Personality", "A bit of both"],
      ["Inspired by", "Steve Jobs"],
      ["Goal voice", "Calm & Clear"],
      ["Daily practice", "10 min a day"],
    ]);
    for (const [k, val] of planFacts(ANSWERS)) {
      expect(out).toContain(`>${k}<`);
      expect(out).toContain(`>${val.replace(/&/g, "&amp;")}<`);
    }
  });

  it("only lists what was answered", () => {
    expect(planFacts({ minutes_per_day: "5" })).toEqual([["Daily practice", "5 min a day"]]);
  });

  it("drops the placeholder rating strip", () => {
    expect(html()).not.toContain("[4.7]");
  });
});
