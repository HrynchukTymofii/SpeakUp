import { describe, expect, it } from "vitest";
import { SkillSchema } from "../analysis.js";
import { SlugSchema } from "../api/courses.js";
import {
  PATH_BIG_EXERCISE_SLUGS,
  PATH_UNITS,
  bigExerciseBySlug,
  isPathCourse,
  pathUnitOfLesson,
} from "./catalog.js";

describe("path catalog", () => {
  it("has 8 units numbered 1..8, each with 5 lessons in the order new skill, drill, new skill, mix, real scene", () => {
    expect(PATH_UNITS.map((unit) => unit.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    for (const unit of PATH_UNITS) {
      expect(
        unit.lessons.map((lesson) => lesson.kind),
        unit.name,
      ).toEqual(["new_skill", "drill", "new_skill", "mix", "real_scene"]);
      expect(unit.courseSlug).toBe(`path-unit-${unit.number}`);
      expect(unit.title).toBe(`Unit ${unit.number} · ${unit.name}`);
      expect(unit.order).toBe(100 + unit.number);
    }
  });

  it("lesson, big-lesson and exercise slugs are unique and pass SlugSchema", () => {
    const slugs = PATH_UNITS.flatMap((unit) => [
      unit.courseSlug,
      ...unit.lessons.map((lesson) => lesson.slug),
      unit.big.slug,
      unit.big.exerciseSlug,
    ]);
    // 8 units x (course + 5 lessons + big lesson + big exercise)
    expect(slugs).toHaveLength(64);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) {
      expect(SlugSchema.safeParse(slug).success, slug).toBe(true);
    }
    for (const unit of PATH_UNITS) {
      expect(unit.big.exerciseSlug).toBe(`${unit.big.slug}-take`);
    }
    const reused = PATH_UNITS.flatMap((unit) => unit.lessons).filter((lesson) => lesson.reused);
    expect(reused).toHaveLength(10);
  });

  it("minutes are 3..5", () => {
    for (const unit of PATH_UNITS) {
      for (const node of [...unit.lessons, unit.big]) {
        expect(Number.isInteger(node.minutes), node.slug).toBe(true);
        expect(node.minutes, node.slug).toBeGreaterThanOrEqual(3);
        expect(node.minutes, node.slug).toBeLessThanOrEqual(5);
      }
    }
  });

  it("bars are 50..90 and every rule names at least one Skill", () => {
    for (const unit of PATH_UNITS) {
      const { rule } = unit.big;
      expect(rule.bar, unit.name).toBeGreaterThanOrEqual(50);
      expect(rule.bar, unit.name).toBeLessThanOrEqual(90);
      expect(rule.skills.length, unit.name).toBeGreaterThanOrEqual(1);
      expect(new Set(rule.skills).size, unit.name).toBe(rule.skills.length);
      for (const skill of rule.skills) {
        expect(SkillSchema.safeParse(skill).success, skill).toBe(true);
      }
    }
  });

  it("lookups find a lesson's unit and a big exercise", () => {
    expect(pathUnitOfLesson("find-your-pace")?.number).toBe(1);
    expect(pathUnitOfLesson("short-and-certain")?.number).toBe(8);
    // The big lesson belongs to its unit too.
    expect(pathUnitOfLesson("big-one-minute-clean")?.number).toBe(2);
    expect(pathUnitOfLesson("not-a-path-lesson")).toBeUndefined();

    const found = bigExerciseBySlug("big-pause-at-every-mark-take");
    expect(found?.unit.number).toBe(3);
    expect(found?.big).toMatchObject({
      slug: "big-pause-at-every-mark",
      type: "read_aloud",
      maxDurationSec: 90,
      rule: { skills: ["pauses"], bar: 70 },
    });
    // The lesson slug is not the exercise slug.
    expect(bigExerciseBySlug("big-pause-at-every-mark")).toBeUndefined();
    expect(bigExerciseBySlug("baseline")).toBeUndefined();

    expect(PATH_BIG_EXERCISE_SLUGS).toHaveLength(8);
    expect(PATH_BIG_EXERCISE_SLUGS[0]).toBe("big-introduce-yourself-take");

    expect(isPathCourse("path-unit-4")).toBe(true);
    expect(isPathCourse("path-unit-9")).toBe(false);
    expect(isPathCourse("speak-with-confidence")).toBe(false);
  });

  it("custom pace bands sit on the two slow and fast drills only", () => {
    const withBand = PATH_UNITS.flatMap((unit) => unit.lessons).filter(
      (lesson) => lesson.target.min !== undefined || lesson.target.max !== undefined,
    );
    expect(withBand.map((lesson) => [lesson.slug, lesson.target])).toEqual([
      ["slow-lane", { metric: "pace", min: 100, max: 130 }],
      ["one-minute-left", { metric: "pace", min: 130, max: 170 }],
    ]);
  });
});
