/**
 * The Path: the guided daily route on the app's home tab. Eight units, each five lessons plus one
 * big exercise that gates the next unit.
 *
 * The Path is a catalog in code over the ordinary lesson model, not a table: a lesson belongs to
 * exactly one course in the database, and ten Path lessons are existing lessons reused in place,
 * so a unit cannot be a plain course. Lessons and exercises stay seeded rows (`packages/db`);
 * this file only names their slugs and the rules attached to them.
 */
import type { Skill } from "../analysis.js";
import type { ExerciseType } from "../api/courses.js";

/** A unit's five lessons always run: new skill, drill, new skill, mix, real scene. */
export type PathLessonKind = "new_skill" | "drill" | "mix" | "real_scene";

/** The one number a Path lesson's short result shows. */
export type DrillMetric =
  "pace" | "fillers" | "punctuation" | "hesitations" | "voice" | "content" | "accuracy" | "hedges";

/** `min` / `max` override the metric's default limits (only pace lessons use them, as wpm). */
export interface DrillTarget {
  metric: DrillMetric;
  min?: number;
  max?: number;
}

/** A big exercise passes when the mean of these skill subscores reaches the bar (0-100). */
export interface BigExerciseRule {
  skills: Skill[];
  bar: number;
}

export interface PathLesson {
  slug: string;
  kind: PathLessonKind;
  /** Rough time to finish the lesson, shown on the Continue button. */
  minutes: number;
  target: DrillTarget;
  /** True for a lesson that already lives in a Library course and is reused as is. */
  reused: boolean;
}

/** The unit's sixth node: a lesson holding exactly one exercise. */
export interface PathBigLesson {
  slug: string;
  exerciseSlug: string;
  type: ExerciseType;
  maxDurationSec: number;
  minutes: number;
  rule: BigExerciseRule;
}

export interface PathUnit {
  /** 1..8 */
  number: number;
  name: string;
  /** The seeded course that holds the unit's new lessons and its big lesson. */
  courseSlug: string;
  /** "Unit n · name" */
  title: string;
  /** Course order, after every Library course. */
  order: number;
  lessons: PathLesson[];
  big: PathBigLesson;
}

const KIND_ORDER: PathLessonKind[] = ["new_skill", "drill", "new_skill", "mix", "real_scene"];
const MINUTES_BY_KIND: Record<PathLessonKind, number> = {
  new_skill: 4,
  drill: 3,
  mix: 4,
  real_scene: 5,
};
const BIG_LESSON_MINUTES = 5;

type LessonSpec = [slug: string, target: DrillTarget, reused?: "reused"];

interface BigSpec {
  slug: string;
  type: ExerciseType;
  maxDurationSec: number;
  skills: Skill[];
  bar: number;
}

/** Fills in what follows from a unit's number and a lesson's position. */
function unit(number: number, name: string, lessons: LessonSpec[], big: BigSpec): PathUnit {
  return {
    number,
    name,
    courseSlug: `path-unit-${number}`,
    title: `Unit ${number} · ${name}`,
    order: 100 + number,
    lessons: lessons.map(([slug, target, reused], index) => {
      const kind = KIND_ORDER[index] ?? "real_scene";
      return {
        slug,
        kind,
        minutes: MINUTES_BY_KIND[kind],
        target,
        reused: reused === "reused",
      };
    }),
    big: {
      slug: big.slug,
      exerciseSlug: `${big.slug}-take`,
      type: big.type,
      maxDurationSec: big.maxDurationSec,
      minutes: BIG_LESSON_MINUTES,
      rule: { skills: big.skills, bar: big.bar },
    },
  };
}

