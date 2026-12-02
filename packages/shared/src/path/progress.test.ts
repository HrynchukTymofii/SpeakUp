import { describe, expect, it } from "vitest";
import { PATH_UNITS, type BigExerciseRule, type PathUnit } from "./catalog.js";
import {
  buildPathView,
  evaluateBigExercise,
  type PathLessonInfo,
  type PathNodeView,
} from "./progress.js";

/** Every catalog lesson and big lesson, free, with two exercises (one for a big lesson). */
function allLessons(): Record<string, PathLessonInfo> {
  const lessons: Record<string, PathLessonInfo> = {};
  for (const unit of PATH_UNITS) {
    for (const lesson of unit.lessons) {
      lessons[lesson.slug] = {
        title: `Title of ${lesson.slug}`,
        locked: false,
        exerciseSlugs: [`${lesson.slug}-a`, `${lesson.slug}-b`],
      };
    }
    lessons[unit.big.slug] = {
      title: `Title of ${unit.big.slug}`,
      locked: false,
      exerciseSlugs: [unit.big.exerciseSlug],
    };
  }
  return lessons;
}

function unitAt(number: number): PathUnit {
  const unit = PATH_UNITS[number - 1];
  if (!unit) throw new Error(`no unit ${number}`);
  return unit;
}

/** The exercise slugs (as `allLessons` names them) of a unit's first `count` lessons. */
function exercisesOf(unitNumber: number, count = 5): string[] {
  return unitAt(unitNumber)
    .lessons.slice(0, count)
    .flatMap((lesson) => [`${lesson.slug}-a`, `${lesson.slug}-b`]);
}

function statesOf(nodes: PathNodeView[]): string[] {
  return nodes.map((node) => node.state);
}

function nodesOf(view: ReturnType<typeof buildPathView>, unitNumber: number): PathNodeView[] {
  const unit = view.units[unitNumber - 1];
  if (!unit) throw new Error(`no unit view ${unitNumber}`);
  return unit.nodes;
}

describe("evaluateBigExercise", () => {
  const fillers: BigExerciseRule = { skills: ["fillers"], bar: 80 };

  it("passes at the bar, fails one below", () => {
    const at = evaluateBigExercise(fillers, {
      overallScore: 10,
      subscores: [{ skill: "fillers", score: 80 }],
    });
    expect(at).toMatchObject({ passed: true, score: 80, bar: 80 });

    const below = evaluateBigExercise(fillers, {
      overallScore: 99,
      subscores: [{ skill: "fillers", score: 79 }],
    });
    expect(below).toMatchObject({ passed: false, score: 79, bar: 80 });
  });

  it("averages two skills", () => {
    const rule: BigExerciseRule = { skills: ["pace", "pauses"], bar: 60 };
    const result = evaluateBigExercise(rule, {
      overallScore: 0,
      subscores: [
        { skill: "pace", score: 70 },
        { skill: "pauses", score: 51 },
        { skill: "fillers", score: 5 },
      ],
    });
    // (70 + 51) / 2 = 60.5, rounded to 61; the unrelated fillers score is ignored.
    expect(result.score).toBe(61);
    expect(result.passed).toBe(true);
  });

  it("averages only the rule's skills that were measured", () => {
    const rule: BigExerciseRule = { skills: ["content", "voice"], bar: 65 };
    const result = evaluateBigExercise(rule, {
      overallScore: 90,
      subscores: [{ skill: "content", score: 64 }],
    });
    expect(result).toEqual({
      passed: false,
      score: 64,
      bar: 65,
      weakest: { skill: "content", score: 64 },
    });
  });

  it("falls back to overall when the unit's skill wasn't measured", () => {
    const rule: BigExerciseRule = { skills: ["voice"], bar: 60 };
    const result = evaluateBigExercise(rule, {
      overallScore: 72,
      subscores: [
        { skill: "pace", score: 80 },
        { skill: "fillers", score: 40 },
      ],
    });
    expect(result).toEqual({
      passed: true,
      score: 72,
      bar: 60,
      weakest: { skill: "fillers", score: 40 },
    });
  });

  it("has no weakest skill when an older analysis carries no subscores", () => {
    const rule: BigExerciseRule = { skills: ["voice"], bar: 60 };
    for (const subscores of [undefined, null, []]) {
      expect(evaluateBigExercise(rule, { overallScore: 59, subscores })).toEqual({
        passed: false,
        score: 59,
        bar: 60,
        weakest: null,
      });
    }
  });

  it("names the weakest skill", () => {
    const rule: BigExerciseRule = { skills: ["content", "fillers"], bar: 70 };
    const result = evaluateBigExercise(rule, {
      overallScore: 50,
      subscores: [
        { skill: "pace", score: 10 },
        { skill: "content", score: 85 },
        { skill: "fillers", score: 45 },
      ],
    });
    // Pace is lower still, but it is not one of this unit's skills.
    expect(result.weakest).toEqual({ skill: "fillers", score: 45 });
    expect(result.score).toBe(65);
    expect(result.passed).toBe(false);
  });
});

