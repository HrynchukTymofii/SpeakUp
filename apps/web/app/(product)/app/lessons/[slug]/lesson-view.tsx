"use client";

import { ErrorCode, pathUnitOfLesson, type Exercise, type LessonResponse } from "@speakup/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import Markdown from "react-markdown";
import { BackLink } from "@/components/back-link";
import { ExerciseRecorder } from "@/components/exercise-recorder";
import { Icon } from "@/components/icons";
import { Mascot } from "@/components/mascot";
import { track } from "@/funnel/analytics";
import { CONFIDENCE_COURSE, findLocalLesson } from "@/learn/catalog";
import { lessonDoneVerdict } from "@/learn/lesson-done";
import { lessonNav, type LessonNav } from "@/learn/lesson-nav";
import { splitLessonBody } from "@/learn/lesson-steps";
import { usePathProgress } from "@/learn/use-path-data";
import { ApiClientError } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { LocalLessonView } from "./local-lessons";
import { StoryWriter } from "./story-writer";

function LessonBackLink({ nav }: { nav: LessonNav }) {
  return <BackLink href={nav.backHref}>{nav.backLabel}</BackLink>;
}

export function LessonView({ slug, startStep = 0 }: { slug: string; startStep?: number }) {
  const local = findLocalLesson(slug);
  if (local) {
    return (
      <>
        <LessonBackLink nav={lessonNav(slug, CONFIDENCE_COURSE.slug)} />
        <LocalLessonView lesson={local} />
      </>
    );
  }
  return <RecordedLesson slug={slug} startStep={startStep} />;
}

function RecordedLesson({ slug, startStep }: { slug: string; startStep: number }) {
  const api = useApi();
  const lesson = useQuery({
    queryKey: ["lesson", slug],
    queryFn: () => api.getLesson(slug),
    // A 403/404 won't change by retrying — fail fast so the user sees the right screen.
    retry: (count, err) => !(err instanceof ApiClientError && err.status < 500) && count < 1,
  });

  if (lesson.isPending) return <p className="text-muted">Loading lesson…</p>;

  if (lesson.isError) {
    const err = lesson.error;
    // The lesson didn't load, so its course is unknown: the slug alone says path or Library.
    const nav = lessonNav(slug);
    if (err instanceof ApiClientError && err.code === ErrorCode.LESSON_LOCKED) {
      return (
        <>
          <LessonBackLink nav={nav} />
          <LockedLesson />
        </>
      );
    }
    const notFound = err instanceof ApiClientError && err.status === 404;
    return (
      <>
        <LessonBackLink nav={nav} />
        <p role="alert" className="font-medium text-danger">
          {notFound ? "This lesson doesn’t exist." : `Couldn’t load the lesson: ${err.message}`}
        </p>
      </>
    );
  }

  return <LessonStepper lesson={lesson.data.lesson} startStep={startStep} />;
}

type Step =
  | { kind: "read"; title: string; body: string }
  | { kind: "write-story" }
  | { kind: "exercise"; exercise: Exercise; number: number; of: number }
  | { kind: "done" };

/** Lessons where the user writes something of their own (never the AI) before recording it. */
const WRITING_LESSONS = new Set(["your-story"]);

function buildSteps(lesson: LessonResponse["lesson"]): Step[] {
  const steps: Step[] = splitLessonBody(lesson.body).map((s) => ({ kind: "read", ...s }));
  if (WRITING_LESSONS.has(lesson.slug)) steps.push({ kind: "write-story" });
  lesson.exercises.forEach((exercise, i) =>
    steps.push({ kind: "exercise", exercise, number: i + 1, of: lesson.exercises.length }),
  );
  steps.push({ kind: "done" });
  return steps;
}

/**
 * One card at a time, like a learning app: why it matters → example → try this → each
 * exercise → done. A progress bar shows how far along the lesson the user is.
 */
