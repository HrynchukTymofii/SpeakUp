"use client";

import type { FunnelTemplateContent } from "@speakup/shared";
import { useState } from "react";
import { fillText, reflectionNumbers } from "../personalize";
import { useIsFunnelPreview } from "../preview";
import { useFunnelStore } from "../store";
import type { FunnelContext } from "../types";
import { ContinueButton, Tick } from "../ui";
import type { StepProps } from "./props";
import { ReflectionArt } from "./reflection-art";

type Archetype = FunnelTemplateContent<"profile">["archetypes"][number];

/** The values the visitor gave for a question, single or multiple. */
const picked = (ctx: FunnelContext, key: string): string[] => {
  const answer = ctx.questionAnswers[key];
  return Array.isArray(answer) ? answer : typeof answer === "string" ? [answer] : [];
};

/**
 * The archetype the answers point to: the one with most of its signs among them (the first on a
 * tie), and how many signs showed of all the archetypes' signs.
 */
export function pickArchetype(
  archetypes: readonly Archetype[],
  ctx: FunnelContext,
): { archetype: Archetype; shown: number; total: number } {
  const matches = (sign: Archetype["signs"][number]) =>
    picked(ctx, sign.answer).some((value) => sign.values.includes(value));
  let best = archetypes[0] as Archetype;
  let bestScore = -1;
  let shown = 0;
  let total = 0;
  for (const archetype of archetypes) {
    const score = archetype.signs.filter(matches).length;
    shown += score;
    total += archetype.signs.length;
    if (score > bestScore) {
      best = archetype;
      bestScore = score;
    }
  }
  return { archetype: best, shown, total };
}

/** The profile reveal (screen 27): the archetype, its signs and the habits to change first. */
export function ProfileStep({ step, content, ctx, onNext }: StepProps<"profile">) {
  const markCompleted = useFunnelStore((s) => s.markCompleted);
  const { archetype, shown, total } = pickArchetype(content.archetypes, ctx);
  // The heading names the archetype even before it's saved: {{q:<key>}} reads it from here.
  const withArchetype: FunnelContext = {
    ...ctx,
    questionAnswers: { ...ctx.questionAnswers, [content.question.key]: archetype.id },
    labels: {
      ...ctx.labels,
      [content.question.key]: Object.fromEntries(content.archetypes.map((a) => [a.id, a.name])),
    },
  };
  const heading = content.heading
    ? fillText(content.heading, withArchetype)
    : `You're ${archetype.name}.`;
  return (
    <div className="flex flex-1 flex-col gap-6">
      <div className="surface-ink flex flex-col items-center gap-4 rounded-3xl p-6 text-center">
        <ReflectionArt art={content.art ?? "person"} />
        <h1 className="font-display text-[30px] leading-[1.1] font-bold text-balance">{heading}</h1>
        <p className="text-lg leading-relaxed opacity-90">{fillText(archetype.tagline, ctx)}</p>
      </div>
      <div className="flex flex-col gap-2 rounded-3xl bg-card p-5 shadow-soft-sm">
        <p className="font-bold text-ink">
          You showed {shown} of {total} signs we look for
        </p>
        <div className="h-2 overflow-hidden rounded-full bg-card-2" aria-hidden>
          <div
            className="h-full rounded-full bg-brand"
            style={{ width: `${total === 0 ? 0 : (shown / total) * 100}%` }}
          />
        </div>
      </div>
      <div className="flex flex-col gap-3 rounded-3xl bg-card p-5 shadow-soft-sm">
        <p className="font-bold text-ink">Habits to change first</p>
        <ol className="flex flex-col gap-2.5">
          {archetype.habits.map((habit) => (
            <li key={habit} className="flex items-start gap-3 text-ink">
              <Tick tone="peach" />
              {habit}
            </li>
          ))}
        </ol>
      </div>
      <ContinueButton
        onClick={() => {
          markCompleted(step.id);
          onNext({ [content.question.key]: archetype.id });
        }}
      >
        {content.buttonLabel ?? "Continue"}
      </ContinueButton>
    </div>
  );
}

