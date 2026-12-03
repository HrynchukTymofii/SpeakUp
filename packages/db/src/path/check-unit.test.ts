import { describe, expect, it } from "vitest";
import { PATH_UNITS, type PathUnit } from "@speakup/shared";
import { md, read, speak, type SeedCourse, type SeedLesson } from "../seed-data.js";
import { unitProblems } from "./check-unit.js";
import { pathCourses } from "./index.js";

const words = (count: number) => Array.from({ length: count }, () => "word").join(" ") + ".";

function pathUnit(number: number): PathUnit {
  const found = PATH_UNITS.find((unit) => unit.number === number);
  if (!found) throw new Error(`no unit ${number}`);
  return found;
}

/** A complete, valid course for a unit: every new lesson with one read and one speak, plus the big lesson. */
function validCourse(unit: PathUnit): SeedCourse {
  const isFree = unit.number === 1;
  const lessons: SeedLesson[] = unit.lessons
    .filter((lesson) => !lesson.reused)
    .map((lesson, index) => ({
      slug: lesson.slug,
      title: `Lesson ${lesson.slug}`,
      order: index + 1,
      isFree,
      body: md(
        "## Why it matters",
        "",
        "One short reason.",
        "",
        "## Example",
        "",
        "Before: a weak line.",
        "After: a strong line.",
        "",
        "## Try this",
        "",
        "- First step.",
        "- Second step.",
      ),
      exercises: [
        read(`${lesson.slug}-read`, 1, "Read this out loud.", words(50), 45),
        speak(`${lesson.slug}-say`, 2, "Say it in your own words.", 60),
      ],
    }));
  const big = unit.big;
  lessons.push({
    slug: big.slug,
    title: "Big exercise",
    order: lessons.length + 1,
    isFree,
    body: md(
      "## Your challenge",
      "",
      "One take, start to finish.",
      "",
      "## What passes",
      "",
      "A steady score on this unit's skill.",
    ),
    exercises: [
      big.type === "read_aloud"
        ? read(
            big.exerciseSlug,
            1,
            "Read the passage.",
            words(big.maxDurationSec),
            big.maxDurationSec,
          )
        : speak(big.exerciseSlug, 1, "Speak on the topic.", big.maxDurationSec),
    ],
  });
  return {
    slug: unit.courseSlug,
    title: unit.title,
    summary: "A fixture unit.",
    order: unit.order,
    lessons,
  };
}

/** A valid course with one change applied; `lessonAt` reads a lesson that must exist. */
function broken(unit: PathUnit, change: (course: SeedCourse) => void): string[] {
  const course = validCourse(unit);
  change(course);
  return unitProblems(course, unit);
}

function lessonAt(course: SeedCourse, index: number): SeedLesson {
  const lesson = index < 0 ? course.lessons[course.lessons.length + index] : course.lessons[index];
  if (!lesson) throw new Error(`no lesson at ${index}`);
  return lesson;
}

/** Exactly one problem, so a rule never hides behind (or drags in) another. */
function expectOnly(problems: string[], pattern: RegExp) {
  expect(problems).toHaveLength(1);
  expect(problems[0]).toMatch(pattern);
}

const unit1 = pathUnit(1); // targets: punctuation, pace; big: free_speech 75 s
const unit3 = pathUnit(3); // big: read_aloud 90 s
const unit6 = pathUnit(6); // targets: content; big: free_speech 120 s

