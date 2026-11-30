"use client";

import {
  toAppAnswers,
  type FunnelSessionAnswers,
  type FunnelTemplateContent,
  type LoaderTemplateId,
} from "@speakup/shared";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { Mascot } from "@/components/mascot";
import { track } from "../analytics";
import { fillText } from "../personalize";
import { useIsFunnelPreview, useIsFunnelStill } from "../preview";
import { useFunnelStore } from "../store";
import type { FunnelContext, FunnelNode } from "../types";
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
 * What both plan loaders run: progress 0→100 % over `durationMs`, pausing at set points for a
 * question in a bottom sheet, then on. The answers are real (saved to the profile); the loader
 * itself is pacing, not a computation. Each look (LoaderStep, RingLoaderStep) only draws it.
 */
function useLoaderRun({
  step,
  content,
  ctx,
  onNext,
}: {
  step: FunnelNode<LoaderTemplateId>;
  content: FunnelTemplateContent<LoaderTemplateId>;
  ctx: FunnelContext;
  onNext: (patch?: FunnelSessionAnswers) => void;
}) {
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

  // Answers given in this loader aren't saved until it finishes, but a later question may quote one.
  const ownAnswers = toAppAnswers(
    { version: 2, start: step.id, nodes: { [step.id]: step }, edges: [] },
    answers,
  );
  const sheet = pending && (
    <LoaderQuestionSheet
      title={fillText(pending.heading, {
        ...ctx,
        answers: { ...ctx.answers, ...ownAnswers },
        questionAnswers: { ...ctx.questionAnswers, ...answers },
      })}
      // A question's own options, else yes / no.
      options={pending.options ?? YES_NO}
      onAnswer={(value) => {
        track("funnel_answer", { step: `${step.id}:${pending.question.key}`, value });
        setAnswers((a) => ({ ...a, [pending.question.key]: value }));
      }}
    />
  );
  const review = useRotating(content.reviews ?? [], still);
  return { pct, sheet, review };
}

