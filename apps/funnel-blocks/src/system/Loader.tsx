"use client";

import type { SystemScreenProps } from "@speakup/funnel-renderer/custom";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Header, Sheet, cx, jit, ui } from "@/components/ui/ui";
import { DEMO_TOOLS } from "@/config/funnel";
import { LOADER_COPY, PAYWALL_COPY, type LoaderQuestion } from "./copy";
import { loaderSteps, one } from "./logic";
import css from "./loader.module.css";

/** One loader step (40% slower than the original 1.3s); each step stops at LOADER_ASK_AT for its question. */
export const LOADER_STEP_MS = 1820;
export const LOADER_ASK_AT = 0.53;
const BARS = 52;

/**
 * Building your plan (a system screen, ported from apps/funnel v1 Special.tsx): 3 steps fill one by one, a quick
 * question pops up in each, then the screen leaves through its one exit. Answers go to the session through
 * `setAnswer`; the player's Back skips this screen.
 */
export function Loader({ answers, setAnswer, next }: SystemScreenProps) {
  const L = LOADER_COPY;
  // Worked out once: the steps don't change while the visitor answers the loader's own questions.
  const [steps] = useState(() => loaderSteps(answers));
  const questions: readonly LoaderQuestion[] = L.questions;
  // Each step runs to LOADER_ASK_AT, asks its question, then runs on to 100%. Steps appear one at a time.
  const [step, setStep] = useState(0);
  const [p, setP] = useState(0);
  const [asking, setAsking] = useState(false);
  const [answered, setAnswered] = useState(false);
  const nextRef = useRef(next);
  useEffect(() => {
    nextRef.current = next;
  });

  useEffect(() => {
    if (step >= steps.length) {
      const t = setTimeout(() => nextRef.current(), 600);
      return () => clearTimeout(t);
    }
    if (asking) return;
    const target = questions[step] && !answered ? LOADER_ASK_AT : 1;
    // Resume from where the step paused (the question), not from 0.
    const start = performance.now() - (answered ? LOADER_ASK_AT : 0) * LOADER_STEP_MS;
    const iv = setInterval(() => {
      const val = Math.min(target, (performance.now() - start) / LOADER_STEP_MS);
      setP(val);
      if (val >= target) {
        clearInterval(iv);
        if (target < 1) setAsking(true);
        else {
          setP(0);
          setAnswered(false);
          setStep((s) => s + 1);
        }
      }
    }, 40);
    return () => clearInterval(iv);
  }, [step, asking, answered, steps.length, questions]);

  const pctOf = (i: number) => (i < step ? 100 : i === step ? Math.round(p * 100) : 0);
  const overall = (Math.min(step, steps.length) + (step < steps.length ? p : 0)) / steps.length;
  const q = asking ? questions[step] : null;

  return (
    <div className={ui.screen}>
      <Header stage={{ n: 4, label: L.section.label }} fill={0} />
      <h1 className={cx(ui.titleBig, css.title)}>{L.title}</h1>
      <LoaderWave overall={overall} />
      <ol className={css.steps} aria-live="polite">
        {steps.slice(0, Math.min(step + 1, steps.length)).map((label, i) => {
          const pct = pctOf(i);
          const done = pct >= 100;
          const active = pct > 0 && !done;
          return (
            <li
              key={i}
              className={cx(
                css.step,
                css.stepIn,
                pct === 0 && css.waiting,
                active && css.active,
                done && css.done,
              )}
            >
              <div className={css.stepHead}>
                <span className={css.stepLabel}>
                  <span className={css.stepDot}>
                    {done && <Icon name="check" size={12} stroke={3.2} />}
                  </span>
                  {label}
                </span>
                <span className={css.pct}>{pct}%</span>
              </div>
              <span className={css.stepTrack}>
                <span style={{ transform: `scaleX(${pct / 100})` }} />
              </span>
            </li>
          );
        })}
      </ol>
      <div className={css.loaderCards}>
        <ReviewMarquee show={DEMO_TOOLS || !PAYWALL_COPY.reviewsDraft} />
      </div>

      {q && (
        <MicroQuestion
          key={step}
          q={q.q}
          options={q.options}
          value={one(answers, q.key)}
          onPick={(val) => {
            setAnswer(q.key, val);
            setTimeout(() => {
              setAnswered(true);
              setAsking(false);
            }, 220);
          }}
        />
      )}
    </div>
  );
}