describe("buildPathView", () => {
  it("a new user has unit 1 lesson 1 current and everything else locked", () => {
    const view = buildPathView({
      lessons: allLessons(),
      completed: new Set(),
      passedUnits: new Set(),
    });

    expect(view.contentReady).toBe(true);
    expect(view.units).toHaveLength(8);
    const all = view.units.flatMap((unit) => unit.nodes);
    expect(all).toHaveLength(48);
    expect(statesOf(all)).toEqual(["current", ...Array.from({ length: 47 }, () => "locked")]);

    expect(view.current).toEqual({
      slug: "breathe-low",
      title: "Title of breathe-low",
      kind: "new_skill",
      minutes: 4,
      state: "current",
      unit: 1,
      position: 1,
    });
    expect(view.units.map((unit) => unit.open)).toEqual([true, ...Array<boolean>(7).fill(false)]);
    expect(view.units[0]).toMatchObject({
      number: 1,
      name: "Your baseline",
      title: "Unit 1 · Your baseline",
      passed: false,
      doneCount: 0,
      total: 6,
    });
  });

  it("each unit has its five lessons then the big node, positions 1..6", () => {
    const view = buildPathView({
      lessons: allLessons(),
      completed: new Set(),
      passedUnits: new Set(),
    });
    for (const unit of view.units) {
      expect(unit.nodes.map((node) => node.position)).toEqual([1, 2, 3, 4, 5, 6]);
      expect(unit.nodes.map((node) => node.kind)).toEqual([
        "new_skill",
        "drill",
        "new_skill",
        "mix",
        "real_scene",
        "big",
      ]);
      expect(unit.nodes.every((node) => node.unit === unit.number)).toBe(true);
    }
    expect(nodesOf(view, 1)[5]).toMatchObject({
      slug: "big-introduce-yourself",
      title: "Title of big-introduce-yourself",
      minutes: 5,
    });
  });

  it("a lesson is done only when all its exercises are completed", () => {
    const view = buildPathView({
      lessons: allLessons(),
      // Lesson 1 fully done, lesson 2 half done.
      completed: new Set(["breathe-low-a", "breathe-low-b", "warm-up-your-voice-a"]),
      passedUnits: new Set(),
    });
    expect(statesOf(nodesOf(view, 1))).toEqual([
      "done",
      "current",
      "locked",
      "locked",
      "locked",
      "locked",
    ]);
    expect(view.current?.slug).toBe("warm-up-your-voice");
    expect(view.units[0]?.doneCount).toBe(1);
  });

  it("the big node unlocks after 5 lessons", () => {
    const four = buildPathView({
      lessons: allLessons(),
      completed: new Set(exercisesOf(1, 4)),
      passedUnits: new Set(),
    });
    expect(statesOf(nodesOf(four, 1))).toEqual([
      "done",
      "done",
      "done",
      "done",
      "current",
      "locked",
    ]);

    const five = buildPathView({
      lessons: allLessons(),
      completed: new Set(exercisesOf(1)),
      passedUnits: new Set(),
    });
    expect(statesOf(nodesOf(five, 1))).toEqual(["done", "done", "done", "done", "done", "current"]);
    expect(five.current).toMatchObject({ slug: "big-introduce-yourself", kind: "big", unit: 1 });
  });

  it("the big node is done when passed, not when its exercise was merely recorded", () => {
    const recorded = buildPathView({
      lessons: allLessons(),
      completed: new Set([...exercisesOf(1), "big-introduce-yourself-take"]),
      passedUnits: new Set(),
    });
    expect(nodesOf(recorded, 1)[5]?.state).toBe("current");
    expect(recorded.units[0]?.passed).toBe(false);
  });

  it("unit 2 opens only after unit 1's big exercise is passed", () => {
    const notPassed = buildPathView({
      lessons: allLessons(),
      completed: new Set(exercisesOf(1)),
      passedUnits: new Set(),
    });
    expect(notPassed.units[1]?.open).toBe(false);
    expect(statesOf(nodesOf(notPassed, 2))).toEqual(Array.from({ length: 6 }, () => "locked"));

    const passed = buildPathView({
      lessons: allLessons(),
      completed: new Set(exercisesOf(1)),
      passedUnits: new Set([1]),
    });
    expect(passed.units[0]).toMatchObject({ passed: true, doneCount: 6 });
    expect(passed.units[1]?.open).toBe(true);
    expect(passed.units[2]?.open).toBe(false);
    expect(statesOf(nodesOf(passed, 2))).toEqual([
      "current",
      "locked",
      "locked",
      "locked",
      "locked",
      "locked",
    ]);
    expect(passed.current).toMatchObject({ slug: "cut-the-filler", unit: 2, position: 1 });
  });

  it("a lesson finished early in a closed unit shows as done, but the unit stays closed", () => {
    // `cut-the-filler` is a reused Library lesson, so it can be finished before unit 2 opens.
    const view = buildPathView({
      lessons: allLessons(),
      completed: new Set(["cut-the-filler-a", "cut-the-filler-b"]),
      passedUnits: new Set(),
    });
    expect(statesOf(nodesOf(view, 2))).toEqual([
      "done",
      "locked",
      "locked",
      "locked",
      "locked",
      "locked",
    ]);
    expect(view.current?.slug).toBe("breathe-low");
  });

  it("a plan-locked current lesson is pro", () => {
    const lessons = allLessons();
    for (const unit of PATH_UNITS.slice(1)) {
      for (const slug of [...unit.lessons.map((lesson) => lesson.slug), unit.big.slug]) {
        const lesson = lessons[slug];
        if (lesson) lesson.locked = true;
      }
    }
    const view = buildPathView({
      lessons,
      completed: new Set(exercisesOf(1)),
      passedUnits: new Set([1]),
    });
    // Only the node the user stands on turns into the upgrade prompt; the rest stay locked.
    expect(statesOf(nodesOf(view, 2))).toEqual([
      "pro",
      "locked",
      "locked",
      "locked",
      "locked",
      "locked",
    ]);
    expect(view.current).toMatchObject({ slug: "cut-the-filler", state: "pro", unit: 2 });
  });

  it("locked is read per lesson: a free lesson in a Pro unit is current, the next one is pro", () => {
    // In the seed the reused `your-story` (unit 7) is free while the rest of unit 7 is Pro.
    const lessons = allLessons();
    const unit7 = unitAt(7);
    for (const slug of [...unit7.lessons.map((lesson) => lesson.slug), unit7.big.slug]) {
      const lesson = lessons[slug];
      if (lesson) lesson.locked = slug !== "your-story";
    }
    const upTo6 = [1, 2, 3, 4, 5, 6].flatMap((number) => exercisesOf(number));
    const passedUnits = new Set([1, 2, 3, 4, 5, 6]);

    const start = buildPathView({ lessons, completed: new Set(upTo6), passedUnits });
    expect(start.current).toMatchObject({ slug: "your-story", state: "current" });

    const afterFirst = buildPathView({
      lessons,
      completed: new Set([...upTo6, "your-story-a", "your-story-b"]),
      passedUnits,
    });
    expect(afterFirst.current).toMatchObject({ slug: "open-in-the-scene", state: "pro" });
  });

  it("a plan-locked big lesson makes the big node pro", () => {
    const lessons = allLessons();
    const big = lessons["big-introduce-yourself"];
    if (big) big.locked = true;
    const view = buildPathView({
      lessons,
      completed: new Set(exercisesOf(1)),
      passedUnits: new Set(),
    });
    expect(nodesOf(view, 1)[5]).toMatchObject({ kind: "big", state: "pro" });
  });

  it("has no current node once every unit is passed", () => {
    const view = buildPathView({
      lessons: allLessons(),
      completed: new Set(PATH_UNITS.flatMap((unit) => exercisesOf(unit.number))),
      passedUnits: new Set([1, 2, 3, 4, 5, 6, 7, 8]),
    });
    expect(view.current).toBeNull();
    expect(view.units.flatMap((unit) => unit.nodes).every((node) => node.state === "done")).toBe(
      true,
    );
  });

  it("contentReady is false when a lesson is missing", () => {
    const withoutLesson = allLessons();
    delete withoutLesson["steady-start"];
    const view = buildPathView({
      lessons: withoutLesson,
      completed: new Set(),
      passedUnits: new Set(),
    });
    expect(view.contentReady).toBe(false);
    // The view is still well-formed, so a caller can render a fallback without guarding.
    expect(nodesOf(view, 1)[3]).toMatchObject({ slug: "steady-start", state: "locked" });

    const withoutBig = allLessons();
    delete withoutBig["big-explain-your-job"];
    expect(
      buildPathView({ lessons: withoutBig, completed: new Set(), passedUnits: new Set() })
        .contentReady,
    ).toBe(false);
  });

  it("a lesson with no exercises is never done", () => {
    const lessons = allLessons();
    const first = lessons["breathe-low"];
    if (first) first.exerciseSlugs = [];
    const view = buildPathView({ lessons, completed: new Set(), passedUnits: new Set() });
    expect(view.current?.slug).toBe("breathe-low");
  });
});
