/**
 * Checks on the Path content as one set: the Library courses (`seed-data.ts`) plus the eight
 * unit courses, exactly what the seed upserts. `unit-N.test.ts` checks each unit on its own;
 * the units were written separately, so clashes between them only show up here.
 */
import { describe, expect, it } from "vitest";
import {
  DRILL_DEFAULTS,
  PATH_UNITS,
  PRACTICE_SLUG_PREFIXES,
  type DrillMetric,
} from "@speakup/shared";
import {
  baselineExercise,
  courses,
  practiceExercises,
  speakingChecks,
  type SeedExercise,
  type SeedLesson,
} from "../seed-data.js";
import { pathCourses } from "./index.js";

const libraryLessons = courses.flatMap((course) => course.lessons);
const pathLessons = pathCourses.flatMap((course) => course.lessons);
const seededLessons = [...libraryLessons, ...pathLessons];
const lessonExercises = seededLessons.flatMap((lesson) => lesson.exercises);
const standaloneExercises = [baselineExercise, ...speakingChecks, ...practiceExercises];

/** Same text apart from case, spacing and the curly or straight form of quotes. */
const normalize = (text: string) =>
  text.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();

/** Values that occur more than once, each listed once. */
function repeated(values: string[]): string[] {
  const seen = new Set<string>();
  const twice = new Set<string>();
  for (const value of values) (seen.has(value) ? twice : seen).add(value);
  return [...twice];
}

/** Slugs of the exercises that share a text, e.g. "a-read = b-read". */
function sharedText(exercises: SeedExercise[], textOf: (ex: SeedExercise) => string | undefined) {
  const slugsByText = new Map<string, string[]>();
  for (const exercise of exercises) {
    const text = textOf(exercise);
    if (!text) continue;
    const key = normalize(text);
    slugsByText.set(key, [...(slugsByText.get(key) ?? []), exercise.slug]);
  }
  return [...slugsByText.values()].filter((slugs) => slugs.length > 1).map((s) => s.join(" = "));
}

/** The exercise type a drill target needs (rule 12 in `check-unit.ts`); others take either. */
const TARGET_NEEDS: Partial<Record<DrillMetric, SeedExercise["type"]>> = {
  punctuation: "read_aloud",
  accuracy: "read_aloud",
  hedges: "free_speech",
  content: "free_speech",
};

/**
 * Reused lessons whose drill target their exercises cannot measure. A reused lesson is not
 * edited for the Path (attempts reference its exercises), so a case listed here is a known
 * limitation: `evaluateDrillTarget` returns null and the results page shows the full report
 * instead of the short drill result. Empty today.
 */
const KNOWN_UNMEASURABLE_REUSED: string[] = [];

describe("path content", () => {
  it("every catalog lesson and big exercise exists exactly once across courses and pathCourses", () => {
    const count = (slugs: string[], slug: string) => slugs.filter((s) => s === slug).length;
    const lessonSlugs = seededLessons.map((lesson) => lesson.slug);
    const exerciseSlugs = lessonExercises.map((exercise) => exercise.slug);

    for (const unit of PATH_UNITS) {
      for (const lesson of [...unit.lessons, unit.big]) {
        expect(count(lessonSlugs, lesson.slug), lesson.slug).toBe(1);
      }
      expect(count(exerciseSlugs, unit.big.exerciseSlug), unit.big.exerciseSlug).toBe(1);
    }
    // 30 new lessons + 8 big lessons live in the unit courses; the other 10 are reused.
    expect(pathLessons).toHaveLength(38);
  });

  it("reused lessons come from the existing courses", () => {
    const library = new Set(libraryLessons.map((lesson) => lesson.slug));
    const path = new Set(pathLessons.map((lesson) => lesson.slug));
    const reused = PATH_UNITS.flatMap((unit) => unit.lessons).filter((lesson) => lesson.reused);

    expect(reused).toHaveLength(10);
    for (const lesson of reused) {
      expect(library.has(lesson.slug), lesson.slug).toBe(true);
      expect(path.has(lesson.slug), lesson.slug).toBe(false);
    }
  });

  it("lesson and exercise slugs are unique across both sets", () => {
    // Slugs are the seed's upsert keys: a clash would silently move a lesson to another course
    // or overwrite an exercise. Standalone exercises share the exercise table, so they count.
    expect(repeated(seededLessons.map((lesson) => lesson.slug))).toEqual([]);
    expect(
      repeated([...standaloneExercises, ...lessonExercises].map((exercise) => exercise.slug)),
    ).toEqual([]);
  });

  it("no path exercise slug starts with a practice prefix", () => {
    // The app treats `drill-`, `legend-` and `challenge-` exercises as practice, not lessons.
    const clashes = pathLessons
      .flatMap((lesson) => lesson.exercises)
      .map((exercise) => exercise.slug)
      .filter((slug) => PRACTICE_SLUG_PREFIXES.some((prefix) => slug.startsWith(prefix)));
    expect(clashes).toEqual([]);
  });

  it("no two lesson exercises share a prompt or a read-aloud text", () => {
    expect(sharedText(lessonExercises, (exercise) => exercise.prompt)).toEqual([]);
    expect(sharedText(lessonExercises, (exercise) => exercise.referenceText)).toEqual([]);
  });

  it("every reused lesson has an exercise that can measure its drill target", () => {
    const bySlug = new Map<string, SeedLesson>(libraryLessons.map((l) => [l.slug, l]));
    const unmeasurable = PATH_UNITS.flatMap((unit) => unit.lessons)
      .filter((lesson) => lesson.reused)
      .filter((lesson) => {
        const needs = TARGET_NEEDS[lesson.target.metric];
        const exercises = bySlug.get(lesson.slug)?.exercises ?? [];
        return needs !== undefined && !exercises.some((exercise) => exercise.type === needs);
      })
      .map((lesson) => `${lesson.slug} (${lesson.target.metric})`);

    expect(unmeasurable).toEqual(KNOWN_UNMEASURABLE_REUSED);
  });

  it("a prompt that quotes the fillers or hesitations limit says it as the drill judges it", () => {
    // The drill is met only under 2 a minute (`DRILL_DEFAULTS`: at most 1.9), because the report
    // flags the problem from exactly 2. "No more than 2" would promise a pass the drill refuses.
    expect(DRILL_DEFAULTS.fillers.max).toBeLessThan(2);
    expect(DRILL_DEFAULTS.hesitations.max).toBeLessThan(2);

    const rate = /\b(?:2|two)(?: fillers| hesitations)? a minute/gi;
    const strict = /\bfewer than (?:2|two)(?: fillers| hesitations)? a minute/gi;
    const rateLessons = new Set(
      PATH_UNITS.flatMap((unit) => unit.lessons)
        .filter(({ target }) => target.metric === "fillers" || target.metric === "hesitations")
        .filter(({ target }) => target.max === undefined)
        .map((lesson) => lesson.slug),
    );
    const prompts = seededLessons
      .filter((lesson) => rateLessons.has(lesson.slug))
      .flatMap((lesson) => lesson.exercises);

    const loose = prompts
      .filter(
        (ex) => (ex.prompt.match(rate) ?? []).length !== (ex.prompt.match(strict) ?? []).length,
      )
      .map((exercise) => exercise.slug);
    expect(loose).toEqual([]);
    // The check has something to check: the new lessons of units 2 and 3 do quote the limit.
    expect(prompts.filter((ex) => ex.prompt.search(strict) >= 0).length).toBeGreaterThan(10);
  });
});