/** The navy wave whose bars light up as the whole loader fills. */
function LoaderWave({ overall }: { overall: number }) {
  const env = useMemo(
    () =>
      Array.from({ length: BARS }, (_, i) => {
        const t = i / (BARS - 1);
        return { t, h: Math.pow(Math.sin(Math.PI * (0.03 + 0.94 * t)), 0.5) * jit(i, 3) };
      }),
    [],
  );
  return (
    <div className={css.loaderWave} aria-hidden="true">
      <span className={cx(ui.navyLight, css.light)} />
      <span className={cx(ui.wave, css.bars)}>
        {env.map(({ t, h }, i) => {
          const lit = t < overall;
          return (
            <span
              key={i}
              className={cx(css.loaderBar, lit && css.lit)}
              style={{ height: lit ? Math.max(4, Math.round(4 + 54 * h)) : 4 }}
            />
          );
        })}
      </span>
    </div>
  );
}

type Options = LoaderQuestion["options"];

/** Not dismissible: the loader waits for the answer. Three answers stack in a column; yes / no sit side by side, tall. */
export function MicroQuestion({
  q,
  options,
  value,
  onPick,
}: {
  q: string;
  options: Options;
  value?: string;
  onPick: (v: string) => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const shown = picked ?? value;
  return (
    <Sheet label={q}>
      <MicroQuestionBody
        q={q}
        options={options}
        shown={shown}
        onPick={(o) => {
          if (picked) return;
          setPicked(o);
          onPick(o);
        }}
      />
    </Sheet>
  );
}

/** The sheet's contents (split out so they render without a document). */
export function MicroQuestionBody({
  q,
  options,
  shown,
  onPick,
}: {
  q: string;
  options: Options;
  shown?: string | null;
  onPick: (v: string) => void;
}) {
  return (
    <div className={css.micro}>
      <div className={css.microHead}>
        <span className={css.microHint}>{LOADER_COPY.quick}</span>
        <h2 className={css.microTitle}>{q}</h2>
      </div>
      <div
        className={cx(
          css.microGrid,
          options.length === 2 ? cx(css.microGrid2, css.microBig) : css.microCol,
        )}
        role="radiogroup"
        aria-label={q}
      >
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={shown === o.value}
            className={cx(css.microBtn, shown === o.value && css.microOn)}
            onClick={() => onPick(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Reviews scrolling sideways in a loop (the list is rendered twice and slid by half). The reviews are DRAFTS, so like
 * the paywall's they only render where `show` is true (DEMO_TOOLS) until real ones replace them.
 */
export function ReviewMarquee({ show }: { show: boolean }) {
  if (!show) return null;
  const items = [...LOADER_COPY.reviews, ...LOADER_COPY.reviews];
  return (
    <section aria-label={LOADER_COPY.reviewsTitle}>
      <h2 className={css.marqueeTitle}>{LOADER_COPY.reviewsTitle}</h2>
      <div className={css.marquee}>
        <div className={css.marqueeTrack}>
          {items.map(([text, who], i) => (
            <figure
              key={i}
              className={cx(ui.card, css.marqueeCard)}
              aria-hidden={i >= LOADER_COPY.reviews.length}
            >
              <span className={css.starBoxes} role="img" aria-label="5 out of 5 stars">
                {[0, 1, 2, 3, 4].map((n) => (
                  <span key={n} className={css.starBox}>
                    ★
                  </span>
                ))}
              </span>
              <blockquote>{text}</blockquote>
              <figcaption>{who}</figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}
