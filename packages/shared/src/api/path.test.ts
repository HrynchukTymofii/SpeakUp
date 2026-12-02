import { describe, expect, it } from "vitest";
import { PathQuerySchema, PathResponseSchema, UpdateDailyGoalBodySchema } from "./path.js";

describe("UpdateDailyGoalBodySchema", () => {
  it("the goal body accepts 5/10/15, rejects 7 and unknown fields", () => {
    for (const minutes of [5, 10, 15]) {
      expect(UpdateDailyGoalBodySchema.parse({ minutes })).toEqual({ minutes });
    }
    expect(() => UpdateDailyGoalBodySchema.parse({ minutes: 7 })).toThrow();
    expect(() => UpdateDailyGoalBodySchema.parse({ minutes: "10" })).toThrow();
    expect(() => UpdateDailyGoalBodySchema.parse({})).toThrow();
    expect(() =>
      UpdateDailyGoalBodySchema.parse({ minutes: 10, userId: "someone-else" }),
    ).toThrow();
  });
});

describe("PathQuerySchema", () => {
  it("takes an optional time zone of at most 64 characters", () => {
    expect(PathQuerySchema.parse({})).toEqual({});
    expect(PathQuerySchema.parse({ tz: "Europe/Kyiv" })).toEqual({ tz: "Europe/Kyiv" });
    expect(() => PathQuerySchema.parse({ tz: "x".repeat(65) })).toThrow();
  });
});

describe("PathResponseSchema", () => {
  const response = {
    dailyGoal: { minutes: 10, chosen: false },
    today: { minutes: 6, goalMet: false },
    streakDays: 3,
    completedExerciseSlugs: ["breathe-low-read", "big-introduce-yourself-take"],
    bigExercises: [
      {
        unit: 1,
        exerciseSlug: "big-introduce-yourself-take",
        passed: true,
        tries: 2,
        best: { attemptId: "att_1", score: 72, bar: 60, weakestSkill: "pauses" },
      },
      { unit: 2, exerciseSlug: "big-one-minute-clean-take", passed: false, tries: 0, best: null },
    ],
  };

  it("accepts a user's path progress, with tried and untried big exercises", () => {
    expect(PathResponseSchema.parse(response)).toEqual(response);
  });

  it("accepts a best attempt whose weakest skill is unknown", () => {
    const best = { attemptId: "att_1", score: 55, bar: 60, weakestSkill: null };
    const parsed = PathResponseSchema.parse({
      ...response,
      bigExercises: [{ ...response.bigExercises[0], passed: false, best }],
    });
    expect(parsed.bigExercises[0]?.best).toEqual(best);
  });

  it("rejects a weakest skill that is not a skill", () => {
    const best = { attemptId: "att_1", score: 55, bar: 60, weakestSkill: "charisma" };
    expect(() =>
      PathResponseSchema.parse({
        ...response,
        bigExercises: [{ ...response.bigExercises[0], best }],
      }),
    ).toThrow();
  });
});
