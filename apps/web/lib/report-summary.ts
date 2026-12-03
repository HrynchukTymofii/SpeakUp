import type { AttemptResult, Feedback } from "@speakup/shared";

/**
 * What the results page shows before "See details": one number, one sentence, one problem, one
 * strength. It only picks from the stored feedback (the worker already orders issues by
 * importance), so the short view can never disagree with the full report.
 */

export type ReportIssue = Feedback["issues"][number];

export interface ReportSummary {
  score: number;
  /** The first sentence of the feedback summary. */
  sentence: string;
  /** The most important problem, or null when the report found none. */
  topIssue: ReportIssue | null;
  strength: string;
}

/**
 * A sentence ends at . ! ? or … (with any closing quote) when a new sentence or the end of the
 * text follows; "2.5 per minute" has no space after its dot, so it doesn't count.
 */
const FIRST_SENTENCE = /^[\s\S]*?[.!?…]+["”’)]*(?=\s+["“‘(]?[A-Z0-9]|\s*$)/;

export function firstSentence(text: string): string {
  const trimmed = text.trim();
  return FIRST_SENTENCE.exec(trimmed)?.[0] ?? trimmed;
}

export function summarizeReport(
  result: Pick<AttemptResult, "overallScore" | "feedback">,
): ReportSummary {
  const { feedback } = result;
  return {
    score: result.overallScore,
    sentence: firstSentence(feedback.summary),
    topIssue: feedback.issues[0] ?? null,
    // The schema guarantees one strength; older rows are read through the same schema.
    strength: feedback.strengths[0] ?? "",
  };
}

/** A lesson the results page can send the user to. */
export interface NextLesson {
  href: string;
  title: string;
}

/** "Continue" goes back into the flow the recording came from: the lesson, or the next topic. */
export function continueLabel(next: string): string {
  if (next.startsWith("/app/practice/")) return "Next topic";
  if (next.startsWith("/app/lessons/")) return "Continue lesson";
  return "Continue";
}

/**
 * The one button at the bottom of a finished report: carry on with what the user was doing,
 * else fix the top problem with a lesson, else go home.
 */
export function primaryAction({
  next,
  nextLesson,
}: {
  next?: string;
  nextLesson?: NextLesson | null;
}): { href: string; label: string } {
  if (next) return { href: next, label: continueLabel(next) };
  if (nextLesson) return { href: nextLesson.href, label: `Fix it: ${nextLesson.title}` };
  return { href: "/app", label: "Back to the app" };
}
