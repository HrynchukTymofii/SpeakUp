import {
  DRILL_DEFAULTS,
  evaluateDrillTarget,
  pathUnitOfLesson,
  PROBLEM_THRESHOLDS,
  type AttemptResult,
  type CoursesResponse,
  type DrillMetric,
  type DrillTarget,
  type Metrics,
} from "@speakup/shared";

/**
 * The short result of one drill inside a Path lesson: the lesson's one number against its target.
 * A lesson is several short recordings in a row, and a full report after each would bury the one
 * thing the lesson trains, so the results page shows this first and keeps the report one tap away.
 */
export interface DrillResultView {
  /** The metric's name, e.g. "Pace". */
  label: string;
  /** The measured value with its unit, e.g. "148 words/min". */
  valueText: string;
  /** The limits it was held to, e.g. "target 130 to 160". */
  targetText: string;
  met: boolean;
  /** One sentence: what happened, and what to change when the target was missed. */
  sentence: string;
  /** The lesson step the exercise is on, to record it again. */
  retryHref: string;
  /** Where the lesson goes on. */
  nextHref: string;
}

type Courses = CoursesResponse["courses"];

const PATH_HREF = "/app";
const LESSON_HREF = /^\/app\/lessons\/([^/?#]+)(?:\?step=(\d+))?$/;

interface MetricText {
  label: string;
  value: (value: number) => string;
  /** Appended to a limit, e.g. "%" in "target 70% or more". */
  limitUnit: string;
  /**
   * For a rate whose default limit is one shown step under a round line (1.9 for "under 2"): the
   * limit and the line. The target then reads "fewer than 2 a minute", which is the same rule and
   * what the lesson asked for; "1.9 or fewer" is hard to read on a phone.
   */
  under?: { limit: number; line: number };
  met: string;
  /** Under the minimum. */
  low: string;
  /** Over the maximum. */
  high: string;
  /**
   * For a rate over the maximum because of a single slip: one "um" in a 30-second take is 2.0 a
   * minute and misses the target, but it is not "too many". `count` is how many the take had.
   */
  highOnce?: { count: (metrics: Metrics) => number | undefined; sentence: string };
}

const perMinute = (value: number) => `${value} per minute`;
const percent = (value: number) => `${value}%`;
const outOf100 = (value: number) => `${value} out of 100`;

/** Every metric has both miss sentences, so a lesson may set either limit without a blank line. */
const METRIC_TEXT: Record<DrillMetric, MetricText> = {
  pace: {
    label: "Pace",
    value: (value) => `${value} words/min`,
    limitUnit: "",
    met: "Your pace stayed inside the target range.",
    low: "A little slow: pick up the pace slightly on the next take.",
    high: "A little fast: slow down and let each sentence end land.",
  },
  fillers: {
    label: "Filler words",
    value: perMinute,
    limitUnit: "",
    under: { limit: DRILL_DEFAULTS.fillers.max, line: PROBLEM_THRESHOLDS.fillersPerMinute },
    met: "Hardly a filler: your pauses did the work.",
    low: "Hardly a filler: your pauses did the work.",
    high: "Too many fillers: close your mouth and pause where one wants out.",
    highOnce: {
      count: (metrics) => metrics.fillers.count,
      sentence: "One filler in a short take. Try it once more and let a pause do the work.",
    },
  },
  punctuation: {
    label: "Pauses at punctuation",
    value: percent,
    limitUnit: "%",
    met: "You paused at the marks, so every sentence had room.",
    low: "Some commas and full stops went by without a pause: stop briefly at each one.",
    high: "You paused at the marks, so every sentence had room.",
  },
  hesitations: {
    label: "Hesitations",
    value: perMinute,
    limitUnit: "",
    under: { limit: DRILL_DEFAULTS.hesitations.max, line: PROBLEM_THRESHOLDS.hesitationsPerMinute },
    met: "You kept going without stalling.",
    low: "You kept going without stalling.",
    high: "A few stalls mid-sentence: finish the thought, pause, then carry on.",
    highOnce: {
      count: (metrics) => metrics.pauses.hesitationCount,
      sentence:
        "One stall in a short take. Try it once more and finish each thought before you pause.",
    },
  },
  voice: {
    label: "Voice variety",
    value: outOf100,
    limitUnit: "",
    met: "Your voice moved, so the take sounded alive.",
    low: "Your voice stayed fairly flat: lean on one key word in each sentence.",
    high: "Your voice moved, so the take sounded alive.",
  },
  content: {
    label: "Content",
    value: outOf100,
    limitUnit: "",
    met: "Your point came through clearly.",
    low: "The point got a little lost: say it in one sentence first, then back it up.",
    high: "Your point came through clearly.",
  },
  accuracy: {
    label: "Reading accuracy",
    value: percent,
    limitUnit: "%",
    met: "You read the text almost word for word.",
    low: "A few words were skipped or changed: read a touch slower and finish every word.",
    high: "You read the text almost word for word.",
  },
  hedges: {
    label: "Hedges",
    value: (value) => `${value} ${value === 1 ? "hedge" : "hedges"}`,
    limitUnit: "",
    met: "You said it plainly, without cushioning.",
    low: "You said it plainly, without cushioning.",
    high: "Too many hedges: drop “I think” and “kind of”, and just say it.",
  },
};

function targetText(text: MetricText, min?: number, max?: number): string {
  const unit = text.limitUnit;
  if (min !== undefined && max !== undefined) return `target ${min} to ${max}${unit}`;
  if (min !== undefined) return `target ${min}${unit} or more`;
  // Only the default limit stands for the line; a lesson's own maximum is printed as it is.
  if (max !== undefined && max === text.under?.limit) {
    return `target fewer than ${text.under.line} a minute`;
  }
  if (max !== undefined) return `target ${max}${unit} or fewer`;
  return "no target";
}

/** The lesson (and step, if any) an in-app lesson link points at. */
function parseLessonHref(href: string | undefined): { slug: string; step: number | null } | null {
  const match = href ? LESSON_HREF.exec(href) : null;
  if (!match?.[1]) return null;
  return { slug: match[1], step: match[2] === undefined ? null : Number(match[2]) };
}

/** The Path lesson's drill target; undefined for a Library lesson and for a unit's big lesson. */
function drillTargetOf(lessonSlug: string): DrillTarget | undefined {
  return pathUnitOfLesson(lessonSlug)?.lessons.find((lesson) => lesson.slug === lessonSlug)?.target;
}

/**
 * True when `next` leads back into a Path lesson, i.e. the recording was a Path drill. The results
 * page knows this before the course list has loaded, so it can wait for the short result instead
 * of flashing the full report first.
 */
export function isPathLessonHref(next: string | undefined): boolean {
  const lesson = parseLessonHref(next);
  return lesson !== null && drillTargetOf(lesson.slug) !== undefined;
}

/**
 * The short result for a recording of `exerciseSlug`, or null when it has none and the page shows
 * the full report: the exercise isn't in a Path lesson (Library, practice, a unit's big exercise),
 * or the lesson's metric wasn't measured in this take.
 *
 * `next` is the results page's way back, `/app/lessons/<slug>?step=N` after a lesson exercise:
 * step N is the one after the exercise, so Retry is step N - 1. Opened without it (from the
 * history), Retry starts the lesson and Next returns to the Path.
 */
export function drillResultFor(
  exerciseSlug: string,
  courses: Courses,
  result: Pick<AttemptResult, "metrics" | "feedback">,
  next: string | undefined,
): DrillResultView | null {
  for (const course of courses) {
    for (const lesson of course.lessons) {
      if (!lesson.exerciseSlugs?.includes(exerciseSlug)) continue;
      const target = drillTargetOf(lesson.slug);
      if (!target) continue;

      const verdict = evaluateDrillTarget(target, result.metrics, result.feedback);
      if (!verdict) return null;

      const text = METRIC_TEXT[verdict.metric];
      const tooLow = verdict.min !== undefined && verdict.value < verdict.min;
      const tooHigh =
        text.highOnce?.count(result.metrics) === 1 ? text.highOnce.sentence : text.high;
      const lessonHref = `/app/lessons/${lesson.slug}`;
      const from = parseLessonHref(next);
      // The step after this exercise, when `next` is a later step of this same lesson.
      const stepAfter = from?.slug === lesson.slug ? (from.step ?? 0) : 0;

      return {
        label: text.label,
        valueText: text.value(verdict.value),
        targetText: targetText(text, verdict.min, verdict.max),
        met: verdict.met,
        sentence: verdict.met ? text.met : tooLow ? text.low : tooHigh,
        retryHref: stepAfter >= 1 ? `${lessonHref}?step=${stepAfter - 1}` : lessonHref,
        nextHref: next ?? PATH_HREF,
      };
    }
  }
  return null;
}
