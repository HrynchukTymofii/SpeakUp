"use client";

import type { AttemptResult, Exercise, Metrics } from "@speakup/shared";
import { useId, useState, type ReactNode } from "react";
import { CATEGORY_LABEL, hesitationSummary, punctuationSummary, voiceVerdict } from "@/lib/report";
import { summarizeReport, type NextLesson } from "@/lib/report-summary";
import { Icon } from "./icons";
import { ResultsSummary } from "./results-summary";
import { SkillBars } from "./skill-bars";
import { TranscriptView } from "./transcript-view";
import { VoiceTimeline } from "./voice-timeline";

const SEVERITY_STYLE: Record<string, string> = {
  low: "bg-sky text-on-pastel",
  medium: "bg-butter text-on-pastel",
  high: "bg-rose text-on-pastel",
};

/**
 * The analysis report (SPEC §11 /results). It opens on a short summary (`ResultsSummary`); the
 * rest of the analysis (skill scores, metric cards, all feedback, the transcript) waits behind
 * one "See details" button, so the first screen stays calm on a phone and no data is dropped.
 * With `expanded` both are shown at once. Data in, markup out: the page decides where the user goes next.
 */
export function ResultsReport({
  exercise,
  result,
  topic,
  nextLesson,
  detailsExtra,
  headingLevel,
  expanded = false,
}: {
  exercise: Exercise;
  result: AttemptResult;
  /** Practice modes: the topic is what the user spoke about; the mode's prompt is generic. */
  topic?: string | null;
  /** The lesson that fixes the top problem, linked from the summary's next step. */
  nextLesson?: NextLesson | null;
  /** Shown at the end of the details (the page's "Fix it with a lesson" list). */
  detailsExtra?: ReactNode;
  /** 2 when the report opens under a result block that already holds the page's `h1`. */
  headingLevel?: 1 | 2;
  /**
   * The summary and the details at once, with no button of its own: for a report that is itself
   * opened by a button (under a drill's short result or a big exercise's verdict). A second "See
   * details" right under the first would put the metrics and the transcript two taps away.
   */
  expanded?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const summary = (
    <ResultsSummary
      summary={summarizeReport(result)}
      nextStep={result.feedback.nextStep}
      nextLesson={nextLesson}
      headingLevel={headingLevel}
    />
  );
  if (expanded) {
    return (
      <div className="flex flex-col gap-6">
        {summary}
        <ReportDetails exercise={exercise} result={result} topic={topic} extra={detailsExtra} />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      {summary}
      <button
        type="button"
        aria-expanded={open}
        aria-controls={detailsId}
        onClick={() => setOpen((o) => !o)}
        className="btn btn-secondary w-full"
      >
        {open ? "Hide details" : "See details"}
        <Icon name={open ? "arrowUp" : "arrowDown"} className="size-4" />
      </button>
      {/* Always in the page so aria-controls points at something; filled only when open. */}
      <div id={detailsId} hidden={!open}>
        {open && (
          <ReportDetails exercise={exercise} result={result} topic={topic} extra={detailsExtra} />
        )}
      </div>
    </div>
  );
}

/** Everything the analysis produced, in full. */
function ReportDetails({
  exercise,
  result,
  topic,
  extra,
}: {
  exercise: Exercise;
  result: AttemptResult;
  topic?: string | null;
  extra?: ReactNode;
}) {
  const { metrics, feedback, transcript } = result;
  const voice = voiceVerdict(metrics);
  const punctuation = punctuationSummary(metrics);
  const hesitations = hesitationSummary(metrics);
  const language = metrics.language;
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-4 rounded-[28px] border border-line bg-card p-5 shadow-soft">
        <div className="flex flex-col gap-1.5">
          <p className="text-sm font-semibold text-muted">{topic ?? exercise.prompt}</p>
          <p className="text-[17px] leading-relaxed text-ink">{feedback.summary}</p>
        </div>
        {feedback.subscores && feedback.subscores.length > 0 && (
          <div className="border-t border-line pt-4">
            <SkillBars feedback={feedback} />
          </div>
        )}
      </div>

      <section aria-label="Metrics" className="grid gap-3 sm:grid-cols-2">
        <PaceCard metrics={metrics} />
        {punctuation ? (
          <Card title="Pauses at punctuation">
            <Big>{punctuation.honoredPct}%</Big>
            <Small>{punctuation.detail}</Small>
          </Card>
        ) : (
          <Card title="Hesitations">
            <Big>{hesitations.count}</Big>
            <Small>{hesitations.detail}</Small>
          </Card>
        )}
        {language && (
          <Card title="Wording">
            <Big>{language.hedges.count}</Big>
            <Small>
              hedges like “I think”, “kind of”
              {language.repeatedPhrases.length > 0 &&
                ` · ${language.repeatedPhrases.length} repeated phrases`}
            </Small>
          </Card>
        )}
        <Card title="Filler words">
          <Big>{metrics.fillers.count}</Big>
          <Small>{metrics.fillers.perMinute.toFixed(1)} per minute</Small>
        </Card>
        {metrics.readAloud ? (
          <Card title="Reading accuracy">
            <Big>{metrics.readAloud.accuracyPct.toFixed(0)}%</Big>
            <Small>
              {metrics.readAloud.missed.length} missed · {metrics.readAloud.substituted.length}{" "}
              changed · {metrics.readAloud.inserted.length} extra
            </Small>
          </Card>
        ) : (
          <Card title="Unclear words">
            <Big>{metrics.lowConfidenceWords.length}</Big>
            <Small>words the recognizer wasn’t sure about</Small>
          </Card>
        )}
        {voice && (
          <Card title="Energy" className="sm:col-span-2">
            <Big>{voice.label}</Big>
            <Small>{voice.detail}</Small>
            <div className="mt-3">
              <VoiceTimeline metrics={metrics} />
            </div>
          </Card>
        )}
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="font-display text-2xl font-semibold">Feedback</h2>
        <div className="flex flex-col gap-2 rounded-3xl bg-sage p-5 text-on-pastel">
          <h3 className="text-xs font-extrabold tracking-[0.12em] text-on-pastel-muted uppercase">
            What went well
          </h3>
          <ul className="flex flex-col gap-1.5 font-medium">
            {feedback.strengths.map((s) => (
              <li key={s} className="flex gap-2">
                <Icon name="check" className="mt-1 size-4" strokeWidth={2.5} />
                {s}
              </li>
            ))}
          </ul>
        </div>
        {feedback.issues.length > 0 && (
          <div className="flex flex-col gap-3">
            <h3 className="eyebrow">What to work on</h3>
            {feedback.issues.map((issue, i) => (
              <div
                key={i}
                className="flex flex-col gap-2 rounded-3xl border border-line bg-card p-5 shadow-soft-sm"
              >
                <div className="flex items-center gap-2">
                  <span className="font-display text-lg font-semibold">
                    {CATEGORY_LABEL[issue.category] ?? issue.category}
                  </span>
                  <span className={`pill ${SEVERITY_STYLE[issue.severity]}`}>{issue.severity}</span>
                </div>
                <p className="text-sm text-muted italic">{issue.evidence}</p>
                <p className="text-ink">
                  <span className="font-bold text-brand">Try this: </span>
                  {issue.tip}
                </p>
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-col gap-1 rounded-3xl bg-lav p-5 text-on-pastel">
          <h3 className="text-xs font-extrabold tracking-[0.12em] text-on-pastel-muted uppercase">
            Next step
          </h3>
          <p className="font-medium">{feedback.nextStep}</p>
        </div>
      </section>

      {metrics.readAloud &&
        (metrics.readAloud.missed.length > 0 || metrics.readAloud.substituted.length > 0) && (
          <section className="flex flex-col gap-2">
            <h2 className="font-display text-2xl font-semibold">Reading details</h2>
            {metrics.readAloud.missed.length > 0 && (
              <p className="text-sm text-ink/85">
                <span className="font-bold text-ink">Skipped: </span>
                {metrics.readAloud.missed.join(", ")}
              </p>
            )}
            {metrics.readAloud.substituted.length > 0 && (
              <p className="text-sm text-ink/85">
                <span className="font-bold text-ink">Said differently: </span>
                {metrics.readAloud.substituted
                  .map((s) => `“${s.said}” instead of “${s.expected}”`)
                  .join(", ")}
              </p>
            )}
          </section>
        )}

      {language && (language.repeatedPhrases.length > 0 || language.restarts.length > 0) && (
        <section className="flex flex-col gap-2">
          <h2 className="font-display text-2xl font-semibold">Wording details</h2>
          {language.repeatedPhrases.length > 0 && (
            <p className="text-sm text-ink/85">
              <span className="font-bold text-ink">Said more than once: </span>
              {language.repeatedPhrases.map((r) => `“${r.phrase}” ×${r.count}`).join(", ")}
            </p>
          )}
          {language.restarts.length > 0 && (
            <p className="text-sm text-ink/85">
              <span className="font-bold text-ink">Restarts: </span>
              {language.restarts.map((r) => `“${r.phrase}”`).join(", ")}
            </p>
          )}
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="font-display text-2xl font-semibold">Transcript</h2>
        <TranscriptView words={transcript.words} metrics={metrics} />
      </section>

      {extra}
    </div>
  );
}

function Card({
  title,
  className = "",
  children,
}: {
  title: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`flex flex-col gap-1 rounded-3xl border border-line bg-card p-5 shadow-soft-sm ${className}`}
    >
      <h3 className="font-sans text-sm font-bold text-muted">{title}</h3>
      {children}
    </div>
  );
}

const Big = ({ children }: { children: ReactNode }) => (
  <p className="font-display text-3xl font-semibold tabular-nums">{children}</p>
);
const Small = ({ children }: { children: ReactNode }) => (
  <p className="text-sm text-muted">{children}</p>
);

/** WPM with a scale from 80 to 200 and the target band shaded. */
function PaceCard({ metrics }: { metrics: Metrics }) {
  const { wpm, wpmTarget } = metrics;
  const min = 80;
  const max = 200;
  const pct = (v: number) => `${((Math.min(max, Math.max(min, v)) - min) / (max - min)) * 100}%`;
  const verdict =
    wpm < wpmTarget.min ? "a bit slow" : wpm > wpmTarget.max ? "a bit fast" : "in the target range";
  return (
    <Card title="Pace">
      <Big>
        {wpm} <span className="font-sans text-base font-medium text-muted">words/min</span>
      </Big>
      <div className="relative my-1.5 h-2 rounded-full bg-card-2" aria-hidden>
        <div
          className="absolute h-full rounded-full bg-sage/70"
          style={{
            left: pct(wpmTarget.min),
            width: `calc(${pct(wpmTarget.max)} - ${pct(wpmTarget.min)})`,
          }}
        />
        <div
          className="absolute -top-1 h-4 w-1.5 -translate-x-1/2 rounded-full bg-peach shadow-peach"
          style={{ left: pct(wpm) }}
        />
      </div>
      <Small>
        Target {wpmTarget.min}–{wpmTarget.max} · {verdict}
      </Small>
    </Card>
  );
}
