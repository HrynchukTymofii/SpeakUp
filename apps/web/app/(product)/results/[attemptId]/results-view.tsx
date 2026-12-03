"use client";

import {
  AnalysisErrorCode,
  detectProblems,
  type AnalysisStage,
  type AttemptResult,
  type Exercise,
} from "@speakup/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BackLink } from "@/components/back-link";
import { BigExerciseResult, bigExerciseResultFor } from "@/components/big-exercise-result";
import { DrillResult } from "@/components/drill-result";
import { Mascot } from "@/components/mascot";
import { track } from "@/funnel/analytics";
import { ResultsReport } from "@/components/results-report";
import { ResultsAction } from "@/components/results-summary";
import { COURSE_META, DEFAULT_META, PROBLEM_LABEL } from "@/learn/catalog";
import { drillResultFor, isPathLessonHref } from "@/learn/drill-result";
import { lessonsFixing } from "@/learn/personalize";
import { TONE_SURFACE } from "@/learn/tone";
import { learnKeys } from "@/learn/use-learn-data";
import { pathKey } from "@/learn/use-path-data";
import { ApiClientError } from "@/lib/api";
import { MAX_POLL_MS, nextPollDelay, RESULT_WAIT_S } from "@/lib/poll";
import { continueLabel, primaryAction } from "@/lib/report-summary";
import { useApi } from "@/lib/use-api";
import { Icon } from "@/components/icons";

const FAILURE_MESSAGE: Record<string, string> = {
  [AnalysisErrorCode.NO_SPEECH]:
    "We couldn’t hear enough speech in this recording. Check that the right microphone is selected, then record again a little closer to it.",
  [AnalysisErrorCode.STT_FAILED]:
    "We couldn’t process the audio of this recording. Please record it again.",
};
const GENERIC_FAILURE = "Something went wrong while analyzing this recording. Please try again.";

/** Progress steps shown while the worker runs. "queued" shows Transcribing as up next. */
function progressSteps(stage: AnalysisStage) {
  const order: AnalysisStage[] = ["awaiting_upload", "queued", "transcribing", "analyzing"];
  const at = order.indexOf(stage);
  return [
    { label: "Uploaded", done: at >= 1, active: at === 0 },
    { label: "Transcribing", done: at >= 3, active: at === 1 || at === 2 },
    { label: "Analyzing", done: false, active: at === 3 },
  ];
}

