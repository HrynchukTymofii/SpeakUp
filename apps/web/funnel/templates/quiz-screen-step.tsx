"use client";

import { Inter } from "next/font/google";
import { createElement, useCallback, useEffect, useMemo } from "react";
import { ORDER } from "@/funnel/quiz/content/quiz";
import { isShown } from "@/funnel/quiz/lib/quiz/logic";
import { update, useFunnel as useQuizState, type FunnelState } from "@/funnel/quiz/lib/store";
import { QuizBackContext } from "@/funnel/quiz/screens/shared/Frame";
import { screenFor } from "@/funnel/quiz/screens/registry";
import "@/funnel/quiz/quiz.css";
import { useSlideDirection } from "../slide-direction";
import { useFunnelStore } from "../store";
import { useIsFunnelPreview } from "../preview";
import type { StepProps } from "./props";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

/**
 * One screen of the ported Unmuted quiz (#106), drawn exactly as its design: Cobalt Glow, scoped
 * to `.uq` (quiz.css), with Inter. The quiz keeps its own answers (funnel/quiz/lib/store) and its
 * own branching: a screen its answers skip (Q6a and I3 for native speakers, Q20a without a big
 * moment) passes straight on, or straight back when the visitor is going back.
 */
export function QuizScreenStep({ step, content, onNext }: StepProps<"quiz_screen">) {
  const preview = useIsFunnelPreview();
  const markCompleted = useFunnelStore((s) => s.markCompleted);
  const quiz = useQuizState();
  const { screen } = content;

  // The screens shown before this one: the visited path the quiz's scoring and back button read.
  const hist = useMemo(
    () => ORDER.slice(0, ORDER.indexOf(screen)).filter((id) => isShown(id, quiz.answers)),
    [screen, quiz.answers],
  );
  const st: FunnelState = { ...quiz, cur: screen, hist };
  // The quiz keeps its answers itself; the builder only learns that the screen is done (its guard
  // opens the next node for screens without a builder question).
  const done = useCallback(() => {
    if (preview) return;
    markCompleted(step.id);
    onNext();
  }, [preview, markCompleted, step.id, onNext]);
  const skipped = !preview && !isShown(screen, quiz.answers);

  useEffect(() => {
    if (preview) return;
    if (skipped) {
      if (useSlideDirection.getState().dir === "back") window.history.back();
      else done();
      return;
    }
    // The quiz's own store follows the screen shown (its tracking and resume read `cur`).
    update((s) => (s.cur === screen ? s : { ...s, cur: screen }));
  }, [preview, skipped, screen, done]);

  const back = useMemo(
    () =>
      preview
        ? null
        : () => {
            useSlideDirection.getState().set("back");
            window.history.back();
          },
    [preview],
  );

  if (skipped) return null;
  return (
    <QuizBackContext.Provider value={back}>
      {/* The funnel column's padding is the builder's; the quiz draws its own. */}
      <div className={`uq app-column ${inter.variable} -mx-4 -mt-5 flex-1`}>
        {createElement(screenFor(screen), { st, next: done })}
      </div>
      {/* Sheets open here: outside the page they make inert, inside the quiz's look. */}
      <div id="uq-layer" className={`uq-layer ${inter.variable}`} />
    </QuizBackContext.Provider>
  );
}
