import { pathUnitOfLesson, type PathResponse } from "@speakup/shared";

/**
 * What the step after a lesson's exercises may say. The lesson's stepper lets the user walk past
 * an exercise without recording it, but the Path counts a lesson done only when every exercise
 * has a completed recording, and a unit's big lesson only when its exercise is passed
 * (`buildPathView` in `@speakup/shared`). The step has to agree with the Path, or the user reads
 * "Lesson complete!" and then finds the same stop still waiting.
 */
export type LessonDoneVerdict =
  | { kind: "complete" }
  /** Exercises with no completed recording, in the lesson's order. */
  | { kind: "missing"; missing: string[] }
  /** A unit's big exercise that was recorded, but has not reached the unit's bar. */
  | { kind: "not-passed"; exerciseSlug: string };

const COMPLETE: LessonDoneVerdict = { kind: "complete" };

/**
 * `progress` is the Path as the API sent it; null when it can't be read (the API is behind the web
 * app, or the request failed). A Library lesson has no such rule, and without the Path's progress
 * nothing can be checked: both stay complete, as they were before the Path.
 */
export function lessonDoneVerdict(
  lessonSlug: string,
  exerciseSlugs: readonly string[],
  progress: Pick<PathResponse, "completedExerciseSlugs" | "bigExercises"> | null,
): LessonDoneVerdict {
  const unit = pathUnitOfLesson(lessonSlug);
  if (!unit || !progress) return COMPLETE;

  const completed = new Set(progress.completedExerciseSlugs);
  const missing = exerciseSlugs.filter((slug) => !completed.has(slug));
  if (missing.length > 0) return { kind: "missing", missing };

  if (unit.big.slug === lessonSlug) {
    const passed = progress.bigExercises.some((big) => big.unit === unit.number && big.passed);
    if (!passed) return { kind: "not-passed", exerciseSlug: unit.big.exerciseSlug };
  }
  return COMPLETE;
}