export function ResultsView({ attemptId, next }: { attemptId: string; next?: string }) {
  const api = useApi();
  const queryClient = useQueryClient();
  const [timedOut, setTimedOut] = useState(false);
  // When the current wait started: polling slows down as it grows (lib/poll.ts).
  const [waitStartedAt, setWaitStartedAt] = useState(() => Date.now());

  // Give up polling after a minute so a stuck job doesn't poll forever; "Check again" restarts it.
  useEffect(() => {
    if (timedOut) return;
    const timer = setTimeout(() => setTimedOut(true), MAX_POLL_MS);
    return () => clearTimeout(timer);
  }, [timedOut]);

  // How long the last request took: a held one means the API is long-polling for us.
  const lastRequestMs = useRef(0);

  const query = useQuery({
    queryKey: ["attempt", attemptId],
    queryFn: async () => {
      const started = Date.now();
      // The first load answers at once (the page has something to show); after that the API
      // holds each request until the worker changes the attempt (lib/poll.ts).
      const wait = lastRequestMs.current === 0 ? 0 : RESULT_WAIT_S;
      const data = await api.getAttempt(attemptId, wait);
      lastRequestMs.current = Math.max(1, Date.now() - started);
      return data;
    },
    retry: (count, err) => !(err instanceof ApiClientError && err.status < 500) && count < 2,
    // Keep asking until the worker finishes; a finished attempt never changes, so stop then.
    refetchInterval: (q) => {
      const stage = q.state.data?.stage;
      if (stage === "completed" || stage === "failed" || timedOut) return false;
      return nextPollDelay(Date.now() - waitStartedAt, lastRequestMs.current);
    },
  });

  // Once per attempt, when the analysis has an outcome (the page may have waited for it).
  const outcome = query.data?.stage === "completed" || query.data?.stage === "failed";
  const tracked = useRef<string | null>(null);
  useEffect(() => {
    const data = query.data;
    if (!outcome || !data || tracked.current === attemptId) return;
    tracked.current = attemptId;
    track("results_viewed", {
      status: data.stage,
      exercise: data.exercise.slug,
      score: data.result?.overallScore,
    });
    // The Path (done lessons, a passed unit, today's minutes, the streak) and the history are
    // derived from attempts, and this one just got its outcome: reload them, so the home the
    // user returns to is already up to date.
    void queryClient.invalidateQueries({ queryKey: pathKey });
    void queryClient.invalidateQueries({ queryKey: learnKeys.attempts });
  }, [outcome, query.data, attemptId, queryClient]);

  const backLink = <BackLink href={next ?? "/app"}>Back</BackLink>;
  const continueButton = next && (
    <Link href={next} className="btn btn-primary w-full">
      {continueLabel(next)}
    </Link>
  );

  if (query.isPending) return <p className="text-muted">Loading results…</p>;

  if (query.isError) {
    const notFound = query.error instanceof ApiClientError && query.error.status === 404;
    return (
      <>
        {backLink}
        <p role="alert" className="font-medium text-danger">
          {notFound
            ? "This recording doesn’t exist."
            : `Couldn’t load results: ${query.error.message}`}
        </p>
      </>
    );
  }

  const { stage, attempt, exercise, result } = query.data;

  if (stage === "completed" && result) {
    return (
      <>
        {backLink}
        <CompletedResults exercise={exercise} result={result} topic={attempt.topic} next={next} />
      </>
    );
  }

  if (stage === "failed") {
    return (
      <>
        {backLink}
        <div role="alert" className="flex flex-col gap-3 rounded-[28px] bg-rose p-6 text-on-pastel">
          <Mascot mood="thinking" size={72} />
          <h1 className="font-display text-2xl font-semibold">
            We couldn’t analyze this recording
          </h1>
          <p className="text-on-pastel-muted">
            {FAILURE_MESSAGE[attempt.errorCode ?? ""] ?? GENERIC_FAILURE}
          </p>
        </div>
        {continueButton}
      </>
    );
  }

  // Still running: staged progress.
  return (
    <>
      {backLink}
      <div className="card flex flex-col gap-5 p-6">
        <Mascot mood="thinking" size={96} />
        <h1 className="font-display text-2xl font-semibold">Analyzing your recording…</h1>
        <ol className="flex flex-col gap-2" aria-live="polite">
          {progressSteps(stage).map(({ label, done, active }) => {
            return (
              <li key={label} className="flex items-center gap-3 text-sm">
                <span
                  aria-hidden
                  className={`flex size-6 shrink-0 items-center justify-center rounded-full ${
                    done
                      ? "bg-sage text-on-pastel"
                      : active
                        ? "animate-pulse bg-peach"
                        : "border-[1.5px] border-line-2"
                  }`}
                >
                  {done && <Icon name="check" className="size-3.5" strokeWidth={2.5} />}
                </span>
                <span className={active ? "font-bold text-ink" : "text-muted"}>{label}</span>
              </li>
            );
          })}
        </ol>
        {timedOut && (
          <div className="flex flex-col items-start gap-2 text-sm text-muted">
            <p>This is taking longer than usual.</p>
            <button
              type="button"
              onClick={() => {
                setTimedOut(false);
                setWaitStartedAt(Date.now());
                void query.refetch();
              }}
              className="btn btn-secondary btn-sm"
            >
              Check again
            </button>
          </div>
        )}
      </div>
    </>
  );
}

type LessonLink = ReturnType<typeof lessonsFixing>[number];

