"use client";

import {
  bigExerciseBySlug,
  evaluateBigExercise,
  PATH_UNITS,
  type AttemptResult,
  type CoursesResponse,
  type FeedbackCategory,
  type Skill,
} from "@speakup/shared";
import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { CATEGORY_LABEL, SKILL_LABEL } from "@/lib/report";
import { Icon } from "./icons";
import { TryAgain } from "./illustrations/try-again";
import { UnitComplete } from "./illustrations/unit-complete";
import { Mascot } from "./mascot";

/**
 * What the results page shows first after a unit's big exercise: the unit is complete, or not
 * yet and here is the one thing to work on. Passing opens the next unit, so this is the app's
 * main celebration; a miss has to read as "close, go again", never as a failed test.
 */
export interface BigExerciseView {
  unit: number;
  passed: boolean;
  /** The number held against the bar (0-100): the mean of the unit's skills. */
  score: number;
  bar: number;
  /** The lowest of the unit's skills, under the name the skill bars use; null if none was measured. */
  weakest: { label: string; score: number } | null;
  /** What the report says about that skill (its top issue when no skill was measured), if anything. */
  issue: { label: string; evidence: string; tip: string } | null;
  /** The unit a pass opens; null after the last one. */
  nextUnit: number | null;
  /**
   * Whether the user's plan includes that unit. "unknown" when the course list, which carries the
   * plan, did not load: a pass then says nothing about the next unit, because "now open" would be
   * a wrong promise to a Free user.
   */
  nextUnitAccess: UnitAccess;
  /** The big lesson's exercise step, to record it again. */
  retryHref: string;
  pathHref: string;
}

export type UnitAccess = "open" | "locked" | "unknown";

const PATH_HREF = "/app";
const PRICING_HREF = "/pricing";

type Courses = CoursesResponse["courses"];

/**
 * The feedback categories that talk about a skill. They share names, except that a low content
 * score is often explained by the report's note on structure.
 */
const ISSUE_CATEGORIES: Record<Skill, FeedbackCategory[]> = {
  pace: ["pace"],
  pauses: ["pauses"],
  fillers: ["fillers"],
  voice: ["voice"],
  content: ["content", "structure"],
  accuracy: ["accuracy"],
};

/**
 * `next` is the results page's way back, `/app/lessons/<big lesson>?step=N`, where step N is the
 * one after the exercise: Try again is step N - 1. Opened without it (or from somewhere else),
 * Try again starts the big lesson, which is a short read before the same exercise.
 */
function retryHref(lessonSlug: string, next: string | undefined): string {
  const lessonHref = `/app/lessons/${lessonSlug}`;
  const prefix = `${lessonHref}?step=`;
  const stepText = next?.startsWith(prefix) ? next.slice(prefix.length) : "";
  if (!/^\d+$/.test(stepText)) return lessonHref;
  const stepAfter = Number(stepText);
  return stepAfter >= 1 ? `${prefix}${stepAfter - 1}` : lessonHref;
}

/**
 * "locked" when the plan does not include the unit: its first lesson is `locked` in the course
 * list, which carries the user's plan. Without the list (it failed to load) the answer is
 * "unknown". A unit the list does not hold (not seeded) counts as open.
 */
function unitAccess(unitNumber: number, courses: Courses | undefined): UnitAccess {
  if (!courses) return "unknown";
  const firstSlug = PATH_UNITS[unitNumber - 1]?.lessons[0]?.slug;
  const locked = courses.some((course) =>
    course.lessons.some((lesson) => lesson.slug === firstSlug && lesson.locked),
  );
  return locked ? "locked" : "open";
}

/**
 * The verdict for a recording of `exerciseSlug`, or null when it is not a unit's big exercise.
 * The verdict itself needs only the catalog and the stored analysis, so it applies the same rule
 * as the API (`evaluateBigExercise`) and never waits for the course list. `courses` adds the one
 * thing the catalog can't know: whether the user's plan includes the unit a pass leads to.
 */
export function bigExerciseResultFor(
  exerciseSlug: string,
  result: Pick<AttemptResult, "overallScore" | "feedback">,
  next: string | undefined,
  courses?: Courses,
): BigExerciseView | null {
  const found = bigExerciseBySlug(exerciseSlug);
  if (!found) return null;
  const { unit, big } = found;
  const { feedback } = result;

  const verdict = evaluateBigExercise(big.rule, {
    overallScore: result.overallScore,
    subscores: feedback.subscores,
  });
  const { weakest } = verdict;
  const issue = weakest
    ? feedback.issues.find((entry) => ISSUE_CATEGORIES[weakest.skill].includes(entry.category))
    : feedback.issues[0];
  const nextUnit = unit.number < PATH_UNITS.length ? unit.number + 1 : null;

  return {
    unit: unit.number,
    passed: verdict.passed,
    score: verdict.score,
    bar: verdict.bar,
    weakest: weakest ? { label: SKILL_LABEL[weakest.skill], score: weakest.score } : null,
    issue: issue
      ? { label: CATEGORY_LABEL[issue.category], evidence: issue.evidence, tip: issue.tip }
      : null,
    nextUnit,
    nextUnitAccess: nextUnit === null ? "open" : unitAccess(nextUnit, courses),
    retryHref: retryHref(big.slug, next),
    pathHref: PATH_HREF,
  };
}

