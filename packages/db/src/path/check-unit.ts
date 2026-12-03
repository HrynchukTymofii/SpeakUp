/**
 * Authoring guide and checker for the Path's content (`unit-1.ts` … `unit-8.ts`).
 *
 * WHAT A UNIT FILE HOLDS
 *
 * `unitN: SeedCourse` with the slug, title, summary and order already filled in. You write its
 * `lessons`: the unit's NEW lessons (the ones `PATH_UNITS` in `@speakup/shared` does not mark
 * `reused`), in catalog order, then the unit's big lesson last. Reused lessons already live in a
 * Library course (`seed-data.ts`) and a lesson belongs to one course, so never copy them here.
 *
 * LESSON `order`
 *
 * `order` counts only the lessons present in this course: new lessons 1..k in catalog order, the
 * big lesson k + 1. It is not the lesson's 1..6 position on the Path (the catalog owns that).
 * Unit 1 has two reused lessons, so its file holds `breathe-low` 1, `steady-start` 2,
 * `first-hello` 3, `big-introduce-yourself` 4.
 *
 * SHAPES (from `../seed-data.ts`)
 *
 *   SeedCourse   { slug, title, summary, order, lessons: SeedLesson[] }
 *   SeedLesson   { slug, title, order, isFree, body, exercises: SeedExercise[] }
 *   SeedExercise { slug, type: "read_aloud" | "free_speech", prompt, referenceText?,
 *                  maxDurationSec, order }
 *
 * HELPERS (import from `../seed-data.js`)
 *
 *   md(...lines)  Builds the lesson body. One argument per line; pass "" for a blank line.
 *                 It puts a blank line between two prose lines so markdown does not merge them;
 *                 lines starting with "- " stay together as one list. Always use it.
 *   read(slug, order, prompt, referenceText, maxDurationSec = 60)   a read_aloud exercise
 *   speak(slug, order, prompt, maxDurationSec = 60)                 a free_speech exercise
 *
 * RULES (`unitProblems` reports every break; a finished unit returns `[]`)
 *
 *  Course
 *   1. Course slug, title and order equal the catalog's; the summary is not empty.
 *   2. Every new catalog lesson and the big lesson are present, once. No reused lesson, and no
 *      lesson the catalog does not name for this unit.
 *   3. Lesson `order` is as described above.
 *   4. `isFree` is `true` for every lesson of unit 1 and `false` in units 2-8.
 *   5. No emoji anywhere: titles, summary, bodies, prompts, reference texts. (→ · — “ ” ’ are fine.)
 *   6. Exercise slugs are unique within the unit.
 *
 *  Ordinary lesson
 *   7. The body has `## Why it matters`, `## Example`, `## Try this`, in that order.
 *   8. The body is at most 220 words, and no prose line is directly followed by another (use `md`).
 *   9. 2 or 3 exercises, `order` 1..n, each slug `<lesson-slug>-<word>`.
 *  10. Every exercise is 75 s or shorter.
 *  11. A read_aloud has 40-160 words of `referenceText`.
 *  12. The exercises can measure the lesson's catalog target: `punctuation` and `accuracy` need at
 *      least one read_aloud (they compare speech to a text); `hedges` and `content` need at least
 *      one free_speech (they judge the speaker's own words). Other targets work with either type.
 *
 *  Big lesson (the catalog's `unit.big`)
 *  13. The body has `## Your challenge` and `## What passes`, in that order; rule 8 applies too.
 *      "What passes" says the skill and the bar in plain words. A sentence that turns a score
 *      into a count must follow the scorer (`apps/worker/src/scoring.ts`): a fillers score is
 *      100 minus 10 for each filler a minute after the first, so 80 is three a minute.
 *  14. Exactly one exercise: slug `unit.big.exerciseSlug` (`<big-slug>-take`), type
 *      `unit.big.type`, `order` 1, and `maxDurationSec` exactly `unit.big.maxDurationSec`
 *      (75-120 s; only a big exercise may run past 75 s).
 *  15. A read_aloud big exercise has a passage sized to its length, 1 to 1.75 words per second
 *      (90 s: 90-157 words; 120 s: 120-210), so a calm reader finishes before the cut-off.
 *
 * EXAMPLE (one ordinary lesson of unit 2, whose target is `fillers`)
 *
 *   {
 *     slug: "start-clean",
 *     title: "Start clean",
 *     order: 2,
 *     isFree: false,
 *     body: md(
 *       "## Why it matters",
 *       "",
 *       "Most fillers sit in the first two seconds, while you look for a way in.",
 *       "",
 *       "## Example",
 *       "",
 *       "Filled: “So, um, basically, the report is late.”",
 *       "Clean: “The report is late.”",
 *       "",
 *       "## Try this",
 *       "",
 *       "- Decide your first three words before you open your mouth.",
 *       "- Breathe out, then say them.",
 *     ),
 *     exercises: [
 *       speak("start-clean-update", 1, "Give a 30-second update on your week. Plan the first three words.", 45),
 *       speak("start-clean-opinion", 2, "Tea or coffee, and why? Start on the answer, not on “so”.", 45),
 *     ],
 *   },
 *
 * and a big lesson (unit 2: free_speech, 75 s, fillers at 80):
 *
 *   {
 *     slug: "big-one-minute-clean",
 *     title: "One minute, clean",
 *     order: 5,
 *     isFree: false,
 *     body: md(
 *       "## Your challenge",
 *       "",
 *       "Speak for one minute about a place you know well, with pauses where the fillers used to be.",
 *       "",
 *       "## What passes",
 *       "",
 *       "A fillers score of 80 or more: about three fillers in the whole minute.",
 *     ),
 *     exercises: [speak("big-one-minute-clean-take", 1, "Describe a place you know well.", 75)],
 *   },
 *
 * TEST (`unit-N.test.ts`)
 *
 *   expect(unitProblems(unitN, PATH_UNITS[N - 1])).toEqual([]);
 */
