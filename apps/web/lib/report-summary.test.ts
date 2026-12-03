import type { AttemptResult, Feedback } from "@speakup/shared";
import { describe, expect, it } from "vitest";
import { firstSentence, primaryAction, summarizeReport } from "./report-summary";

const feedback = (over: Partial<Feedback> = {}): Feedback => ({
  overallScore: 72,
  summary:
    "You kept a steady pace of 148 words per minute. A few filler words crept in near the end. Your pauses landed well.",
  strengths: ["Steady pace throughout", "Clear opening line"],
  issues: [
    {
      category: "fillers",
      severity: "medium",
      evidence: "You said “um” 6 times.",
      tip: "Pause silently instead.",
    },
    {
      category: "voice",
      severity: "low",
      evidence: "Your pitch stayed flat in the middle.",
      tip: "Stress one word per sentence.",
    },
  ],
  nextStep: "Record it again and replace every “um” with a pause.",
  ...over,
});

const result = (
  over: Partial<Feedback> = {},
): Pick<AttemptResult, "overallScore" | "feedback"> => ({
  overallScore: 72,
  feedback: feedback(over),
});

describe("summarizeReport", () => {
  it("takes the first sentence of a long summary", () => {
    const summary = summarizeReport(result());
    expect(summary.score).toBe(72);
    expect(summary.sentence).toBe("You kept a steady pace of 148 words per minute.");
    expect(summary.strength).toBe("Steady pace throughout");
  });

  it("top issue is the first issue, null when there are none", () => {
    expect(summarizeReport(result()).topIssue?.category).toBe("fillers");
    expect(summarizeReport(result({ issues: [] })).topIssue).toBeNull();
  });
});

describe("firstSentence", () => {
  it("keeps a one-sentence summary whole, with or without a full stop", () => {
    expect(firstSentence("A clear, calm take.")).toBe("A clear, calm take.");
    expect(firstSentence("  A clear, calm take  ")).toBe("A clear, calm take");
  });

  it("does not cut at a decimal point", () => {
    expect(firstSentence("You used 2.5 fillers per minute. That is fine.")).toBe(
      "You used 2.5 fillers per minute.",
    );
  });

  it("keeps a closing quote with its sentence and stops at ! or ?", () => {
    expect(firstSentence("You opened with “Good morning.” Then you sped up.")).toBe(
      "You opened with “Good morning.”",
    );
    expect(firstSentence("Great energy! The middle dragged.")).toBe("Great energy!");
  });
});

describe("primaryAction", () => {
  const lesson = { href: "/app/lessons/cut-the-filler", title: "Cut the filler" };

  it("continues the flow the recording came from when there is one", () => {
    expect(
      primaryAction({ next: "/app/lessons/find-your-pace?step=2", nextLesson: lesson }),
    ).toEqual({ href: "/app/lessons/find-your-pace?step=2", label: "Continue lesson" });
    expect(primaryAction({ next: "/app/practice/one-minute" }).label).toBe("Next topic");
    expect(primaryAction({ next: "/app/challenges" }).label).toBe("Continue");
  });

  it("otherwise offers the lesson that fixes the top problem", () => {
    expect(primaryAction({ nextLesson: lesson })).toEqual({
      href: "/app/lessons/cut-the-filler",
      label: "Fix it: Cut the filler",
    });
  });

  it("falls back to the app when there is nothing to continue or fix", () => {
    expect(primaryAction({})).toEqual({ href: "/app", label: "Back to the app" });
  });
});