/** A stable four-digit plan number from the guest session (a sample in the editor). */
function planNumber(token: string | null): string {
  if (!token) return "0000";
  let hash = 0;
  for (const char of token) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return String(1000 + (hash % 9000));
}

const formatDay = (date: Date) =>
  date.toLocaleDateString("en-US", { month: "short", day: "numeric" });

/**
 * "Your plan is ready" (screen 28): plan number, a Now → Goal chart from two answers (the goal by
 * the moment's date), and the plan's steps.
 */
export function PlanReadyStep({ step, content, ctx, onNext }: StepProps<"plan_ready">) {
  const markCompleted = useFunnelStore((s) => s.markCompleted);
  const preview = useIsFunnelPreview();
  const token = useFunnelStore((s) => s.guestToken);
  const [today] = useState(() => new Date());
  const { days = 28 } = reflectionNumbers(content, ctx, today);
  const date = formatDay(new Date(today.getTime() + days * 86_400_000));
  const text = (value: string) => fillText(value, ctx, { days, date });
  const labels = (key: string) =>
    picked(ctx, key)
      .map((value) => ctx.labels?.[key]?.[value] ?? value)
      .join(", ");
  const now = labels(content.now) || "Today";
  const goal = labels(content.goal) || "Confident";
  return (
    <div className="flex flex-1 flex-col gap-6">
      <div className="flex flex-col gap-2">
        <p className="text-sm font-bold tracking-wide text-muted uppercase">
          Plan #UM-{planNumber(preview ? null : token)}
        </p>
        <h1 className="font-display text-[28px] leading-[1.12] font-bold tracking-[-0.025em] text-balance text-ink">
          {text(content.heading)}
        </h1>
      </div>
      <NowGoalChart now={now} goal={goal} date={date} />
      <ol className="flex flex-col gap-3 rounded-3xl bg-card p-5 shadow-soft-sm">
        {content.steps.map((planStep, i) => (
          <li key={planStep.title} className="flex items-center gap-3">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-card-2 font-bold text-ink">
              {i + 1}
            </span>
            <span className="flex flex-col">
              <span className="font-bold text-ink">{planStep.title}</span>
              <span className="text-sm text-muted">{planStep.days}</span>
            </span>
          </li>
        ))}
      </ol>
      {content.proof && <p className="text-center text-sm text-muted">{text(content.proof)}</p>}
      <ContinueButton
        onClick={() => {
          markCompleted(step.id);
          onNext();
        }}
      >
        {content.buttonLabel ?? "Get my plan"}
      </ContinueButton>
    </div>
  );
}

/** The Now → Goal chart: two answers' labels, the goal by `date` (plan-ready and the paywall). */
export function NowGoalChart({ now, goal, date }: { now: string; goal: string; date: string }) {
  return (
    <figure
      aria-label={`Now: ${now}. Goal: ${goal} by ${date}.`}
      className="flex flex-col gap-3 rounded-3xl bg-card p-5 shadow-soft-sm"
    >
      <div className="flex justify-between gap-4 text-sm">
        <span>
          <span className="block font-bold text-muted uppercase">Now</span>
          <span className="font-bold text-ink">{now}</span>
        </span>
        <span className="text-right">
          <span className="block font-bold text-muted uppercase">Goal · {date}</span>
          <span className="font-bold text-ink">{goal}</span>
        </span>
      </div>
      <svg viewBox="0 0 300 110" className="w-full" aria-hidden>
        <path
          d="M14 92 C 90 92, 150 70, 286 16"
          fill="none"
          stroke="var(--line-2)"
          strokeWidth="10"
          strokeLinecap="round"
        />
        <path
          d="M14 92 C 90 92, 150 70, 286 16"
          fill="none"
          stroke="var(--brand)"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <circle cx="14" cy="92" r="8" fill="var(--ink)" />
        <circle cx="286" cy="16" r="10" fill="var(--brand)" />
      </svg>
    </figure>
  );
}

/** The labels of a question's answers ("Fast, Quiet"), or "" when unanswered. */
export function answerLabels(ctx: FunnelContext, key: string): string {
  return picked(ctx, key)
    .map((value) => ctx.labels?.[key]?.[value] ?? value)
    .join(", ");
}
