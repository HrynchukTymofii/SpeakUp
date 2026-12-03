import Link from "next/link";
import { CATEGORY_LABEL, scoreSurface } from "@/lib/report";
import type { NextLesson, ReportSummary } from "@/lib/report-summary";
import { Icon } from "./icons";
import { Mascot } from "./mascot";

const CARD_LABEL = "text-xs font-extrabold tracking-[0.12em] text-on-pastel-muted uppercase";

/**
 * The first screen of a report: the score, one sentence, the one problem to work on (what, the
 * evidence, the tip), one strength and one next step. It has to fit a phone without feeling like
 * a dashboard, so anything else belongs behind "See details" in `ResultsReport`.
 */
export function ResultsSummary({
  summary,
  nextStep,
  nextLesson,
  headingLevel = 1,
}: {
  summary: ReportSummary;
  nextStep: string;
  /** The lesson that fixes the top problem; shown as a link under the next step. */
  nextLesson?: NextLesson | null;
  /**
   * 2 when another block above already holds the page's `h1` (a Path drill or big-exercise
   * result with the report opened under it): a page has one `h1`.
   */
  headingLevel?: 1 | 2;
}) {
  const { score, sentence, topIssue, strength } = summary;
  const Heading = headingLevel === 1 ? "h1" : "h2";
  return (
    <section aria-label="Summary" className="flex flex-col gap-3">
      <Heading className="sr-only">Your result</Heading>
      <div className="flex flex-col gap-4 rounded-[28px] border border-line bg-card p-5 shadow-soft">
        <div className="flex items-center gap-4">
          <p
            className={`flex shrink-0 flex-col items-center rounded-3xl px-6 py-3 text-on-pastel ${scoreSurface(score)}`}
          >
            <span className="font-display text-6xl leading-none font-semibold tabular-nums">
              {score}
            </span>
            <span className="mt-1 text-xs font-bold text-on-pastel-muted">out of 100</span>
          </p>
          <Mascot mood={score >= 55 ? "happy" : "thinking"} size={84} className="ml-auto" />
        </div>
        <p className="text-[17px] leading-relaxed text-ink">{sentence}</p>
      </div>

      <div className="flex flex-col gap-2 rounded-3xl border border-line bg-card p-5 shadow-soft-sm">
        <h2 className="eyebrow">Work on this first</h2>
        {topIssue ? (
          <>
            <p className="font-display text-xl font-semibold">
              {CATEGORY_LABEL[topIssue.category] ?? topIssue.category}
            </p>
            <p className="text-sm text-muted italic">{topIssue.evidence}</p>
            <p className="text-ink">
              <span className="font-bold text-brand">Try this: </span>
              {topIssue.tip}
            </p>
          </>
        ) : (
          <>
            <p className="font-display text-xl font-semibold">Nothing major to fix</p>
            <p className="text-sm text-muted">Keep speaking the way you did here.</p>
          </>
        )}
      </div>

      <div className="flex flex-col gap-1.5 rounded-3xl bg-sage p-5 text-on-pastel">
        <h2 className={`font-sans ${CARD_LABEL}`}>What went well</h2>
        <p className="flex gap-2 font-medium">
          <Icon name="check" className="mt-1 size-4" strokeWidth={2.5} />
          {strength}
        </p>
      </div>

      <div className="flex flex-col gap-1 rounded-3xl bg-lav p-5 text-on-pastel">
        <h2 className={`font-sans ${CARD_LABEL}`}>Next step</h2>
        <p className="font-medium">{nextStep}</p>
        {nextLesson && (
          <Link
            href={nextLesson.href}
            className="-mb-2 inline-flex min-h-11 w-fit items-center gap-1 font-bold underline underline-offset-4"
          >
            Lesson: {nextLesson.title}
            <Icon name="chevronRight" className="size-4" />
          </Link>
        )}
      </div>
    </section>
  );
}

/**
 * The one primary button of a finished report, stuck to the bottom of the screen so it is always
 * under the thumb. `-mx-4` reaches the edges of the page's own 16 px padding; the bottom padding
 * keeps the button above the home indicator in the installed app.
 */
export function ResultsAction({ href, label }: { href: string; label: string }) {
  return (
    <div className="sticky bottom-0 z-10 -mx-4 border-t border-line bg-page/90 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md">
      {/* A long lesson title may wrap to two lines on a narrow phone. */}
      <Link href={href} className="btn btn-primary w-full py-2 text-center leading-tight">
        {label}
      </Link>
    </div>
  );
}