import type { DrillMetric, PathUnit } from "@speakup/shared";
import type { SeedCourse, SeedExercise, SeedLesson } from "../seed-data.js";

/** The numbers the rules above use, in one place. */
export const UNIT_LIMITS = {
  bodyWords: 220,
  minExercises: 2,
  maxExercises: 3,
  /** Only a big exercise may run longer (the catalog sets its length, up to 120 s). */
  exerciseSec: 75,
  readWords: { min: 40, max: 160 },
  /** A big passage must fill the take without racing the cut-off. */
  bigReadWordsPerSec: { min: 1, max: 1.75 },
} as const;

const LESSON_SECTIONS = ["## Why it matters", "## Example", "## Try this"];
const BIG_SECTIONS = ["## Your challenge", "## What passes"];

/**
 * A text line directly followed by another text line renders as one run-on paragraph (same
 * check as `seed-data.test.ts`).
 */
const MERGED_PROSE = /[^\n]\n(?!- |\n)[^\n]/;
const EMOJI = /\p{Extended_Pictographic}/u;

/** Targets that only one exercise type can measure; the rest work with either. */
const TARGET_NEEDS: Partial<Record<DrillMetric, SeedExercise["type"]>> = {
  punctuation: "read_aloud",
  accuracy: "read_aloud",
  hedges: "free_speech",
  content: "free_speech",
};

/** Words a reader says: tokens with a letter or digit, so "##", "-" and "—" do not count. */
function wordCount(text: string): number {
  return text.split(/\s+/).filter((token) => /[\p{L}\p{N}]/u.test(token)).length;
}

