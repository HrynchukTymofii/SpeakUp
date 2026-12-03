/**
 * Drill targets: the one number a Path lesson is judged on. A lesson's short result shows that
 * number against its limit instead of the full report, so a drill has a clear "did it" answer.
 *
 * The limits are computed here, from numbers the analysis already stores, so the same recording
 * always gets the same verdict (no LLM call) and the web and the API agree on it.
 */
import { WPM_TARGET, type Feedback, type Metrics, type Skill } from "../analysis.js";
import { PROBLEM_THRESHOLDS } from "../problems.js";
import type { DrillMetric, DrillTarget } from "./catalog.js";

/** Per-minute rates are shown, and judged, with one decimal: this is the step between two values. */
const RATE_STEP = 0.1;

/** The highest shown rate that is still under `threshold`: 1.9 for a threshold of 2. */
function justUnder(threshold: number): number {
  return roundTo(threshold - RATE_STEP, 1);
}

/**
 * The limits a drill uses unless its target overrides them. Every limit is inclusive: a `max` is
 * the highest value that still meets the target. The web prints the fillers and hesitations
 * defaults as the line they sit under ("target fewer than 2 a minute") and the rest as they are
 * ("target 1 or fewer").
 *
 * Fillers, hesitations and hedges are derived from the line at which `detectProblems` starts
 * recommending a lesson, so a take that meets the target is never one the report flags for that
 * same number. `detectProblems` flags them from the threshold itself (`>=`), so the drill's limit
 * is one step under it: "fewer than 2 a minute", "one hedge or none".
 *
 * The two are not the same test, though. A take can miss the target and not be flagged (one
 * filler in a short take: the report wants two before it speaks up); "hesitations" is also
 * flagged for long pauses, which no drill measures; and punctuation shares the report's 70% line
 * but is judged on the rounded percent, so 69.5% is met here and still flagged there.
 */
export const DRILL_DEFAULTS = {
  /** Words per minute. */
  pace: { min: WPM_TARGET.min, max: WPM_TARGET.max },
  /** Fillers per minute: under the rate that flags the "fillers" problem. */
  fillers: { max: justUnder(PROBLEM_THRESHOLDS.fillersPerMinute) },
  /** Percent of the text's commas and sentence ends that got an audible pause. */
  punctuation: { min: PROBLEM_THRESHOLDS.punctuationHonoredShare * 100 },
  /** Hesitations per minute: under the rate that flags the "hesitations" problem. */
  hesitations: { max: justUnder(PROBLEM_THRESHOLDS.hesitationsPerMinute) },
  /** Voice subscore, 0-100. */
  voice: { min: 60 },
  /** Content subscore, 0-100. */
  content: { min: 70 },
  /** Percent of the reference words read correctly. */
  accuracy: { min: 95 },
  /** Hedges in the take: one fewer than the count that flags the "hedges" problem. */
  hedges: { max: PROBLEM_THRESHOLDS.hedges - 1 },
} as const satisfies Record<DrillMetric, { min?: number; max?: number }>;

/** How one take did against a drill target. `min` / `max` are the limits it was held to. */
export interface DrillTargetResult {
  metric: DrillMetric;
  /** The measured number, rounded the way it is shown (see `measure`). */
  value: number;
  min?: number;
  max?: number;
  met: boolean;
}

/** Same floor as `detectProblems`: a few seconds of speech must not inflate a per-minute rate. */
const MIN_RATE_MINUTES = 0.25;

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function subscore(feedback: Feedback, skill: Skill): number | null {
  return feedback.subscores?.find((entry) => entry.skill === skill)?.score ?? null;
}

/**
 * The metric's value in this take, or null when the analysis didn't measure it: read-aloud
 * numbers on free speech, wording on a read-aloud, a subscore the scorer left out (voice on a
 * noisy recording), or a field older analyses don't have.
 *
 * Values are rounded to what the screen shows (whole numbers; one decimal for per-minute rates),
 * and the verdict is taken on the rounded value, so a result never reads "160 of 130-160, missed".
 */
function measure(metric: DrillMetric, metrics: Metrics, feedback: Feedback): number | null {
  switch (metric) {
    case "pace":
      return Math.round(metrics.wpm);
    case "fillers":
      return roundTo(metrics.fillers.perMinute, 1);
    case "punctuation": {
      const marks = metrics.punctuation;
      if (!marks) return null;
      const expected = marks.commas.expected + marks.sentenceEnds.expected;
      if (expected === 0) return null;
      const honored = marks.commas.honored + marks.sentenceEnds.honored;
      return Math.round((honored / expected) * 100);
    }
    case "hesitations": {
      const count = metrics.pauses.hesitationCount;
      if (count === undefined) return null;
      const minutes = Math.max(metrics.durationSec / 60, MIN_RATE_MINUTES);
      return roundTo(count / minutes, 1);
    }
    case "voice":
      return subscore(feedback, "voice");
    case "content":
      return subscore(feedback, "content");
    case "accuracy":
      return metrics.readAloud ? Math.round(metrics.readAloud.accuracyPct) : null;
    case "hedges":
      return metrics.language ? metrics.language.hedges.count : null;
  }
}

/**
 * Judges one analyzed take against a lesson's drill target. Returns null when the target's metric
 * wasn't measured in this take, so the caller can fall back to the full report.
 */
export function evaluateDrillTarget(
  target: DrillTarget,
  metrics: Metrics,
  feedback: Feedback,
): DrillTargetResult | null {
  const value = measure(target.metric, metrics, feedback);
  if (value === null) return null;

  const defaults: { min?: number; max?: number } = DRILL_DEFAULTS[target.metric];
  const min = target.min ?? defaults.min;
  const max = target.max ?? defaults.max;

  const met = (min === undefined || value >= min) && (max === undefined || value <= max);

  // Absent limits are left out (not set to undefined) so the result compares and serializes clean.
  return {
    metric: target.metric,
    value,
    ...(min === undefined ? {} : { min }),
    ...(max === undefined ? {} : { max }),
    met,
  };
}