export const PATH_UNITS: readonly PathUnit[] = [
  unit(
    1,
    "Your baseline",
    [
      ["breathe-low", { metric: "punctuation" }],
      ["warm-up-your-voice", { metric: "accuracy" }, "reused"],
      ["find-your-pace", { metric: "pace" }, "reused"],
      ["steady-start", { metric: "pace" }],
      ["first-hello", { metric: "pace" }],
    ],
    {
      slug: "big-introduce-yourself",
      type: "free_speech",
      maxDurationSec: 75,
      skills: ["pace", "pauses"],
      bar: 60,
    },
  ),
  unit(
    2,
    "Fillers into pauses",
    [
      ["cut-the-filler", { metric: "fillers" }, "reused"],
      ["catch-your-fillers", { metric: "fillers" }],
      ["start-clean", { metric: "fillers" }],
      ["think-then-speak", { metric: "hesitations" }],
      ["answer-on-the-spot", { metric: "fillers" }],
    ],
    {
      slug: "big-one-minute-clean",
      type: "free_speech",
      maxDurationSec: 75,
      skills: ["fillers"],
      bar: 80,
    },
  ),
  unit(
    3,
    "Pauses and punctuation",
    [
      ["power-of-the-pause", { metric: "punctuation" }, "reused"],
      ["comma-and-full-stop", { metric: "punctuation" }],
      ["pause-before-the-point", { metric: "punctuation" }],
      ["pause-and-breathe", { metric: "hesitations" }],
      ["read-the-announcement", { metric: "punctuation" }],
    ],
    {
      slug: "big-pause-at-every-mark",
      type: "read_aloud",
      maxDurationSec: 90,
      skills: ["pauses"],
      bar: 70,
    },
  ),
  unit(
    4,
    "Pace",
    [
      ["change-the-pace", { metric: "pace" }, "reused"],
      // `slow-lane` and `one-minute-left` have their own pace bands, and only the drill result
      // knows them. The full report of the same take still scores pace against the standard
      // 130-160 band (`WPM_TARGET`), so a slow-lane take that met its target at 110 words a
      // minute reads as "too slow" there. A known limitation, listed in SPEC.md §12.
      ["slow-lane", { metric: "pace", min: 100, max: 130 }],
      ["speed-through-detail", { metric: "pace" }],
      ["three-gears", { metric: "pace" }],
      ["one-minute-left", { metric: "pace", min: 130, max: 170 }],
    ],
    {
      slug: "big-story-slow-where-it-matters",
      type: "free_speech",
      maxDurationSec: 90,
      skills: ["pace", "voice"],
      bar: 65,
    },
  ),
  unit(
    5,
    "Voice variety",
    [
      ["hit-the-key-word", { metric: "voice" }, "reused"],
      ["pitch-ladder", { metric: "voice" }],
      ["finish-strong", { metric: "voice" }, "reused"],
      ["loud-and-soft", { metric: "voice" }],
      ["voicemail-callback", { metric: "voice" }],
    ],
    {
      slug: "big-read-for-a-child",
      type: "read_aloud",
      maxDurationSec: 120,
      skills: ["voice"],
      bar: 60,
    },
  ),
  unit(
    6,
    "Structure",
    [
      ["point-first", { metric: "content" }],
      ["point-reason-example", { metric: "content" }],
      ["one-idea-three-points", { metric: "content" }, "reused"],
      ["signpost-your-answer", { metric: "content" }],
      ["answer-the-boss", { metric: "content" }],
    ],
    {
      slug: "big-three-questions",
      type: "free_speech",
      maxDurationSec: 120,
      skills: ["content"],
      bar: 70,
    },
  ),
  unit(
    7,
    "Storytelling",
    [
      ["your-story", { metric: "content" }, "reused"],
      ["open-in-the-scene", { metric: "content" }],
      ["the-turn", { metric: "content" }],
      ["tell-it-with-your-voice", { metric: "voice" }],
      ["story-at-dinner", { metric: "content" }],
    ],
    {
      slug: "big-ninety-second-story",
      type: "free_speech",
      maxDurationSec: 90,
      skills: ["content", "voice"],
      bar: 65,
    },
  ),
  unit(
    8,
    "Words",
    [
      ["say-it-like-you-mean-it", { metric: "hedges" }, "reused"],
      ["the-exact-word", { metric: "content" }],
      ["cut-the-cushion", { metric: "hedges" }],
      ["short-and-certain", { metric: "hedges" }],
      ["explain-to-a-newcomer", { metric: "hedges" }],
    ],
    {
      slug: "big-explain-your-job",
      type: "free_speech",
      maxDurationSec: 90,
      skills: ["content", "fillers"],
      bar: 70,
    },
  ),
];

/** The eight gating exercises, in unit order. */
export const PATH_BIG_EXERCISE_SLUGS: readonly string[] = PATH_UNITS.map(
  (pathUnit) => pathUnit.big.exerciseSlug,
);

/** The unit a lesson sits in; the unit's big lesson counts as one of its lessons. */
export function pathUnitOfLesson(lessonSlug: string): PathUnit | undefined {
  return PATH_UNITS.find(
    (pathUnit) =>
      pathUnit.big.slug === lessonSlug ||
      pathUnit.lessons.some((lesson) => lesson.slug === lessonSlug),
  );
}

/** The big lesson (and its unit) that an exercise slug gates, if it is one of the eight. */
export function bigExerciseBySlug(
  exerciseSlug: string,
): { unit: PathUnit; big: PathBigLesson } | undefined {
  const found = PATH_UNITS.find((pathUnit) => pathUnit.big.exerciseSlug === exerciseSlug);
  return found ? { unit: found, big: found.big } : undefined;
}

/** True for the seeded courses that only hold Path lessons (the Library hides them). */
export function isPathCourse(courseSlug: string): boolean {
  return PATH_UNITS.some((pathUnit) => pathUnit.courseSlug === courseSlug);
}
