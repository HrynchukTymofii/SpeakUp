import { describe, expect, it } from "vitest";
import { GOAL_PHRASE, GOAL_READY, PLAN_TOPIC, SCREEN, SECTIONS } from "./content";
import { nextId, planDays, planWeeks } from "./logic";
import type { ScreenId } from "./types";
import { restorable } from "./state";

const off = { voiceCheck: false };

describe("v1 flow", () => {
  it("has no social-proof screen", () => {
    expect(Object.keys(SCREEN)).not.toContain("proof");
  });

  it("runs age → situation → difficulties → science → personality → its reflection → how you sound", () => {
    const path = [
      "age",
      "situation",
      "difficulties",
      "science",
      "personality",
      "personality_fit",
      "q_write",
    ];
    for (let i = 0; i < path.length - 1; i++)
      expect(nextId(path[i] as ScreenId, {}, off)).toBe(path[i + 1]);
  });

  it("asks extrovert, introvert or both", () => {
    expect(SCREEN.personality.opts!.map((o) => o.v)).toEqual(["extrovert", "introvert", "both"]);
  });

  it("names the first chapter Profile", () => {
    expect(SECTIONS[1]).toBe("Profile");
  });
});

describe("restorable", () => {
  const saved = { cur: "difficulties", hist: ["hero", "age", "situation"] } as const;

  it("keeps saved progress whose screens all still exist", () => {
    expect(restorable(saved)).toBe(true);
  });

  it("drops saved progress on, or passing through, a screen that was removed", () => {
    expect(restorable({ cur: "proof", hist: ["hero", "age"] })).toBe(false);
    expect(restorable({ cur: "science", hist: ["hero", "age", "proof"] })).toBe(false);
    // Runs saved on the old screens 3–4 (weak spots, main goal) start over.
    expect(restorable({ cur: "goal", hist: ["hero", "age", "weak"] })).toBe(false);
  });
});

describe("screens 3–4: last difficult situation, then what was hard", () => {
  it("asks for the situation as one pick", () => {
    const d = SCREEN.situation;
    expect(d).toMatchObject({ kind: "single", key: "situation", title: "What was the situation?" });
    expect(d.lead).toBe("Think about the last time speaking didn’t go as you wanted.");
    expect(d.opts!.map((o) => o.t)).toEqual([
      "At work or in a meeting",
      "During a presentation",
      "In a job interview",
      "Talking to someone new",
      "In a casual conversation",
      "Speaking English",
      "Other situations",
    ]);
  });

  it("asks what was difficult, select all that apply", () => {
    const d = SCREEN.difficulties;
    expect(d).toMatchObject({
      kind: "multi",
      key: "difficulties",
      title: "What exactly was difficult for you?",
      sub: "Select all that apply",
    });
    expect(d.opts!.map((o) => o.t)).toEqual([
      "Finding the right words",
      "Speaking too fast",
      "Losing my train of thought",
      "Pronunciation & accent",
      "Expressing ideas clearly",
      "Feeling nervous",
      "Responding quickly",
      "Speaking fluently",
    ]);
  });

  it("has no old weak-spots or main-goal screen", () => {
    expect(Object.keys(SCREEN)).not.toContain("weak");
    expect(Object.keys(SCREEN)).not.toContain("goal");
  });

  it("names the plan after the situation, and every situation but 'other' has a topic", () => {
    for (const o of SCREEN.situation.opts!.filter((x) => x.v !== "other")) {
      expect(PLAN_TOPIC[o.v], o.v).toBeTruthy();
      expect(GOAL_PHRASE[o.v], o.v).toBeTruthy();
      expect(GOAL_READY[o.v], o.v).toBeTruthy();
    }
  });
});

describe("big-moment screens", () => {
  it("are gone: no 'big moment', 'When is it?' or calendar screen", () => {
    for (const id of ["moment", "when", "enough_time"])
      expect(Object.keys(SCREEN)).not.toContain(id);
  });

  it("so the last how-others-hear-you screen leads straight to the voice goal", () => {
    expect(nextId("voice_perception", {}, off)).toBe("voice_goal");
  });

  it("and runs saved on those screens start over", () => {
    expect(restorable({ cur: "when", hist: ["hero", "age"] })).toBe(false);
  });
});

describe("end of the funnel (owner's order, 2026-12-01)", () => {
  it("runs voice goal → great speaker → learn-from-the-best → minutes → prediction → loader → email → plan → commit → paywall", () => {
    const path = [
      "voice_goal",
      "great_speaker",
      "leader_line",
      "minutes",
      "predict",
      "loader",
      "email",
      "plan",
      "commit",
      "paywall",
    ];
    for (let i = 0; i < path.length - 1; i++)
      expect(nextId(path[i] as ScreenId, {}, off)).toBe(path[i + 1]);
  });

  it("drops the separate profile screen (it lives on the plan screen now)", () => {
    expect(Object.keys(SCREEN)).not.toContain("profile");
  });

  it("has no leaders pick (owner, 2026-12-02); learn-from-the-best stays in 'Your plan'", () => {
    expect(Object.keys(SCREEN)).not.toContain("leaders");
    expect(SCREEN.leader_line.section).toBe(4);
  });

  it("asks what makes a great speaker in place of the leaders (owner, 2026-12-02), select all", () => {
    const d = SCREEN.great_speaker;
    expect(d).toMatchObject({
      kind: "multi",
      key: "great_speaker",
      section: 4,
      title: "What makes someone a great speaker?",
    });
    expect(d.opts!.map((o) => o.t)).toEqual([
      "Confidence",
      "Clear communication",
      "Powerful storytelling",
      "Persuasive arguments",
      "The ability to inspire others",
    ]);
    for (const o of d.opts!) expect(o.img, o.v).toBeTruthy();
  });

  it("starts over runs saved on the removed leaders or own-voice screens", () => {
    expect(restorable({ cur: "leaders", hist: ["hero", "age"] })).toBe(false);
    expect(restorable({ cur: "group", hist: ["hero", "own_voice"] })).toBe(false);
  });
});

describe("plan length follows daily minutes", () => {
  it.each([
    ["5", 12],
    ["10", 8],
    ["15", 6],
    ["20", 4],
  ])("%s min a day → %i weeks", (minutes_per_day, weeks) => {
    expect(planWeeks({ minutes_per_day })).toBe(weeks);
    expect(planDays({ minutes_per_day })).toBe(weeks * 7);
  });

  it("defaults to 8 weeks without an answer", () => {
    expect(planWeeks({})).toBe(8);
  });
});
