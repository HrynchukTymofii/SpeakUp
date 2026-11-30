"use client";

import { useEffect, useState } from "react";
import { usePrefersReducedMotion } from "../assets";
import { fillText, reflectionNumbers } from "../personalize";
import { useIsFunnelPreview, useIsFunnelStill } from "../preview";
import { useFunnelStore } from "../store";
import { ContinueButton } from "../ui";
import { ScreenArt } from "./art";
import type { StepProps } from "./props";
import { ReflectionArt } from "./reflection-art";

/** How long each changing headline stays up. */
const LINE_MS = 1_500;
/** The counter's count-up. */
const COUNT_MS = 1_200;
/** The most dots and calendar days drawn; more would only be noise on a phone. */
const MAX_DOTS = 120;
const MAX_DAYS = 42;

/**
 * A full-colour reflection: the whole page turns the screen's tone (blue or navy), so it never
 * looks like a question. Art or an uploaded video on top, then big copy that may take turns
 * (`lines`), a counter or a calendar, compare cards and a source line.
 */
export function ReflectionStep({ step, content, ctx, onNext }: StepProps<"reflection">) {
  const markCompleted = useFunnelStore((s) => s.markCompleted);
  const preview = useIsFunnelPreview();
  const still = useIsFunnelStill();
  const tone = content.tone ?? "blue";
  // The visitor's whole page takes the tone; in the editor only the preview's own frame does.
  useEffect(() => {
    if (preview) return;
    const root = document.documentElement;
    root.dataset.funnelTone = tone;
    return () => {
      delete root.dataset.funnelTone;
    };
  }, [tone, preview]);

  // eslint-disable-next-line react-hooks/purity -- "today" is read once per screen, on purpose.
  const [today] = useState(() => new Date());
  const numbers = reflectionNumbers(content, ctx, today);
  const text = (value: string) => fillText(value, ctx, numbers);

  const lines = content.lines?.map(text) ?? [];
  const lastLine = Math.max(0, lines.length - 1);
  const [lineIndex, setLineIndex] = useState(still ? lastLine : 0);
  useEffect(() => {
    if (lineIndex >= lastLine) return;
    const timer = setTimeout(() => setLineIndex((i) => i + 1), LINE_MS);
    return () => clearTimeout(timer);
  }, [lineIndex, lastLine]);
  const heading = lines.length > 0 ? lines[lineIndex] : content.heading && text(content.heading);
  const ready = lineIndex >= lastLine;

  return (
    <div
      {...(preview ? { "data-funnel-tone": tone } : {})}
      className={`flex flex-1 flex-col gap-6 ${preview ? "-mx-4 bg-page px-4 text-ink" : "text-ink"}`}
    >
      <div className="flex flex-1 flex-col justify-center gap-6 py-6 text-center">
        {content.video || content.image ? (
          <ScreenArt image={content.image} video={content.video} />
        ) : (
          content.art && <ReflectionArt art={content.art} />
        )}
        {numbers.count !== undefined && <Counter count={numbers.count} />}
        {numbers.days !== undefined && <Calendar days={numbers.days} />}
        {heading && (
          <h1
            key={lineIndex}
            aria-live={lines.length > 0 ? "polite" : undefined}
            className="funnel-line font-display text-[32px] leading-[1.1] font-bold tracking-[-0.02em] text-balance"
          >
            {heading}
          </h1>
        )}
        {content.body && <p className="text-lg leading-relaxed text-muted">{text(content.body)}</p>}
        {content.compare && (
          <div className="grid grid-cols-2 gap-3 text-left">
            {content.compare.map((card, i) => (
              <div key={i} className="flex flex-col gap-1 rounded-3xl bg-card p-4">
                <p className="font-display text-base font-bold">{text(card.title)}</p>
                {card.body && <p className="text-sm text-muted">{text(card.body)}</p>}
              </div>
            ))}
          </div>
        )}
        {content.source && <p className="text-sm text-muted">{text(content.source)}</p>}
      </div>
      {ready && (
        <ContinueButton
          onClick={() => {
            markCompleted(step.id);
            onNext();
          }}
        >
          {content.buttonLabel ?? "Continue"}
        </ContinueButton>
      )}
    </div>
  );
}

/** A big number counting up to `count`, over a grid of dots filling in (decoration: the heading says it). */
function Counter({ count }: { count: number }) {
  const reduced = usePrefersReducedMotion();
  const still = useIsFunnelStill();
  const shown = useCountUp(count, reduced || still);
  const dots = Math.min(count, MAX_DOTS);
  return (
    <div aria-hidden className="flex flex-col items-center gap-4">
      <p className="font-display text-7xl leading-none font-bold text-brand tabular-nums">
        {shown}
      </p>
      <div className="grid grid-cols-12 gap-1.5">
        {Array.from({ length: dots }, (_, i) => (
          <span
            key={i}
            className="ra-dot size-2.5 rounded-full bg-brand"
            style={{ animationDelay: `${Math.round((i / Math.max(dots, 1)) * COUNT_MS)}ms` }}
          />
        ))}
      </div>
    </div>
  );
}

function useCountUp(target: number, instant: boolean): number {
  const [value, setValue] = useState(instant ? target : 0);
  useEffect(() => {
    if (instant) return;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / COUNT_MS);
      setValue(Math.round(target * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, instant]);
  return instant ? target : value;
}

/** Today to the moment: a day per square, each with a practice dot, the last one the moment. */
function Calendar({ days }: { days: number }) {
  const shown = Math.min(days, MAX_DAYS);
  return (
    <div aria-hidden className="mx-auto grid w-full max-w-[280px] grid-cols-7 gap-1.5">
      {Array.from({ length: shown }, (_, i) => {
        const last = i === shown - 1;
        return (
          <span
            key={i}
            className={`ra-dot flex aspect-square items-center justify-center rounded-lg ${last ? "bg-brand" : "bg-card"}`}
            style={{ animationDelay: `${i * 25}ms` }}
          >
            {!last && <span className="size-1.5 rounded-full bg-brand" />}
          </span>
        );
      })}
    </div>
  );
}
