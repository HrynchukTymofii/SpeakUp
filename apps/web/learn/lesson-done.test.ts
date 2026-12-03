import { PATH_UNITS, type PathResponse } from "@speakup/shared";
import { describe, expect, it } from "vitest";
import { lessonDoneVerdict } from "./lesson-done";

const unit1 = PATH_UNITS[0]!;
const lesson = unit1.lessons[0]!.slug;
const big = unit1.big;
const drills = ["take-a", "take-b", "take-c"];

type Progress = Pick<PathResponse, "completedExerciseSlugs" | "bigExercises">;

function progress(completed: string[], passedUnits: number[] = []): Progress {
  return {
    completedExerciseSlugs: completed,
    bigExercises: PATH_UNITS.map((unit) => ({
      unit: unit.number,
      exerciseSlug: unit.big.exerciseSlug,
      passed: passedUnits.includes(unit.number),
      tries: 0,
      best: null,
    })),
  };
}

describe("lessonDoneVerdict", () => {
  it("a Path lesson is complete once every exercise has a completed recording", () => {
    expect(lessonDoneVerdict(lesson, drills, progress(drills))).toEqual({ kind: "complete" });
  });

  it("names the exercises still to record, in the lesson's order", () => {
    expect(lessonDoneVerdict(lesson, drills, progress(["take-b"]))).toEqual({
      kind: "missing",
      missing: ["take-a", "take-c"],
    });
    expect(lessonDoneVerdict(lesson, drills, progress(["take-a", "take-b"]))).toEqual({
      kind: "missing",
      missing: ["take-c"],
    });
  });

  it("a big lesson that was recorded but not passed is not passed yet", () => {
    const recorded = progress([big.exerciseSlug]);
    expect(lessonDoneVerdict(big.slug, [big.exerciseSlug], recorded)).toEqual({
      kind: "not-passed",
      exerciseSlug: big.exerciseSlug,
    });
  });

  it("a big lesson with no recording has an exercise left, before any talk of passing", () => {
    expect(lessonDoneVerdict(big.slug, [big.exerciseSlug], progress([]))).toEqual({
      kind: "missing",
      missing: [big.exerciseSlug],
    });
  });

  it("a passed big lesson is complete", () => {
    const passed = progress([big.exerciseSlug], [1]);
    expect(lessonDoneVerdict(big.slug, [big.exerciseSlug], passed)).toEqual({ kind: "complete" });
  });

  it("a Library lesson is complete however much was recorded", () => {
    expect(lessonDoneVerdict("not-on-the-path", drills, progress([]))).toEqual({
      kind: "complete",
    });
  });

  it("is complete when the Path's progress is not available", () => {
    expect(lessonDoneVerdict(lesson, drills, null)).toEqual({ kind: "complete" });
  });
});