function LessonStepper({
  lesson,
  startStep,
}: {
  lesson: LessonResponse["lesson"];
  startStep: number;
}) {
  const steps = buildSteps(lesson);
  const clamp = (i: number) => Math.min(Math.max(i, 0), steps.length - 1);
  const [index, setIndex] = useState(() => clamp(startStep));
  const step: Step = steps[index] ?? { kind: "done" };
  const next = () => setIndex((i) => clamp(i + 1));
  const back = () => setIndex((i) => clamp(i - 1));
  // After an exercise's results, "Continue lesson" comes back to the step after it.
  const afterExercise = `/app/lessons/${lesson.slug}?step=${index + 1}`;
  const nav = lessonNav(lesson.slug, lesson.course.slug);

  return (
    <>
      <div className="flex items-center gap-3">
        {/* 44 px tap area; -ml-2.5 lines the icon itself up with the page's left edge. */}
        <Link
          href={nav.closeHref}
          aria-label="Close lesson"
          className="link -ml-2.5 flex size-11 shrink-0 items-center justify-center"
        >
          <Icon name="close" />
        </Link>
        <div
          role="progressbar"
          aria-label="Lesson progress"
          aria-valuemin={1}
          aria-valuemax={steps.length}
          aria-valuenow={index + 1}
          className="h-3 flex-1 overflow-hidden rounded-full bg-card-2"
        >
          <div
            className="h-full rounded-full bg-ink transition-[width] duration-300"
            style={{ width: `${((index + 1) / steps.length) * 100}%` }}
          />
        </div>
      </div>

      <header className="flex flex-col gap-1">
        <p className="eyebrow">{nav.eyebrow ?? lesson.course.title}</p>
        <h1 className="font-display text-[30px] leading-[1.05] font-semibold tracking-tight">
          {lesson.title}
        </h1>
      </header>

      {/* key: each step mounts fresh (resets the recorder, replays the entry animation). */}
      <div key={index} className="funnel-forward flex flex-col gap-4">
        {step.kind === "read" && (
          <ReadStep
            title={step.title}
            body={step.body}
            videoUrl={index === 0 ? lesson.videoUrl : null}
          />
        )}
        {step.kind === "write-story" && <StoryWriter />}
        {step.kind === "exercise" && (
          <ExerciseStep
            exercise={step.exercise}
            number={step.number}
            of={step.of}
            next={afterExercise}
          />
        )}
        {step.kind === "done" && (
          <DoneStep lesson={lesson} nav={nav} steps={steps} onStep={setIndex} />
        )}
      </div>

      {step.kind !== "done" && (
        <StepNav onBack={index > 0 ? back : undefined} onNext={next}>
          {step.kind === "exercise"
            ? step.number < step.of
              ? "Next exercise"
              : "Finish lesson"
            : "Continue"}
        </StepNav>
      )}
    </>
  );
}

function StepNav({
  onBack,
  onNext,
  children,
}: {
  onBack?: () => void;
  onNext: () => void;
  children: ReactNode;
}) {
  return (
    <div className="flex gap-2">
      {onBack && (
        <button type="button" onClick={onBack} className="btn btn-secondary px-5" aria-label="Back">
          ←
        </button>
      )}
      <button type="button" onClick={onNext} className="btn btn-primary flex-1">
        {children}
      </button>
    </div>
  );
}

/** Each section gets its own surface, so "example" and "try this" are recognizable at a glance. */
const STEP_SURFACE: Record<string, string> = {
  Example: "surface rounded-[28px] p-5 shadow-soft",
  "Try this": "rounded-[28px] bg-lav p-5 text-on-pastel shadow-soft-sm",
};

function ReadStep({
  title,
  body,
  videoUrl,
}: {
  title: string;
  body: string;
  videoUrl: string | null;
}) {
  const pastel = title in STEP_SURFACE;
  return (
    <>
      {videoUrl && (
        // MVP: a plain video file URL. Later: CloudFront-hosted HLS (SPEC §5).
        <video
          src={videoUrl}
          controls
          preload="metadata"
          className="aspect-video w-full rounded-3xl bg-black shadow-soft"
        />
      )}
      <section className={STEP_SURFACE[title] ?? "card"}>
        {title && (
          <p
            className={`mb-2 text-[11.5px] font-extrabold tracking-[0.12em] uppercase ${pastel ? "text-on-pastel-muted" : "text-muted"}`}
          >
            {title}
          </p>
        )}
        {/* react-markdown renders to React elements and ignores raw HTML by default (no XSS). */}
        <article className={pastel ? "lesson-body lesson-body-pastel" : "lesson-body"}>
          <Markdown>{body}</Markdown>
        </article>
      </section>
    </>
  );
}

function ExerciseStep({
  exercise,
  number,
  of,
  next,
}: {
  exercise: Exercise;
  number: number;
  of: number;
  next: string;
}) {
  return (
    <div className="card flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <span className="pill bg-lav text-on-pastel uppercase">
          Exercise {number} of {of} · {exercise.type === "read_aloud" ? "Read aloud" : "Speak"}
        </span>
        <span className="text-xs font-semibold text-muted">up to {exercise.maxDurationSec}s</span>
      </div>
      <p className="font-display text-lg leading-snug font-semibold">{exercise.prompt}</p>
      {exercise.referenceText && (
        <blockquote className="rounded-3xl bg-card p-5 text-[17px] leading-relaxed font-medium text-ink shadow-soft-sm">
          {exercise.referenceText}
        </blockquote>
      )}
      <ExerciseRecorder exercise={exercise} next={next} />
    </div>
  );
}

/**
 * The step after the exercises. A Library lesson is complete here. A Path lesson is complete only
 * when the Path says so (`lessonDoneVerdict`): the stepper lets the user walk past an exercise, so
 * this step names what is still missing and leads back to it, instead of celebrating a lesson the
 * Path will still show as "Start". An exercise whose recording is still being analyzed is missing
 * too, so the step can ask the Path again before the user records a duplicate.
 */
