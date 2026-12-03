import type { AttemptResult, CoursesResponse, Feedback, Metrics } from "@speakup/shared";
import { describe, expect, it } from "vitest";
import { drillResultFor, isPathLessonHref } from "./drill-result";

type Courses = CoursesResponse["courses"];

function lesson(slug: string, exerciseSlugs?: string[]): Courses[number]["lessons"][number] {
  return { slug, title: slug, order: 1, isFree: true, locked: false, exerciseSlugs };
}

/** `find-your-pace` is a Library lesson reused on the Path (pace); `slow-lane` overrides the limits. */
const courses: Courses = [
  {
    slug: "foundations",
    title: "Foundations",
    summary: "",
    lessons: [
      lesson("find-your-pace", ["find-your-pace-read", "find-your-pace-talk"]),
      lesson("not-on-the-path", ["library-only-read"]),
    ],
  },
  {
    slug: "path-unit-4",
    title: "Unit 4 · Pace",
    summary: "",
    lessons: [
      lesson("slow-lane", ["slow-lane-read"]),
      lesson("big-story-slow-where-it-matters", ["big-story-slow-where-it-matters-take"]),
    ],
  },
  {
    slug: "path-unit-5",
    title: "Unit 5 · Voice variety",
    summary: "",
    lessons: [lesson("pitch-ladder", ["pitch-ladder-read"])],
  },
  {
    slug: "path-unit-2",
    title: "Unit 2 · Fillers into pauses",
    summary: "",
    lessons: [
      lesson("catch-your-fillers", ["catch-your-fillers-talk"]),
      lesson("think-then-speak", ["think-then-speak-talk"]),
    ],
  },
  {
    slug: "path-unit-7",
    title: "Unit 7 · Say it plainly",
    summary: "",
    lessons: [lesson("cut-the-cushion", ["cut-the-cushion-talk"])],
  },
];

const feedback: Feedback = {
  overallScore: 80,
  summary: "Good.",
  strengths: ["Clear"],
  issues: [],
  nextStep: "Keep going.",
};

function take(over: Partial<Metrics> = {}): Pick<AttemptResult, "metrics" | "feedback"> {
  return {
    feedback,
    metrics: {
      durationSec: 60,
      totalSec: 62,
      wordCount: 148,
      wpm: 148,
      wpmTarget: { min: 130, max: 160 },
      pauses: { count: 20, longCount: 0, longestSec: 0.9, list: [], hesitationCount: 0 },
      fillers: { count: 0, perMinute: 0, list: [] },
      lowConfidenceWords: [],
      readAloud: null,
      punctuation: null,
      voice: null,
      language: null,
      ...over,
    },
  };
}

