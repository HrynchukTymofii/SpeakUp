import { describe, expect, it } from "vitest";
import { daysUntil, fillText, reflectionNumbers } from "./personalize";
import { contextOf } from "./engine";
import type { FunnelContext, FunnelGraph } from "./types";

const ctx = (questionAnswers: FunnelContext["questionAnswers"]): FunnelContext => ({
  answers: {},
  questionAnswers,
  topIssues: [],
  labels: { age: { "25-34": "25–34" }, voice: { quiet: "Quiet", fast: "Fast" } },
});

describe("fillText", () => {
  it("fills any question's answer by its label, with a fallback", () => {
    expect(fillText("People aged {{q:age}}", ctx({ age: "25-34" }))).toBe("People aged 25–34");
    expect(fillText("Hi {{q:age|friend}}", ctx({}))).toBe("Hi friend");
    expect(fillText("{{q:voice}}", ctx({ voice: ["quiet", "fast"] }))).toBe("Quiet, Fast");
  });

  it("fills the computed numbers", () => {
    expect(fillText("{{count}} times in {{days}} days", ctx({}), { count: 84, days: 14 })).toBe(
      "84 times in 14 days",
    );
  });
});

describe("reflectionNumbers", () => {
  const today = new Date(2026, 10, 30);

  it("counts a numbered answer times the multiplier", () => {
    const counter = { answer: "quiet", values: { "4-10": 7 }, times: 12 };
    expect(reflectionNumbers({ counter }, ctx({ quiet: "4-10" }), today).count).toBe(84);
    expect(reflectionNumbers({ counter }, ctx({}), today).count).toBe(0);
  });

  it("days: a picked date first, else the option's preset, else the fallback", () => {
    const calendar = { answer: "when", days: { week: 7 }, fallbackDays: 28 };
    expect(
      reflectionNumbers({ calendar }, ctx({ when: "date", "when-date": "2026-12-14" }), today).days,
    ).toBe(14);
    expect(reflectionNumbers({ calendar }, ctx({ when: "week" }), today).days).toBe(7);
    expect(reflectionNumbers({ calendar }, ctx({}), today).days).toBe(28);
  });

  it("daysUntil never goes below 1", () => {
    expect(daysUntil("2026-11-30", today)).toBe(1);
    expect(daysUntil("not a date", today)).toBeNull();
  });
});

describe("labels for {{q:…}}", () => {
  it("names a profile's archetype, not its id", () => {
    const graph = {
      version: 2,
      start: "p",
      nodes: {
        p: {
          template: "profile",
          content: {
            question: { key: "archetype" },
            archetypes: [
              {
                id: "rusher",
                name: "The Rusher",
                tagline: "t",
                habits: ["h"],
                signs: [{ answer: "a", values: ["x"] }],
              },
              {
                id: "mumbler",
                name: "The Mumbler",
                tagline: "t",
                habits: ["h"],
                signs: [{ answer: "a", values: ["y"] }],
              },
            ],
          },
        },
      },
      edges: [],
    } as unknown as FunnelGraph;
    const ctx = contextOf(graph, { answers: { archetype: "rusher" }, topIssues: [] });
    expect(fillText("You're {{q:archetype}}", ctx)).toBe("You're The Rusher");
  });
});