/**
 * A finished analysis: the report, plus one button stuck to the bottom of the screen. The
 * lessons that fix this recording's problems come from the course list, so the button and the
 * list inside the details fill in once it has loaded.
 *
 * A drill inside a Path lesson opens on its short result instead (`DrillResult`): the report
 * moves behind "See full report", and Retry / Next take the place of the bottom button. A unit's
 * big exercise opens on its verdict (`BigExerciseResult`): unit complete, or not yet and what to
 * work on, with the report behind "See details".
 */
function CompletedResults({
  exercise,
  result,
  topic,
  next,
}: {
  exercise: Exercise;
  result: AttemptResult;
  topic: string | null;
  next?: string;
}) {
  const api = useApi();
  const courses = useQuery({ queryKey: ["courses"], queryFn: () => api.getCourses() });
  const links = courses.data
    ? lessonsFixing(
        detectProblems(result.metrics, result.feedback),
        courses.data.courses.map((c) => ({
          ...c,
          lessons: c.lessons.map((l) => ({ ...l, exerciseSlugs: l.exerciseSlugs ?? [] })),
        })),
      )
    : [];
  const first = links[0];
  const nextLesson = first
    ? { href: `/app/lessons/${first.lesson.slug}`, title: first.lesson.title }
    : null;
  const action = primaryAction({ next, nextLesson });
  // The verdict is known from the catalog alone. The course list adds the user's plan: whether
  // the unit a pass leads to is one they can open.
  const big = bigExerciseResultFor(exercise.slug, result, next, courses.data?.courses);
  const drill = courses.data
    ? drillResultFor(exercise.slug, courses.data.courses, result, next)
    : null;

  // Which lesson an exercise belongs to comes with the course list. Coming from a Path lesson,
  // wait for it, so the full report doesn't flash before the short result replaces it. A passed
  // big exercise waits too: until the plan is known it can't say whether the next unit is open,
  // and it must not promise a unit and then take it back.
  const passNeedsPlan = big?.passed === true && big.nextUnit !== null;
  if (courses.isPending && (isPathLessonHref(next) || passNeedsPlan)) {
    return <p className="text-muted">Loading results…</p>;
  }

  const report = (
    <ResultsReport
      exercise={exercise}
      result={result}
      topic={topic}
      // The short result on top holds the page's h1; the report under it steps down to h2.
      headingLevel={big || drill ? 2 : 1}
      // It is already behind the short result's own button: open in full, with no second one.
      expanded={Boolean(big || drill)}
      // Without `next` the bottom button already is this lesson: don't offer it twice.
      nextLesson={next ? nextLesson : null}
      detailsExtra={links.length > 0 && <FixWithLessons links={links} />}
    />
  );

  if (big) return <BigExerciseResult view={big}>{report}</BigExerciseResult>;
  if (drill) return <DrillResult drill={drill}>{report}</DrillResult>;

  return (
    <>
      {report}
      <ResultsAction href={action.href} label={action.label} />
    </>
  );
}

/** Each problem found in this recording, linked to the lesson that fixes it. */
function FixWithLessons({ links }: { links: LessonLink[] }) {
  return (
    <section className="card flex flex-col gap-3" aria-labelledby="fix-heading">
      <h2 id="fix-heading" className="font-display text-xl font-semibold">
        Fix it with a lesson
      </h2>
      <ul className="flex flex-col gap-2">
        {links.map(({ problem, lesson, course }) => {
          const meta = COURSE_META[course.slug] ?? DEFAULT_META;
          return (
            <li key={lesson.slug}>
              <Link
                href={`/app/lessons/${lesson.slug}`}
                className="surface flex items-center gap-3 rounded-[20px] p-3 shadow-soft-sm transition-colors hover:bg-card-2"
              >
                <span
                  aria-hidden
                  className={`flex size-11 shrink-0 items-center justify-center rounded-2xl text-brand ${TONE_SURFACE[meta.tone]}`}
                >
                  <Icon name={meta.icon} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-bold">{lesson.title}</span>
                  <span className="text-xs font-semibold text-muted">
                    Fixes: {PROBLEM_LABEL[problem].toLowerCase()}
                  </span>
                </span>
                {lesson.locked && <span className="pill bg-card text-muted">Pro</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