function bodyProblems(body: string, sections: string[]): string[] {
  const problems: string[] = [];
  const lines = body.split("\n").map((line) => line.trim());
  const positions = sections.map((heading) => lines.indexOf(heading));
  sections.forEach((heading, index) => {
    if (positions[index] === -1) problems.push(`body is missing "${heading}"`);
  });
  const inOrder = positions.every((at, index) => index === 0 || at > (positions[index - 1] ?? -1));
  if (!positions.includes(-1) && !inOrder) {
    problems.push(`body sections must run ${sections.join(" → ")}`);
  }
  const count = wordCount(body);
  if (count > UNIT_LIMITS.bodyWords) {
    problems.push(`body is ${count} words, max ${UNIT_LIMITS.bodyWords}`);
  }
  if (MERGED_PROSE.test(body)) {
    problems.push("body has prose lines markdown would merge; build it with md()");
  }
  return problems;
}

function emojiFields(fields: Record<string, string | undefined>): string[] {
  return Object.entries(fields)
    .filter(([, text]) => text !== undefined && EMOJI.test(text))
    .map(([name]) => `emoji in ${name}`);
}

function readWordsProblem(exercise: SeedExercise, min: number, max: number): string[] {
  if (exercise.type !== "read_aloud") return [];
  const count = wordCount(exercise.referenceText ?? "");
  return count < min || count > max
    ? [`referenceText is ${count} words, expected ${min}-${max}`]
    : [];
}

function orderProblems(exercises: SeedExercise[]): string[] {
  return exercises.flatMap((exercise, index) =>
    exercise.order === index + 1
      ? []
      : [`${exercise.slug}: order is ${exercise.order}, expected ${index + 1}`],
  );
}

function ordinaryLessonProblems(lesson: SeedLesson, target: DrillMetric): string[] {
  const problems = bodyProblems(lesson.body, LESSON_SECTIONS).map((p) => `${lesson.slug}: ${p}`);
  const count = lesson.exercises.length;
  if (count < UNIT_LIMITS.minExercises || count > UNIT_LIMITS.maxExercises) {
    problems.push(
      `${lesson.slug}: has ${count} exercises, expected ${UNIT_LIMITS.minExercises}-${UNIT_LIMITS.maxExercises}`,
    );
  }
  const needs = TARGET_NEEDS[target];
  if (needs && !lesson.exercises.some((exercise) => exercise.type === needs)) {
    problems.push(`${lesson.slug}: target "${target}" needs a ${needs} exercise`);
  }
  problems.push(...orderProblems(lesson.exercises));
  for (const exercise of lesson.exercises) {
    const found: string[] = [];
    if (!exercise.slug.startsWith(`${lesson.slug}-`)) {
      found.push(`slug must start with "${lesson.slug}-"`);
    }
    if (exercise.maxDurationSec > UNIT_LIMITS.exerciseSec) {
      found.push(
        `${exercise.maxDurationSec} s, an ordinary exercise is ${UNIT_LIMITS.exerciseSec} s at most`,
      );
    }
    found.push(...readWordsProblem(exercise, UNIT_LIMITS.readWords.min, UNIT_LIMITS.readWords.max));
    problems.push(...found.map((p) => `${exercise.slug}: ${p}`));
  }
  return problems;
}

function bigLessonProblems(lesson: SeedLesson, big: PathUnit["big"]): string[] {
  const problems = bodyProblems(lesson.body, BIG_SECTIONS).map((p) => `${lesson.slug}: ${p}`);
  const [exercise, ...extra] = lesson.exercises;
  if (!exercise || extra.length > 0) {
    problems.push(
      `${lesson.slug}: has ${lesson.exercises.length} exercises, a big lesson has exactly 1`,
    );
    return problems;
  }
  const found: string[] = [];
  if (exercise.slug !== big.exerciseSlug) found.push(`slug must be "${big.exerciseSlug}"`);
  if (exercise.type !== big.type) {
    found.push(`type is ${exercise.type}, the catalog says ${big.type}`);
  }
  if (exercise.maxDurationSec !== big.maxDurationSec) {
    found.push(`${exercise.maxDurationSec} s, the catalog says ${big.maxDurationSec} s`);
  }
  if (exercise.order !== 1) found.push(`order is ${exercise.order}, expected 1`);
  // Sized by the catalog's length, so a wrong maxDurationSec is reported once, above.
  const { min, max } = UNIT_LIMITS.bigReadWordsPerSec;
  found.push(
    ...readWordsProblem(
      exercise,
      Math.ceil(big.maxDurationSec * min),
      Math.floor(big.maxDurationSec * max),
    ),
  );
  problems.push(...found.map((p) => `${exercise.slug}: ${p}`));
  return problems;
}

