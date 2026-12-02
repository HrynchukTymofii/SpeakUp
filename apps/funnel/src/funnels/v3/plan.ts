/**
 * What the result screens and paywalls say back from the answers: "you said → your plan" rows, the last-time /
 * next-time pair, the week-by-week plan. Pure and tested; every answer has a fallback, so a skipped question never
 * leaves a hole.
 *
 * The drills named here are the ones the v2 paywall already promises (v1/paywall-v2.ts FOCUS, PW2.unlock): keep
 * them in step with what the app really does.
 */
import { cap, list, lower, str } from "./engine.ts";
import { READING_COPY, ranked } from "./gap/score.ts";
import { HAPPENED, WHERE } from "./moment/flow.ts";
import { TRIED, minutes, nextYour, soundGoal } from "./shared.ts";
import type { Answers } from "./types.ts";

/** The drill that answers each thing that happened in the moment. */
const DRILL: Record<string, string> = {
  blank: "Simple structures (point, reason, example), so you always know what comes next.",
  rushed: "Pace drills with your words per minute, until slower feels natural.",
  quiet: "Breathing and warm-ups that steady your voice before you speak.",
  rambled: "Say your point first, then explain. Short drills that make it a habit.",
  cut: "Hold-the-floor drills: finishing your sentence when someone talks over you.",
  silent: "Quick-answer drills that train you to start before the perfect word arrives.",
};

export interface PlanRow {
  /** The visitor's own answer, in their words. */
  said: string;
  /** What the plan does about it. */
  plan: string;
}

/** The Moment: up to four rows, each from one answer. */
export function momentRows(a: Answers): PlanRow[] {
  const happened = HAPPENED.filter((h) => list(a, "happened").includes(h.v)).slice(0, 2);
  const tried = TRIED.find((t) => t.v !== "none" && list(a, "tried").includes(t.v));
  const min = minutes(a);
  return [
    ...(happened.length
      ? happened.map((h) => ({ said: h.t, plan: DRILL[h.v] }))
      : [{ said: "It didn’t come out the way I meant it", plan: DRILL.rambled }]),
    ...(tried
      ? [
          {
            said: `I tried ${lower(tried.t)}`,
            plan: "Every drill is spoken and played back, so the practice happens where the problem does.",
          },
        ]
      : []),
    {
      said: `${min} minutes a day, to sound ${soundGoal(a)}`,
      plan: `A ${min}-minute session each day: a warm-up, one drill and a short recording.`,
    },
  ];
}

/** The Moment's before / after pair, both in the visitor's own terms. */
export function lastNext(a: Answers): { last: string; next: string } {
  const where = WHERE[str(a, "where")];
  const happened = HAPPENED.find((h) => list(a, "happened").includes(h.v));
  const line = happened?.line ?? "You knew what to say. It didn’t come out.";
  return {
    last: where && happened ? `${cap(where.in)}, ${lower(line)}` : line,
    next: `You say it once, ${soundGoal(a)}.`,
  };
}

/** The Gap: four weeks, the two weakest readings first, then pressure, then the visitor's own moment. */
export function gapWeeks(a: Answers): [string, string][] {
  const [first, second] = ranked(a);
  return [
    [READING_COPY[first].name, READING_COPY[first].drill],
    [READING_COPY[second].name, READING_COPY[second].drill],
    [
      "Under pressure",
      "Rapid-fire questions with a timer, so a pause stops feeling like a failure.",
    ],
    ["Your moment", `${cap(nextYour(a))}, rehearsed out loud from start to finish.`],
  ];
}