/** Under this many points from the bar, the miss is worth calling close. */
const CLOSE_GAP = 10;

/**
 * Renders siblings, not a wrapper, like `DrillResult`: the verdict card, "See details" (the full
 * report, `children`, opens below) and a button bar stuck to the bottom of the page's own column
 * in place of `ResultsAction`. The verdict is said in words (the heading and the score line); the
 * pictures only support it, so it never depends on colour.
 */
export function BigExerciseResult({
  view,
  children,
}: {
  view: BigExerciseView;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const headingId = useId();
  const detailsId = useId();
  const { passed, score, bar, weakest, issue } = view;
  // Passed, and the unit that would open is one the user's plan does not include.
  const proNext = passed && view.nextUnit !== null && view.nextUnitAccess === "locked";
  // The unit a pass can name and lead to: none after the last unit, or while the plan is unknown.
  const openNext = view.nextUnitAccess === "open" ? view.nextUnit : null;
  const focus = weakest ? `${weakest.label}: ${weakest.score} out of 100` : issue?.label;

  return (
    <>
      <section
        aria-labelledby={headingId}
        className="card flex flex-col items-center gap-2 text-center"
      >
        {passed ? (
          <>
            <UnitComplete size={200} />
            <h1 id={headingId} className="font-display text-3xl leading-tight font-semibold">
              Unit {view.unit} complete
            </h1>
            <p className="text-[17px] font-semibold text-ink tabular-nums">
              You scored {score}. You needed {bar}.
            </p>
            {(!view.nextUnit || proNext || openNext) && (
              <p className="text-sm text-balance text-muted">
                {!view.nextUnit
                  ? "That was the last unit. You finished the whole path."
                  : proNext
                    ? `Unit ${view.nextUnit} is part of SpeakUp Pro.`
                    : `Unit ${view.nextUnit} is now open on your path.`}
              </p>
            )}
          </>
        ) : (
          <>
            <div className="flex items-end justify-center">
              {/* Small on purpose: the card under it has to fit a 667 px tall phone. */}
              <TryAgain size={112} />
              <Mascot mood="thinking" size={56} className="-ml-3" />
            </div>
            <h1 id={headingId} className="font-display text-3xl leading-tight font-semibold">
              Not yet
            </h1>
            <p className="text-[17px] font-semibold text-ink tabular-nums">
              You scored {score}. You need {bar} to pass.
            </p>
            <p className="text-sm text-balance text-muted">
              {bar - score <= CLOSE_GAP
                ? "That was close. One more take could do it."
                : focus
                  ? "Work on the one thing below, then go again."
                  : "Take a breath, then go again."}
            </p>
            {focus && (
              <div className="mt-2 flex w-full flex-col gap-1.5 rounded-3xl border border-line bg-card p-4 text-left">
                <h2 className="eyebrow">Work on this first</h2>
                <p className="font-display text-xl font-semibold tabular-nums">{focus}</p>
                {issue && (
                  <>
                    <p className="text-sm text-muted italic">{issue.evidence}</p>
                    <p className="text-ink">
                      <span className="font-bold text-brand">Try this: </span>
                      {issue.tip}
                    </p>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </section>

      <button
        type="button"
        aria-expanded={open}
        aria-controls={detailsId}
        onClick={() => setOpen((o) => !o)}
        className="link -my-3 inline-flex min-h-11 items-center gap-1.5 self-center px-3 text-sm font-bold"
      >
        {open ? "Hide details" : "See details"}
        <Icon name={open ? "arrowUp" : "arrowDown"} className="size-4" />
      </button>
      {/* Always in the page so aria-controls points at something; filled only when open. */}
      <div id={detailsId} hidden={!open}>
        {open && children}
      </div>

      {/* `-mb-10` takes back the page's bottom padding, as in `DrillResult`, so the first screen
          of a 667 px tall phone is spent on the verdict. The bar pads itself above the home
          indicator. */}
      <div
        className={`sticky bottom-0 z-10 -mx-4 -mb-10 grid gap-3 border-t border-line bg-page/90 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md ${
          passed && !proNext ? "" : "grid-cols-2"
        }`}
      >
        {proNext ? (
          // The pass is real, but the plan stops here: offer the plans, never a unit that would
          // turn out to be closed.
          <>
            <Link
              href={PRICING_HREF}
              className="btn btn-primary px-3 text-center text-[15px] leading-tight"
            >
              See Pro plans
            </Link>
            <Link
              href={view.pathHref}
              className="btn btn-secondary px-3 text-center text-[15px] leading-tight"
            >
              Back to the path
            </Link>
          </>
        ) : passed ? (
          <Link href={view.pathHref} className="btn btn-primary w-full text-center leading-tight">
            {openNext ? `Continue to Unit ${openNext}` : "Back to the path"}
            {openNext && <Icon name="chevronRight" className="size-5" />}
          </Link>
        ) : (
          <>
            <Link href={view.retryHref} className="btn btn-primary px-3 text-[15px]">
              <Icon name="retry" className="size-5" />
              Try again
            </Link>
            {/* Two lines on a 320 px phone rather than a cut-off label. */}
            <Link
              href={view.pathHref}
              className="btn btn-secondary px-3 text-center text-[15px] leading-tight"
            >
              Back to the path
            </Link>
          </>
        )}
      </div>
    </>
  );
}
