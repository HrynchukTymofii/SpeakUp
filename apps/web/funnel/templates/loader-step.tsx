"use client";

import { toAppAnswers, type FunnelSessionAnswers } from "@speakup/shared";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { Mascot } from "@/components/mascot";
import { track } from "../analytics";
import { fillText } from "../personalize";
import { useIsFunnelPreview, useIsFunnelStill } from "../preview";
import { useFunnelStore } from "../store";
import type { StepProps } from "./props";

/**
 * Monotone 0→1 curve that "breathes": slow start, a surge, slow finish (same idea as the
 * reference funnel's loader). The wave term's slope is 0.55·cos(5πt) < 1, so it never goes back.
 */
const curve = (t: number) => {
  const wave = t + (0.55 * Math.sin(5 * Math.PI * t)) / (5 * Math.PI);
  return wave < 0.5 ? 4 * wave ** 3 : 1 - (-2 * wave + 2) ** 3 / 2;
};

const YES_NO = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
];

/** How long each review stays before the next one. */
const REVIEW_MS = 3_000;

/** The item shown now of a list that takes turns (the first one, held still in a still preview). */
function useRotating<T>(items: readonly T[], still: boolean): T | undefined {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (still || items.length < 2) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % items.length), REVIEW_MS);
    return () => clearInterval(timer);
  }, [items.length, still]);
  return items[index];
}

/** Where a still preview (the editor's board) shows the loader: well under way. */
const STILL_PCT = 60;

/**
 * "Building your personal plan" (SPEC §15.2 step 16): progress 0→100 % over ~12 s with a checklist
 * that ticks off, pausing at set points for a yes/no question in a bottom sheet. The answers are
 * real (saved to the profile) — the loader itself is pacing, not a computation.
 */
export function LoaderStep({ step, content, ctx, onNext }: StepProps<"loader_with_questions">) {
  const markCompleted = useFunnelStore((s) => s.markCompleted);
  const preview = useIsFunnelPreview();
  const still = useIsFunnelStill();
  const [pct, setPct] = useState(still ? STILL_PCT : 0);
  const [answers, setAnswers] = useState<FunnelSessionAnswers>(() => {
    // Questions answered on an earlier visit aren't asked again.
    const known: FunnelSessionAnswers = {};
    for (const q of content.questions) {
      const value = ctx.questionAnswers[q.question.key];
      if (value) known[q.question.key] = value;
    }
    return known;
  });
  const elapsed = useRef(0); // animation time so far, kept across question pauses
  const finished = useRef(false);

  const pending = content.questions.find(
    (q) => pct >= q.atPct && answers[q.question.key] === undefined,
  );

  useEffect(() => {
    if (still || pending || finished.current) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      elapsed.current = Math.min(content.durationMs, elapsed.current + (now - last));
      last = now;
      const p = curve(elapsed.current / content.durationMs) * 100;
      setPct(p);
      const waiting = content.questions.some(
        (q) => p >= q.atPct && answers[q.question.key] === undefined,
      );
      if (waiting) return; // stop here; the question sheet opens
      if (elapsed.current < content.durationMs) {
        raf = requestAnimationFrame(tick);
      } else if (!finished.current) {
        finished.current = true;
        if (preview) {
          // Start over, so the whole animation can be watched again.
          setTimeout(() => {
            elapsed.current = 0;
            finished.current = false;
            setPct(0);
            setAnswers({});
          }, 1500);
          return;
        }
        markCompleted(step.id);
        setTimeout(() => onNext(answers), 400);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [pending, answers, step.id, content, markCompleted, onNext, preview, still]);

  // The preview can't be tapped: show each question for a moment, then answer it locally.
  useEffect(() => {
    if (!preview || still || !pending) return;
    const timer = setTimeout(
      () => setAnswers((a) => ({ ...a, [pending.question.key]: "yes" })),
      2000,
    );
    return () => clearTimeout(timer);
  }, [preview, still, pending]);

  const ticked = Math.floor((pct / 100) * content.checklist.length);
  // Answers given in this loader aren't saved until it finishes, but a later question may quote one.
  const ownAnswers = toAppAnswers(
    { version: 2, start: step.id, nodes: { [step.id]: step }, edges: [] },
    answers,
  );
  const questionTitle =
    pending &&
    fillText(pending.heading, {
      ...ctx,
      answers: { ...ctx.answers, ...ownAnswers },
      questionAnswers: { ...ctx.questionAnswers, ...answers },
    });
  // A question's own options, else yes / no.
  const sheetOptions = pending?.options ?? YES_NO;
  const review = useRotating(content.reviews ?? [], still);

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-7 py-8">
      <Mascot mood={pct >= 100 ? "happy" : "thinking"} size={120} />
      <h1 className="text-center font-display text-[28px] leading-tight font-semibold text-balance">
        {fillText(content.heading, ctx)}
      </h1>
      <div className="w-full">
        <p className="mb-3 text-center font-display text-5xl font-semibold text-brand tabular-nums">
          {Math.floor(pct)}%
        </p>
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-card-2">
          <div className="h-full rounded-full bg-ink" style={{ width: `${pct}%` }} />
        </div>
      </div>
      <ul className="card flex w-full flex-col gap-3.5">
        {content.checklist.map((item, i) => (
          <li key={item} className="flex items-center gap-3">
            <span
              aria-hidden
              className={`flex size-6 shrink-0 items-center justify-center rounded-full transition-colors ${
                i < ticked ? "bg-sage text-on-pastel" : "border-[1.5px] border-line-2"
              }`}
            >
              {i < ticked && <Icon name="check" className="size-3.5" strokeWidth={2.5} />}
            </span>
            <span className={i < ticked ? "font-semibold text-ink" : "text-muted"}>
              {fillText(item, ctx)}
            </span>
          </li>
        ))}
      </ul>
      {content.fact && (
        <div className="flex w-full flex-col gap-1 rounded-3xl bg-card p-5 shadow-soft-sm">
          <p className="text-xs font-bold tracking-wide text-muted uppercase">From the research</p>
          <p className="text-ink">{fillText(content.fact, ctx)}</p>
        </div>
      )}
      {review && (
        <figure
          key={review.author + review.quote}
          className="funnel-line flex w-full flex-col gap-1 rounded-3xl bg-card p-5 shadow-soft-sm"
        >
          <blockquote className="text-ink">“{fillText(review.quote, ctx)}”</blockquote>
          <figcaption className="text-sm font-semibold text-muted">{review.author}</figcaption>
        </figure>
      )}

      {pending && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/70 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-label={questionTitle}
            className="funnel-sheet w-full max-w-md rounded-t-[32px] border-t border-line bg-card p-6 pb-[max(2rem,env(safe-area-inset-bottom))] shadow-soft"
          >
            <p className="mb-5 font-display text-xl leading-snug font-semibold">{questionTitle}</p>
            <div className={`grid gap-3 ${sheetOptions.length === 2 ? "grid-cols-2" : ""}`}>
              {sheetOptions.map(({ value, label }, i) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => {
                    track("funnel_answer", { step: `${step.id}:${pending.question.key}`, value });
                    setAnswers((a) => ({ ...a, [pending.question.key]: value }));
                  }}
                  className={i === 0 ? "btn btn-primary" : "btn btn-secondary"}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