function DoneStep({
  lesson,
  nav,
  steps,
  onStep,
}: {
  lesson: LessonResponse["lesson"];
  nav: LessonNav;
  steps: Step[];
  onStep: (index: number) => void;
}) {
  const onPath = pathUnitOfLesson(lesson.slug) !== undefined;
  // Asked again on arrival: the copy in the cache may be older than the last recording.
  const path = usePathProgress({ enabled: onPath, fresh: true });
  // Only until the first answer of this visit. The app refetches on window focus and on
  // reconnect; gating on those too would swap the verdict for "Checking…" each time the user
  // comes back to the tab.
  const checking = onPath && (path.isPending || !path.isFetchedAfterMount);
  // The last answer the Path gave, whatever the query's status is now: a refetch that fails later
  // (a phone that resumes offline) must not turn "1 exercise left" into "Lesson complete!". Only
  // when there never was an answer (the API is behind, or the first request failed) nothing can
  // be checked.
  const progress = (onPath && path.data) || null;
  const verdict = lessonDoneVerdict(
    lesson.slug,
    lesson.exercises.map((exercise) => exercise.slug),
    progress,
  );
  const complete = !checking && verdict.kind === "complete";
  const lessonSlug = lesson.slug;
  const courseSlug = lesson.course.slug;

  // "Check again" was tapped and the Path has not answered yet. Not `isFetching`: the label must
  // not change for a refetch the user didn't ask for.
  const [rechecking, setRechecking] = useState(false);
  const checkAgain = () => {
    setRechecking(true);
    void path.refetch().finally(() => setRechecking(false));
  };

  // Once per visit to this step, whatever a later refetch does to `complete`.
  const tracked = useRef(false);
  useEffect(() => {
    if (!complete || tracked.current) return;
    tracked.current = true;
    track("lesson_completed", { lesson: lessonSlug, course: courseSlug });
  }, [complete, lessonSlug, courseSlug]);

  if (checking) {
    return (
      <p role="status" className="text-muted">
        Checking your progress…
      </p>
    );
  }

  if (verdict.kind === "complete") {
    return (
      <div className="flex flex-col items-center gap-4 rounded-[28px] bg-sage p-8 text-center text-on-pastel shadow-soft">
        <Mascot mood="happy" size={110} label="The mascot celebrates" />
        <h2 className="font-display text-3xl font-semibold">Lesson complete!</h2>
        <p className="text-on-pastel-muted">{lesson.title}</p>
        <Link href={nav.doneHref} className="btn w-full bg-on-pastel text-sage hover:opacity-90">
          {nav.doneLabel}
        </Link>
      </div>
    );
  }

  const exerciseSlug = verdict.kind === "missing" ? verdict.missing[0] : verdict.exerciseSlug;
  const stepIndex = steps.findIndex(
    (step) => step.kind === "exercise" && step.exercise.slug === exerciseSlug,
  );
  const exerciseStep = steps[stepIndex];
  const number = exerciseStep?.kind === "exercise" ? exerciseStep.number : 1;
  const left = verdict.kind === "missing" ? verdict.missing.length : 0;
  const best =
    verdict.kind === "not-passed"
      ? progress?.bigExercises.find((big) => big.exerciseSlug === verdict.exerciseSlug)?.best
      : null;

  return (
    <div className="card flex flex-col items-center gap-4 text-center">
      <Mascot mood="thinking" size={96} />
      <h2 className="font-display text-3xl leading-tight font-semibold">
        {verdict.kind === "missing"
          ? `${left} ${left === 1 ? "exercise" : "exercises"} left`
          : "Not passed yet"}
      </h2>
      {verdict.kind === "missing" ? (
        // A recording counts once its analysis is done, so "left" covers both: the Path can't tell
        // a skipped exercise from one that is still being analyzed.
        <p className="text-balance text-muted">
          Not recorded yet, or still being analyzed. This lesson counts on your path once every
          exercise has an analyzed recording.
        </p>
      ) : (
        <>
          {best && (
            <p className="text-[17px] font-semibold text-ink tabular-nums">
              Your best score is {best.score}. You need {best.bar} to pass.
            </p>
          )}
          <p className="text-balance text-muted">
            The next unit opens when this exercise is passed. Go again when you are ready.
          </p>
        </>
      )}
      {stepIndex >= 0 && (
        <button type="button" onClick={() => onStep(stepIndex)} className="btn btn-primary w-full">
          {verdict.kind === "missing" ? `Record exercise ${number}` : "Try again"}
        </button>
      )}
      {verdict.kind === "missing" && (
        <button
          type="button"
          onClick={checkAgain}
          disabled={rechecking}
          className="btn btn-secondary w-full"
        >
          {rechecking ? "Checking…" : "Check again"}
        </button>
      )}
      <Link href={nav.doneHref} className="btn btn-secondary w-full">
        {nav.doneLabel}
      </Link>
    </div>
  );
}

function LockedLesson() {
  return (
    <div className="surface-glow flex flex-col items-start gap-3 rounded-[28px] p-6 shadow-soft">
      <Mascot mood="thinking" size={80} />
      <h1 className="font-display text-2xl leading-tight font-semibold">
        This lesson is part of SpeakUp Pro
      </h1>
      <p className="text-on-pastel-muted">
        Upgrade to unlock every lesson and up to 50 analyses a day.
      </p>
      <Link
        href="/pricing"
        className="btn btn-sm mt-1 bg-on-pastel px-5 text-butter hover:opacity-90"
      >
        See Pro plans
      </Link>
    </div>
  );
}