/** A question the loader stops for, in a bottom sheet; tapping an answer goes on loading. */
function LoaderQuestionSheet({
  title,
  options,
  onAnswer,
}: {
  title: string;
  options: readonly { value: string; label: string }[];
  onAnswer: (value: string) => void;
}) {
  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/70 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="funnel-sheet w-full max-w-md rounded-t-[32px] border-t border-line bg-card p-6 pb-[max(2rem,env(safe-area-inset-bottom))] shadow-soft"
      >
        <p className="mb-5 font-display text-xl leading-snug font-semibold">{title}</p>
        <div className={`grid gap-3 ${options.length === 2 ? "grid-cols-2" : ""}`}>
          {options.map(({ value, label }, i) => (
            <button
              key={value}
              type="button"
              onClick={() => onAnswer(value)}
              className={i === 0 ? "btn btn-primary" : "btn btn-secondary"}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * "Building your personal plan" (SPEC §15.2 step 16), the classic look: the mascot, one big
 * percentage and bar, and a checklist that ticks off.
 */
export function LoaderStep(props: StepProps<"loader_with_questions">) {
  const { content, ctx } = props;
  const { pct, sheet, review } = useLoaderRun(props);
  const ticked = Math.floor((pct / 100) * content.checklist.length);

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
      {sheet}
    </div>
  );
}

/** The ring's size and stroke, in SVG units (it scales with its box). */
const RING = { size: 168, stroke: 12 };
const RING_RADIUS = (RING.size - RING.stroke) / 2;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

/** How far line `i` of `count` is (0..1) when the whole loader is at `pct`: they fill in turn. */
export const lineProgress = (pct: number, i: number, count: number) =>
  Math.min(1, Math.max(0, (pct / 100) * count - i));

/**
 * The plan loader with a progress ring (Unmuted spec #25): the heading, a ring with the overall
 * percentage, then each checklist line with its own bar, filling one after another, a rotating
 * review with stars, and the research line. Same content and questions as the classic loader.
 */
export function RingLoaderStep(props: StepProps<"loader_ring">) {
  const { content, ctx } = props;
  const { pct, sheet, review } = useLoaderRun(props);
  const count = content.checklist.length;
  const heading = fillText(content.heading, ctx);

  return (
    <div className="flex flex-1 flex-col items-center gap-8 pt-4 pb-8">
      <h1 className="text-center font-display text-[28px] leading-[1.12] font-bold tracking-[-0.025em] text-balance text-ink">
        {heading}
      </h1>
      <div
        role="progressbar"
        aria-label={heading}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.floor(pct)}
        className="relative size-[168px] shrink-0"
      >
        <svg viewBox={`0 0 ${RING.size} ${RING.size}`} aria-hidden className="size-full -rotate-90">
          <circle
            cx={RING.size / 2}
            cy={RING.size / 2}
            r={RING_RADIUS}
            fill="none"
            strokeWidth={RING.stroke}
            className="stroke-card-2"
          />
          <circle
            cx={RING.size / 2}
            cy={RING.size / 2}
            r={RING_RADIUS}
            fill="none"
            strokeWidth={RING.stroke}
            strokeLinecap="round"
            strokeDasharray={RING_LENGTH}
            strokeDashoffset={RING_LENGTH * (1 - pct / 100)}
            // A round cap would draw a dot at 0 %: the arc shows once there is progress.
            className={pct > 0.5 ? "stroke-brand" : "stroke-transparent"}
          />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center font-display text-[44px] font-bold tracking-[-0.03em] text-ink tabular-nums">
          {Math.floor(pct)}%
        </span>
      </div>
      <ol className="flex w-full flex-col gap-5">
        {content.checklist.map((item, i) => {
          const line = lineProgress(pct, i, count);
          const label = fillText(item, ctx);
          return (
            <li key={item} className="flex flex-col gap-2">
              <span className="flex items-center justify-between gap-3">
                <span
                  className={`text-[15px] leading-snug ${line > 0 ? "font-bold text-ink" : "font-semibold text-muted"}`}
                >
                  {label}
                </span>
                {line >= 1 ? (
                  <span
                    aria-label="Done"
                    className="flex size-6 shrink-0 items-center justify-center rounded-full bg-sage text-on-pastel"
                  >
                    <Icon name="check" className="size-3.5" strokeWidth={2.5} />
                  </span>
                ) : (
                  <span className="shrink-0 text-sm font-bold text-muted tabular-nums">
                    {Math.round(line * 100)}%
                  </span>
                )}
              </span>
              <span aria-hidden className="h-2 w-full overflow-hidden rounded-full bg-card-2">
                <span
                  className="block h-full rounded-full bg-brand"
                  style={{ width: `${line * 100}%` }}
                />
              </span>
            </li>
          );
        })}
      </ol>
      {review && (
        <figure
          key={review.author + review.quote}
          className="funnel-line flex w-full flex-col gap-2 rounded-3xl bg-card p-5 shadow-soft-sm"
        >
          <span role="img" aria-label="5 out of 5 stars" className="flex gap-0.5 text-brand">
            {[0, 1, 2, 3, 4].map((n) => (
              <Icon key={n} name="star" className="size-4" strokeWidth={2.2} />
            ))}
          </span>
          <blockquote className="font-semibold text-ink">
            “{fillText(review.quote, ctx)}”
          </blockquote>
          <figcaption className="text-sm font-semibold text-muted">{review.author}</figcaption>
        </figure>
      )}
      {content.fact && (
        <p className="flex flex-col gap-1 text-center text-sm leading-relaxed text-muted">
          <span className="text-xs font-bold tracking-wide uppercase">From the research</span>
          {fillText(content.fact, ctx)}
        </p>
      )}
      {sheet}
    </div>
  );
}