describe("unitProblems", () => {
  it("a valid fixture unit has no problems", () => {
    for (const unit of PATH_UNITS) {
      expect(unitProblems(validCourse(unit), unit), unit.title).toEqual([]);
    }
  });

  it("reports a course whose slug, title or order differs from the catalog", () => {
    expectOnly(
      broken(unit1, (c) => (c.slug = "unit-one")),
      /course slug/,
    );
    expectOnly(
      broken(unit1, (c) => (c.title = "Unit 1")),
      /course title/,
    );
    expectOnly(
      broken(unit1, (c) => (c.order = 1)),
      /course order/,
    );
  });

  it("reports a new catalog lesson missing from the course", () => {
    const problems = broken(unit1, (c) => {
      c.lessons = c.lessons.filter((lesson) => lesson.slug !== "steady-start");
    });
    expectOnly(problems, /steady-start: missing/);
  });

  it("reports a missing big lesson", () => {
    const problems = broken(unit1, (c) => c.lessons.pop());
    expectOnly(problems, /big-introduce-yourself: missing/);
  });

  it("reports a reused lesson copied into the course, and a lesson the catalog does not name", () => {
    const copied = broken(unit1, (c) => {
      c.lessons.push({ ...lessonAt(c, 0), slug: "find-your-pace", exercises: [] });
    });
    expectOnly(copied, /find-your-pace: reused/);
    const unknown = broken(unit1, (c) => {
      c.lessons.push({ ...lessonAt(c, 0), slug: "made-up", exercises: [] });
    });
    expectOnly(unknown, /made-up: not in the catalog/);
  });

  it("reports an order that is not 1..n over this course's lessons with the big lesson last", () => {
    // Unit 1 holds 3 new lessons + the big lesson, so orders are 1, 2, 3, 4 (not 1..6).
    expect(validCourse(unit1).lessons.map((lesson) => lesson.order)).toEqual([1, 2, 3, 4]);
    const catalogPosition = broken(unit1, (c) => (lessonAt(c, 1).order = 4));
    expectOnly(catalogPosition, /steady-start: order is 4, expected 2/);
    const bigNotLast = broken(unit1, (c) => (lessonAt(c, -1).order = 6));
    expectOnly(bigNotLast, /big-introduce-yourself: order is 6, expected 4/);
  });

  it("reports a body without each required section", () => {
    for (const heading of ["## Why it matters", "## Example", "## Try this"]) {
      const problems = broken(unit1, (c) => {
        const lesson = lessonAt(c, 0);
        lesson.body = lesson.body.replace(heading, "## Something else");
      });
      expectOnly(problems, new RegExp(`breathe-low: body .*${heading}`));
    }
  });

  it("reports a body over 220 words", () => {
    const problems = broken(unit1, (c) => {
      lessonAt(c, 0).body += `\n\n${words(220)}`;
    });
    expectOnly(problems, /breathe-low: body is \d+ words/);
  });

  it("reports prose lines that markdown would merge", () => {
    const problems = broken(unit1, (c) => {
      const lesson = lessonAt(c, 0);
      lesson.body = lesson.body.replace("Before: a weak line.\n\n", "Before: a weak line.\n");
    });
    expectOnly(problems, /breathe-low: body .*md\(\)/);
  });

  it("reports a lesson without 2-3 exercises", () => {
    const one = broken(unit6, (c) => lessonAt(c, 0).exercises.shift());
    expect(one.some((p) => /point-first: has 1 exercises/.test(p))).toBe(true);
    const four = broken(unit6, (c) => {
      const lesson = lessonAt(c, 0);
      lesson.exercises.push(
        speak(`${lesson.slug}-third`, 3, "Third.", 60),
        speak(`${lesson.slug}-fourth`, 4, "Fourth.", 60),
      );
    });
    expectOnly(four, /point-first: has 4 exercises/);
  });

  it("reports an ordinary exercise over 75 s", () => {
    const problems = broken(unit1, (c) => {
      const exercise = lessonAt(c, 0).exercises[1];
      if (exercise) exercise.maxDurationSec = 90;
    });
    expectOnly(problems, /breathe-low-say: 90 s/);
  });

  it("reports exercise slugs and orders that break the convention", () => {
    const slug = broken(unit1, (c) => {
      const exercise = lessonAt(c, 0).exercises[1];
      if (exercise) exercise.slug = "say-it";
    });
    expectOnly(slug, /say-it: slug must start with "breathe-low-"/);
    const order = broken(unit1, (c) => {
      const exercise = lessonAt(c, 0).exercises[1];
      if (exercise) exercise.order = 3;
    });
    expectOnly(order, /breathe-low-say: order is 3, expected 2/);
  });

  it("reports a read_aloud without 40-160 words of referenceText", () => {
    for (const [count, shown] of [
      [39, 39],
      [161, 161],
      [0, 0],
    ] as const) {
      const problems = broken(unit1, (c) => {
        const exercise = lessonAt(c, 0).exercises[0];
        if (exercise) exercise.referenceText = count === 0 ? undefined : words(count);
      });
      expectOnly(problems, new RegExp(`breathe-low-read: referenceText is ${shown} words`));
    }
  });

  it("reports a target its exercise types cannot measure", () => {
    // punctuation (and accuracy) are only measured against a reference text.
    const noRead = broken(unit1, (c) => {
      const lesson = lessonAt(c, 0);
      lesson.exercises = [
        speak(`${lesson.slug}-one`, 1, "One.", 60),
        speak(`${lesson.slug}-two`, 2, "Two.", 60),
      ];
    });
    expectOnly(noRead, /breathe-low: target "punctuation" needs a read_aloud/);
    // content (and hedges) are only judged on the speaker's own words.
    const noSpeak = broken(unit6, (c) => {
      const lesson = lessonAt(c, 0);
      lesson.exercises = [
        read(`${lesson.slug}-one`, 1, "One.", words(50), 60),
        read(`${lesson.slug}-two`, 2, "Two.", words(50), 60),
      ];
    });
    expectOnly(noSpeak, /point-first: target "content" needs a free_speech/);
  });

  it("reports a big lesson whose exercise does not match the catalog", () => {
    const two = broken(unit1, (c) => {
      lessonAt(c, -1).exercises.push(speak("big-introduce-yourself-again", 2, "Again.", 75));
    });
    expectOnly(two, /big-introduce-yourself: has 2 exercises, a big lesson has exactly 1/);
    const slug = broken(unit1, (c) => {
      const exercise = lessonAt(c, -1).exercises[0];
      if (exercise) exercise.slug = "big-introduce-yourself-go";
    });
    expectOnly(slug, /slug must be "big-introduce-yourself-take"/);
    const type = broken(unit6, (c) => {
      lessonAt(c, -1).exercises = [read("big-three-questions-take", 1, "Read.", words(150), 120)];
    });
    expectOnly(type, /big-three-questions-take: type is read_aloud, the catalog says free_speech/);
  });

  it("holds a big exercise to exactly the catalog's length, up to 120 s", () => {
    expect(unit6.big.maxDurationSec).toBe(120);
    const short = broken(unit6, (c) => {
      const exercise = lessonAt(c, -1).exercises[0];
      if (exercise) exercise.maxDurationSec = 75;
    });
    expectOnly(short, /big-three-questions-take: 75 s, the catalog says 120 s/);
    const long = broken(unit1, (c) => {
      const exercise = lessonAt(c, -1).exercises[0];
      if (exercise) exercise.maxDurationSec = 120;
    });
    expectOnly(long, /big-introduce-yourself-take: 120 s, the catalog says 75 s/);
  });

  it("sizes a big read-aloud passage to its length instead of the 160-word cap", () => {
    // 90 s: 90..157 words (1 to 1.75 words a second).
    for (const count of [89, 158]) {
      const problems = broken(unit3, (c) => {
        const exercise = lessonAt(c, -1).exercises[0];
        if (exercise) exercise.referenceText = words(count);
      });
      expectOnly(
        problems,
        new RegExp(
          `big-pause-at-every-mark-take: referenceText is ${count} words, expected 90-157`,
        ),
      );
    }
  });

  it("reports a big lesson without its two sections", () => {
    for (const heading of ["## Your challenge", "## What passes"]) {
      const problems = broken(unit1, (c) => {
        const lesson = lessonAt(c, -1);
        lesson.body = lesson.body.replace(heading, "## Something else");
      });
      expectOnly(problems, new RegExp(`big-introduce-yourself: body .*${heading}`));
    }
  });

  it("reports isFree that is not 'unit 1 only'", () => {
    expectOnly(
      broken(unit1, (c) => (lessonAt(c, 0).isFree = false)),
      /breathe-low: isFree must be true/,
    );
    expectOnly(
      broken(unit6, (c) => (lessonAt(c, -1).isFree = true)),
      /big-three-questions: isFree must be false/,
    );
  });

  it("reports an emoji anywhere in the copy", () => {
    expectOnly(
      broken(unit1, (c) => (lessonAt(c, 0).title = "Breathe low \u{1F600}")),
      /breathe-low: emoji in title/,
    );
    const inPrompt = broken(unit1, (c) => {
      const exercise = lessonAt(c, 0).exercises[1];
      if (exercise) exercise.prompt = "Say it \u{2728}";
    });
    expectOnly(inPrompt, /breathe-low-say: emoji in prompt/);
    // Typographic marks the existing copy uses are not emoji.
    const marks = broken(unit1, (c) => {
      lessonAt(c, 0).title = "Slow → fast · “quoted” — it’s fine";
    });
    expect(marks).toEqual([]);
  });
});

describe("pathCourses", () => {
  it("has one course per unit, in order, with the catalog's slug, title and order", () => {
    expect(pathCourses.map((course) => [course.slug, course.title, course.order])).toEqual(
      PATH_UNITS.map((unit) => [unit.courseSlug, unit.title, unit.order]),
    );
    for (const course of pathCourses) expect(course.summary, course.slug).toBeTruthy();
  });
});