describe("drillResultFor", () => {
  it("pace lesson: 148 words/min against 130-160, met", () => {
    const drill = drillResultFor(
      "find-your-pace-read",
      courses,
      take(),
      "/app/lessons/find-your-pace?step=4",
    );
    expect(drill).toMatchObject({
      label: "Pace",
      valueText: "148 words/min",
      targetText: "target 130 to 160",
      met: true,
      nextHref: "/app/lessons/find-your-pace?step=4",
    });
    expect(drill?.sentence).toMatch(/\.$/);
  });

  it("a lesson's own limits replace the defaults, and a miss says which way to go", () => {
    const drill = drillResultFor(
      "slow-lane-read",
      courses,
      take(),
      "/app/lessons/slow-lane?step=4",
    );
    expect(drill).toMatchObject({
      valueText: "148 words/min",
      targetText: "target 100 to 130",
      met: false,
    });
    expect(drill?.sentence).toMatch(/slow/i);
  });

  it("fillers and hesitations read as 'fewer than 2 a minute', not as the 1.9 they are held to", () => {
    const fillers = drillResultFor(
      "catch-your-fillers-talk",
      courses,
      take({ fillers: { count: 4, perMinute: 3.96, list: [] } }),
      "/app/lessons/catch-your-fillers?step=4",
    );
    expect(fillers).toMatchObject({
      label: "Filler words",
      valueText: "4 per minute",
      targetText: "target fewer than 2 a minute",
      met: false,
    });

    const hesitations = drillResultFor(
      "think-then-speak-talk",
      courses,
      take({
        pauses: { count: 20, longCount: 0, longestSec: 0.9, list: [], hesitationCount: 1 },
      }),
      undefined,
    );
    expect(hesitations).toMatchObject({
      label: "Hesitations",
      valueText: "1 per minute",
      targetText: "target fewer than 2 a minute",
      met: true,
    });
  });

  it("a take at exactly 2 fillers a minute is not yet, and the sentence says why", () => {
    const at = drillResultFor(
      "catch-your-fillers-talk",
      courses,
      take({ fillers: { count: 2, perMinute: 2, list: [] } }),
      undefined,
    );
    expect(at).toMatchObject({
      valueText: "2 per minute",
      targetText: "target fewer than 2 a minute",
      met: false,
    });
    expect(at?.sentence).toMatch(/^Too many fillers/);

    const under = drillResultFor(
      "catch-your-fillers-talk",
      courses,
      take({ fillers: { count: 2, perMinute: 1.9, list: [] } }),
      undefined,
    );
    expect(under).toMatchObject({ valueText: "1.9 per minute", met: true });
    expect(under?.sentence).toMatch(/^Hardly a filler/);
  });

  it("one filler in a short take misses the target, and the sentence says it was just the one", () => {
    // 1 "um" in 30 seconds is 2.0 a minute: over the limit, but "Too many fillers" would be wrong.
    const one = drillResultFor(
      "catch-your-fillers-talk",
      courses,
      take({ durationSec: 30, fillers: { count: 1, perMinute: 2, list: [] } }),
      undefined,
    );
    expect(one).toMatchObject({ valueText: "2 per minute", met: false });
    expect(one?.sentence).toBe(
      "One filler in a short take. Try it once more and let a pause do the work.",
    );

    // Two fillers at the same rate keep the usual sentence.
    const two = drillResultFor(
      "catch-your-fillers-talk",
      courses,
      take({ fillers: { count: 2, perMinute: 2, list: [] } }),
      undefined,
    );
    expect(two?.sentence).toMatch(/^Too many fillers/);
  });

  it("one hesitation in a short take reads the same way", () => {
    const pauses = { count: 8, longCount: 0, longestSec: 0.9, list: [] };
    const one = drillResultFor(
      "think-then-speak-talk",
      courses,
      take({ durationSec: 30, pauses: { ...pauses, hesitationCount: 1 } }),
      undefined,
    );
    expect(one).toMatchObject({ valueText: "2 per minute", met: false });
    expect(one?.sentence).toBe(
      "One stall in a short take. Try it once more and finish each thought before you pause.",
    );

    const two = drillResultFor(
      "think-then-speak-talk",
      courses,
      take({ durationSec: 30, pauses: { ...pauses, hesitationCount: 2 } }),
      undefined,
    );
    expect(two?.sentence).toMatch(/^A few stalls/);
  });

  it("another one-sided limit still reads as 'or fewer'", () => {
    const drill = drillResultFor(
      "cut-the-cushion-talk",
      courses,
      take({ language: { repeatedPhrases: [], restarts: [], hedges: { count: 1, list: [] } } }),
      undefined,
    );
    expect(drill).toMatchObject({
      label: "Hedges",
      valueText: "1 hedge",
      targetText: "target 1 or fewer",
      met: true,
    });
  });

  it("retry goes back one step", () => {
    const drill = drillResultFor(
      "find-your-pace-read",
      courses,
      take(),
      "/app/lessons/find-your-pace?step=4",
    );
    expect(drill?.retryHref).toBe("/app/lessons/find-your-pace?step=3");
  });

  it("without a way back, retry is the lesson start and next is the path", () => {
    const drill = drillResultFor("find-your-pace-read", courses, take(), undefined);
    expect(drill).toMatchObject({ retryHref: "/app/lessons/find-your-pace", nextHref: "/app" });
  });

  it("a `next` that isn't a step of this lesson is kept for Next but not used for Retry", () => {
    for (const next of [
      "/app/practice/quick",
      "/app/lessons/slow-lane?step=4",
      "/app/lessons/find-your-pace?step=0",
      "/app/lessons/find-your-pace?step=abc",
    ]) {
      const drill = drillResultFor("find-your-pace-read", courses, take(), next);
      expect(drill, next).toMatchObject({
        retryHref: "/app/lessons/find-your-pace",
        nextHref: next,
      });
    }
  });

  it("null for a library lesson or an unmeasured metric", () => {
    expect(drillResultFor("library-only-read", courses, take(), undefined)).toBeNull();
    expect(drillResultFor("unknown-exercise", courses, take(), undefined)).toBeNull();
    // Voice is a subscore the scorer left out of this take.
    expect(drillResultFor("pitch-ladder-read", courses, take(), undefined)).toBeNull();
  });

  it("null for a unit's big exercise (it has its own result) and for courses without exercise slugs", () => {
    expect(
      drillResultFor("big-story-slow-where-it-matters-take", courses, take(), undefined),
    ).toBeNull();
    const old: Courses = [
      { slug: "foundations", title: "", summary: "", lessons: [lesson("find-your-pace")] },
    ];
    expect(drillResultFor("find-your-pace-read", old, take(), undefined)).toBeNull();
  });
});

describe("isPathLessonHref", () => {
  it("is true only for a step of a Path lesson", () => {
    expect(isPathLessonHref("/app/lessons/find-your-pace?step=4")).toBe(true);
    expect(isPathLessonHref("/app/lessons/slow-lane")).toBe(true);
    expect(isPathLessonHref("/app/lessons/not-on-the-path?step=4")).toBe(false);
    expect(isPathLessonHref("/app/lessons/big-story-slow-where-it-matters?step=1")).toBe(false);
    expect(isPathLessonHref("/app/practice/quick")).toBe(false);
    expect(isPathLessonHref(undefined)).toBe(false);
  });
});