/**
 * Everything wrong with a unit's course, as readable lines ("<slug>: <what>"); empty when the
 * unit is complete and well-formed. Pure: the rules are listed in the guide above.
 */
export function unitProblems(course: SeedCourse, unit: PathUnit): string[] {
  const problems: string[] = [];

  if (course.slug !== unit.courseSlug) {
    problems.push(`course slug is "${course.slug}", the catalog says "${unit.courseSlug}"`);
  }
  if (course.title !== unit.title) {
    problems.push(`course title is "${course.title}", the catalog says "${unit.title}"`);
  }
  if (course.order !== unit.order) {
    problems.push(`course order is ${course.order}, the catalog says ${unit.order}`);
  }
  if (course.summary.trim() === "") problems.push("course summary is empty");
  problems.push(
    ...emojiFields({ title: course.title, summary: course.summary }).map((p) => `course: ${p}`),
  );

  // The lessons this course must hold, in order: reused lessons live in their Library courses.
  const newLessons = unit.lessons.filter((lesson) => !lesson.reused);
  const expected = [...newLessons.map((lesson) => lesson.slug), unit.big.slug];
  const reused = new Set(unit.lessons.filter((lesson) => lesson.reused).map((l) => l.slug));
  const present = course.lessons.map((lesson) => lesson.slug);

  for (const slug of expected) {
    if (!present.includes(slug)) problems.push(`${slug}: missing from the course`);
  }

  const seenLessons = new Set<string>();
  const seenExercises = new Set<string>();
  for (const lesson of course.lessons) {
    if (reused.has(lesson.slug)) {
      problems.push(`${lesson.slug}: reused from the Library, it must not be copied here`);
      continue;
    }
    const position = expected.indexOf(lesson.slug);
    if (position === -1) {
      problems.push(`${lesson.slug}: not in the catalog for unit ${unit.number}`);
      continue;
    }
    if (seenLessons.has(lesson.slug)) {
      problems.push(`${lesson.slug}: listed twice`);
      continue;
    }
    seenLessons.add(lesson.slug);

    if (lesson.order !== position + 1) {
      problems.push(`${lesson.slug}: order is ${lesson.order}, expected ${position + 1}`);
    }
    const free = unit.number === 1;
    if (lesson.isFree !== free) {
      problems.push(`${lesson.slug}: isFree must be ${free} (only unit 1 is free)`);
    }
    if (lesson.title.trim() === "") problems.push(`${lesson.slug}: title is empty`);
    problems.push(
      ...emojiFields({ title: lesson.title, body: lesson.body }).map((p) => `${lesson.slug}: ${p}`),
    );

    const target = newLessons.find((entry) => entry.slug === lesson.slug)?.target.metric;
    problems.push(
      ...(target === undefined
        ? bigLessonProblems(lesson, unit.big)
        : ordinaryLessonProblems(lesson, target)),
    );

    for (const exercise of lesson.exercises) {
      if (seenExercises.has(exercise.slug)) problems.push(`${exercise.slug}: slug used twice`);
      seenExercises.add(exercise.slug);
      if (exercise.prompt.trim() === "") problems.push(`${exercise.slug}: prompt is empty`);
      problems.push(
        ...emojiFields({ prompt: exercise.prompt, referenceText: exercise.referenceText }).map(
          (p) => `${exercise.slug}: ${p}`,
        ),
      );
    }
  }

  return problems;
}
