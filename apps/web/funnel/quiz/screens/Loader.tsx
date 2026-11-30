"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/funnel/quiz/components/ui/Icon";
import { Img, Rich, Sheet, cx, jit, obj, ui } from "@/funnel/quiz/components/ui/ui";
import { LOADER } from "@/funnel/quiz/content/screens";
import { loaderSteps } from "@/funnel/quiz/lib/quiz/logic";
import { setAnswer } from "@/funnel/quiz/lib/store";
import { services } from "@/funnel/quiz/services";
import { Frame, visited, type ScreenProps } from "./shared/Frame";
import x from "./Loader.module.css";

const STEP_MS = 1300;
const BARS = 52;
let completeTracked = false;

/**
 * LOAD · "Making your plan": three steps fill one after another, with a quick question as a sheet after the first
 * and the second step. Then on to the email gate.
 */
export function Loader({ st, next }: ScreenProps) {
  const steps = loaderSteps(st.answers, visited(st));
  // phase: 0 step 1 · 1 ask replay · 2 step 2 · 3 ask warm-up · 4 step 3 · 5 done
  const [phase, setPhase] = useState(0);
  const [p, setP] = useState(0);
  const nextRef = useRef(next);
  useEffect(() => {
    nextRef.current = next;
  });

  useEffect(() => {
    if (completeTracked) return;
    completeTracked = true;
    services.tracking.track("QuizComplete", { content_name: "quiz" });
  }, []);

  useEffect(() => {
    if (phase === 5) {
      const t = setTimeout(() => nextRef.current(), 700);
      return () => clearTimeout(t);
    }
    if (phase % 2 === 1) return;
    // Timer-driven (not rAF) so the loader keeps its pace even when frames are throttled.
    const start = performance.now();
    const iv = setInterval(() => {
      const v = Math.min(1, (performance.now() - start) / STEP_MS);
      setP(v);
      if (v >= 1) {
        clearInterval(iv);
        setP(0);
        setPhase((ph) => ph + 1);
      }
    }, 40);
    return () => clearInterval(iv);
  }, [phase]);

  const running = phase % 2 === 0 && phase < 5;
  const doneSteps = Math.ceil(phase / 2);
  const pctOf = (i: number) =>
    i < doneSteps ? 100 : i === doneSteps && running ? Math.round(p * 100) : 0;
  const overall = (Math.min(doneSteps, 3) + (running ? p : 0)) / 3;

  const answer = (key: "L_replay" | "L_warm", v: string) => {
    setAnswer(key, v as never);
    setTimeout(() => setPhase((ph) => ph + 1), 220);
  };

  return (
    <Frame st={st}>
      <h1 className={cx(ui.titleBig, x.title)}>{LOADER.title}</h1>
      <div className={x.loaderWave} aria-hidden="true">
        <span className={cx(ui.navyLight, x.light)} />
        <span className={cx(ui.wave, x.bars)}>
          {Array.from({ length: BARS }, (_, i) => {
            const t = i / (BARS - 1);
            const lit = t < overall;
            const env = Math.pow(Math.sin(Math.PI * (0.03 + 0.94 * t)), 0.5);
            return (
              <span
                key={i}
                className={cx(x.loaderBar, lit && x.lit)}
                style={{ height: lit ? Math.max(4, Math.round(4 + 54 * env * jit(i, 3))) : 4 }}
              />
            );
          })}
        </span>
      </div>
      <ol className={x.steps} aria-live="polite">
        {steps.map((label, i) => {
          const pct = pctOf(i);
          const done = pct >= 100;
          const active = pct > 0 && !done;
          return (
            <li
              key={i}
              className={cx(x.step, pct === 0 && x.waiting, active && x.active, done && x.done)}
            >
              <div className={x.stepHead}>
                <span className={x.stepLabel}>
                  <span className={x.stepDot}>
                    {done && <Icon name="check" size={12} stroke={3.2} />}
                  </span>
                  {label}
                </span>
                <span className={x.pct}>{pct}%</span>
              </div>
              <span className={x.stepTrack}>
                <span style={{ transform: `scaleX(${pct / 100})` }} />
              </span>
            </li>
          );
        })}
      </ol>
      <section className={cx(ui.card, x.fact)} aria-label={LOADER.factLabel}>
        <span className={cx(ui.label, x.factLabel)}>
          <Img src={obj("book-sound")} />
          {LOADER.factLabel}
        </span>
        <p className={x.factText}>
          <Rich text={LOADER.fact} />
        </p>
        <span className={ui.small}>{LOADER.factSource}</span>
      </section>

      {(phase === 1 || phase === 3) && (
        <MicroQuestion
          key={phase}
          q={phase === 1 ? LOADER.replay : LOADER.warm}
          value={phase === 1 ? st.answers.L_replay : st.answers.L_warm}
          onPick={(v) => answer(phase === 1 ? "L_replay" : "L_warm", v)}
        />
      )}
    </Frame>
  );
}

/** Not dismissible: the loader waits for the answer. */
function MicroQuestion({
  q,
  value,
  onPick,
}: {
  q: { q: string; options: string[] };
  value?: string;
  onPick: (v: string) => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const shown = picked ?? value;
  return (
    <Sheet label={q.q}>
      <div className={x.micro}>
        <div className={x.microHead}>
          <span className={cx(ui.label, ui.cobalt)}>{LOADER.quick}</span>
          <h2 className={x.microTitle}>{q.q}</h2>
        </div>
        <div
          className={cx(x.microGrid, q.options.length === 2 && x.microGrid2)}
          role="radiogroup"
          aria-label={q.q}
        >
          {q.options.map((o) => (
            <button
              key={o}
              type="button"
              role="radio"
              aria-checked={shown === o}
              className={cx(x.microBtn, shown === o && x.microOn)}
              onClick={() => {
                if (picked) return;
                setPicked(o);
                onPick(o);
              }}
            >
              {o}
            </button>
          ))}
        </div>
      </div>
    </Sheet>
  );
}
